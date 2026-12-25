import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NotAnAddressError, startUrl } from '../src/address.js'

describe('startUrl', () => {
  it.each([
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    ['example.com', 'https://example.com/'],
    ['www.example.co.uk/shop', 'https://www.example.co.uk/shop'],
    ['münchen.de', 'https://xn--mnchen-3ya.de/'],
    ['localhost:3000', 'http://localhost:3000/'],
    ['127.0.0.1:8080/x', 'http://127.0.0.1:8080/x'],
    ['mysite.local', 'http://mysite.local/'],
    ['http://web:8080/', 'http://web:8080/'],
    ['staging.example.com:8443', 'https://staging.example.com:8443/'],
    ['https//example.com', 'https://example.com/'],
    ['https://https://example.com', 'https://example.com/'],
    ['<https://example.com/>', 'https://example.com/'],
    ['https://example.com/?u=https://a.test/', 'https://example.com/?u=https://a.test/']
  ])('%s', (typed, meant) => {
    expect(startUrl(typed)).toBe(meant)
  })

  it.each(['my flower shop', 'crawl it', './index.html', 'file:///etc/hosts', 'https://', '', 'localhost:99999'])('refuses %j', (typed) => {
    expect(() => startUrl(typed)).toThrow(NotAnAddressError)
  })
})

it('the command says so in one line and exits 2, with no stack trace', async () => {
  const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url))
  const run = await new Promise<{ code: unknown; err: string }>((done) =>
    execFile(process.execPath, [cli, 'my flower shop'], (e, _out, err) => done({ code: e?.code, err }))
  )
  expect(run).toEqual({ code: 2, err: 'robots-txt-tester: "my flower shop" is not a web address. Give one such as https://example.com\n' })
})
