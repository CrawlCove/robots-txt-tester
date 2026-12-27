import { closingHost, settle } from './closingHost.js'
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { DEFAULT_OPTIONS, evaluate, lint, testRobots } from '../src/robots.js'
import { FixtureServer } from './fixtureServer.js'

const codes = (r: { findings: Array<{ code: string }> }) => r.findings.map((x) => x.code)

describe('lint (pure)', () => {
  it('passes a sensible WordPress robots.txt', () => {
    const r = lint('User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\n\nSitemap: https://a.test/sitemap.xml\n')
    expect(r.findings).toEqual([])
    expect(r.groups).toEqual([{ agents: ['*'], rules: 2, line: 1 }])
    expect(r.sitemaps).toEqual([{ url: 'https://a.test/sitemap.xml', line: 5 }])
  })

  it('flags Disallow: / for everyone as blocks-everything with its line number', () => {
    const r = lint('# staging\nUser-agent: *\nDisallow: /\n')
    expect(r.findings.map((x) => [x.code, x.line])).toEqual([['blocks-everything', 3], ['no-sitemap', undefined]])
  })

  it('does not call a per-bot Disallow: / a site-wide block', () => {
    const r = lint('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: https://a.test/s.xml\n')
    expect(codes(r)).toEqual([])
  })

  it('catches rules before any group, unknown and unsupported directives, relative sitemaps, duplicate groups, asset blocks and the wp-admin-ajax trap', () => {
    const r = lint(['Disallow: /early', 'User-agent: *', 'Disallow: /wp-admin/', 'Disallow: /wp-content/', 'Noindex: /x', 'Crawl-delay: 10', 'Foo: bar', 'this is not a directive', 'Sitemap: /sitemap.xml', 'User-agent: *', 'Allow: /'].join('\n'))
    expect(codes(r).sort()).toEqual(['blocks-assets', 'crawl-delay', 'duplicate-agent-group', 'noindex-directive', 'rule-without-agent', 'sitemap-relative', 'unknown-directive', 'unknown-directive', 'wp-admin-ajax'].sort())
    expect(r.findings.find((x) => x.code === 'rule-without-agent')?.line).toBe(1)
  })

  it('treats consecutive User-agent lines as one group', () => {
    const r = lint('User-agent: Googlebot\nUser-agent: Bingbot\nDisallow: /private/\nSitemap: https://a.test/s.xml\n')
    expect(r.groups).toEqual([{ agents: ['Googlebot', 'Bingbot'], rules: 1, line: 1 }])
  })
})

describe('testRobots over HTTP', () => {
  let server: FixtureServer
  afterEach(async () => server.close())
  const opts = { ...DEFAULT_OPTIONS, timeoutMs: 3000 }

  it('evaluates URLs per agent with the deciding line, and HEADs the sitemaps', async () => {
    server = new FixtureServer({})
    const base = await server.listen()
    server.set({
      '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: `User-agent: *\nDisallow: /private/\n\nUser-agent: Googlebot\nAllow: /\n\nSitemap: ${base}/sitemap.xml\nSitemap: ${base}/missing.xml\n` },
      '/sitemap.xml': { headers: { 'content-type': 'application/xml' }, body: '<urlset/>' }
    })
    const r = await testRobots(base, { ...opts, urls: ['/', '/private/x'], agents: ['*', 'Googlebot'] })
    expect(r.status).toBe(200)
    expect(r.verdicts).toEqual([
      { url: `${base}/`, agent: '*', allowed: true, line: null },
      { url: `${base}/`, agent: 'Googlebot', allowed: true, line: 5 },
      { url: `${base}/private/x`, agent: '*', allowed: false, line: 2 },
      { url: `${base}/private/x`, agent: 'Googlebot', allowed: true, line: 5 }
    ])
    expect(codes(r)).toEqual(['sitemap-not-found'])
    expect(r.findings[0].message).toContain('missing.xml returns HTTP 404')
  })

  it('--expect-allowed turns a blocked test URL into an error', async () => {
    server = new FixtureServer({ '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /\nSitemap: https://a.test/s.xml\n' } })
    const base = await server.listen()
    const r = await testRobots(base, { ...opts, checkSitemaps: false, expectAllowed: true, agents: ['*'] })
    expect(codes(r).sort()).toEqual(['blocks-everything', 'url-blocked'])
  })

  it('a 404 robots.txt is allow-all with a nudge; a 500 is a hard error; HTML is not-text', async () => {
    server = new FixtureServer({})
    const base = await server.listen()
    const none = await testRobots(base, { ...opts, agents: ['*'] })
    expect(none.status).toBe(404)
    expect(codes(none)).toEqual(['no-sitemap'])
    expect(none.verdicts[0].allowed).toBe(true)
    server.set({ '/robots.txt': { status: 503, body: 'down' } })
    expect(codes(await testRobots(base, opts))).toEqual(['server-error'])
    server.set({ '/robots.txt': { status: 403, body: 'no' } })
    const refused = await testRobots(base, opts)
    expect(codes(refused)).toEqual(['fetch-error'])
    expect(refused.findings[0].message).toContain('A firewall may have turned this tool away')
    server.set({ '/robots.txt': { headers: { 'content-type': 'text/html' }, body: '<!doctype html><html><body>404</body></html>' } })
    expect(codes(await testRobots(base, opts))).toEqual(['not-text'])
  })

  it('reports an unreachable host as fetch-error', async () => {
    server = new FixtureServer({})
    const base = await server.listen()
    await server.close()
    server = new FixtureServer({})
    await server.listen()
    const r = await testRobots(base, { ...opts, timeoutMs: 2000 })
    expect(codes(r)).toEqual(['fetch-error'])
  })
})

describe("Google's own test cases", () => {
  // From github.com/google/robotstxt, robots_test.cc: [test, robots.txt, agent, path, allowed]
  const cases = JSON.parse(readFileSync(new URL('./google-cases.json', import.meta.url), 'utf8')) as Array<[string, string, string, string, boolean]>
  const may = (robots: string, agent: string, path: string) => evaluate('https://example.com/robots.txt', robots, `https://example.com${path}`, agent).allowed

  it('agrees on every case but the index.html shortcut, which robots-parser does not have', () => {
    const wrong = cases.filter(([, robots, agent, path, allowed]) => may(robots, agent, path) !== allowed)
    expect(wrong.map((c) => c[0])).toEqual(['GoogleOnly_IndexHTMLisDirectory'])
    expect(cases.length).toBe(138)
  })

  it('lets Googlebot-Image follow Googlebot, unless it has a group of its own', () => {
    expect(may('User-agent: Googlebot\nDisallow: /', 'Googlebot-Image', '/a.png')).toBe(false)
    expect(may('User-agent: Googlebot\nDisallow: /\nUser-agent: Googlebot-Image\nAllow: /', 'Googlebot-Image', '/a.png')).toBe(true)
  })

  it('accepts the usage preferences Cloudflare and Wix write', () => {
    const body = 'User-agent: *\nContent-Signal: search=yes,ai-train=no\nContent-Usage: train-ai=n\nAllow: /\nContent-Signals: x'
    expect(lint(body).findings.filter((x) => x.code === 'unknown-directive').map((x) => x.line)).toEqual([5])
  })

  it('reports a line Google forgives, reads it, and keeps the line number', () => {
    const body = '# note\nUser-agent: *\nDisalow: /private'
    expect(lint(body).findings[0]).toMatchObject({ code: 'unknown-directive', line: 3 })
    expect(evaluate('https://example.com/robots.txt', body, 'https://example.com/private/x', 'Googlebot')).toEqual({ allowed: false, line: 3 })
  })
})

describe('a line between two user agents that is neither Allow nor Disallow', () => {
  const url = 'https://example.com/'
  const ask = (body: string, agent = 'Googlebot') => evaluate('https://example.com/robots.txt', body, url, agent)
  it.each([
    ['Crawl-delay: 10', 'Googlebot'],
    ['Sitemap: https://example.com/sitemap.xml', 'Googlebot'],
    ['Host: example.com', '*']
  ])('%s leaves both in one group', (between, first) => {
    const body = `User-agent: ${first}\n${between}\n\nUser-agent: PetalBot\nDisallow: /\n`
    expect(ask(body)).toEqual({ allowed: false, line: 5 })
    const codes = lint(body).findings.map((x) => x.code)
    expect(codes).toContain('blocks-everything')
    expect(codes.filter((c) => c === 'joined-groups')).toHaveLength(1)
    expect(lint(body).groups).toEqual([{ agents: [first, 'PetalBot'], rules: 1, line: 1 }])
  })
  it('a last group with only a Crawl-delay is still a group of its own', () => {
    const body = 'User-agent: *\nDisallow: /\n\nUser-agent: ClaudeBot\nCrawl-delay: 5\n\nSitemap: https://example.com/s.xml\n'
    expect(ask(body, 'ClaudeBot')).toEqual({ allowed: true, line: null })
    expect(ask(body, 'Googlebot')).toEqual({ allowed: false, line: 2 })
  })
  it('an empty Disallow keeps them apart', () => {
    const body = 'User-agent: Googlebot\nCrawl-delay: 10\nDisallow:\n\nUser-agent: PetalBot\nDisallow: /\n'
    expect(ask(body).allowed).toBe(true)
    expect(ask(body, 'PetalBot').allowed).toBe(false)
    expect(lint(body).findings.map((x) => x.code)).not.toContain('joined-groups')
  })
  it('says nothing where no rule reaches the first one by surprise', () => {
    const body = 'User-agent: dotbot\nCrawl-delay: 10\nUser-agent: AhrefsBot\nCrawl-delay: 10\n'
    expect(lint(body).findings.map((x) => x.code)).not.toContain('joined-groups')
  })
})

describe('a host that closes the connection after a large redirect', () => {
  it('reads the robots.txt it redirects to', async () => {
    const host = await closingHost()
    try {
      for (let i = 0; i < 3; i++) {
        const report = await testRobots(host.base)
        expect(report.body).toContain('Disallow: /x')
      }
      await settle()
    } finally {
      host.stop()
    }
  })
})
