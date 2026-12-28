# Changelog

## 1.1.2 (2026-12-28)

- No language is asked for. Node adds `accept-language: *` to every request, and some sites cannot read it:
  rhs.org.uk answers that with 404 on every page.
- A robots.txt that answers 401 or 403 may be a firewall refusing this tool, not what Google gets.
  The message says so and how to tell. It used to state only what Google does with a 403.

## 1.1.1 (2026-12-26)

- A last group with only a `Crawl-delay` is a group of its own again. In 1.1.0 its crawler was
  judged by the rules for `*`.

## 1.1.0 (2026-12-26)

- `Crawl-delay`, `Sitemap` or any other line between two `User-agent` lines no longer ends a
  group. Google and RFC 9309 skip such a line, so both agents are in one group and obey its
  rules. The tester said a site was open to Googlebot when it was blocked.
- New warning, `joined-groups`, when a `Disallow` reaches an agent that way.

## 1.0.4 (2026-12-25)

- An address in quotes or <angle brackets>, or with a slip in `https://`, is
  read. It used to end in a Node stack trace.
- `localhost:3000` and private addresses without a scheme are tried over http.
- Something that is not an address says so in one line and exits with code 2.

## 1.0.3 (2026-12-25)

- `Content-Signal` and `Content-Usage` lines are no longer reported as unknown.
  Cloudflare and Wix write `Content-Signal` for their customers, so
  `--fail-on warning` failed on files nobody had edited: 148 of 1,681 real ones.

## 1.0.2 (2026-12-24)

- No longer stops with `ERR_ASSERTION` when a host answers robots.txt with a
  large redirect and then closes the connection.
- `--timeout` covers the whole file, so a server that stalls half way can no
  longer hang the test.

## 1.0.1 (2026-12-23)

Checked against the test cases for Google's own robots.txt parser
(github.com/google/robotstxt).

- `Googlebot-Image` and Google's other sub-crawlers now follow the `Googlebot`
  group when the file has none for them.
- A missing colon (`Disallow /`) and the misspellings Google forgives
  (`Disalow:`) are read as Google reads them, and still reported.
- `crawl-delay` no longer points to the Search Console crawl rate setting,
  which Google has removed.
- `redirected-off-host` said the rules belong to the other host. They apply to
  the site you tested (RFC 9309, section 2.3.1.2).
- HTTP 429 is a `server-error`, because Google treats it like a 5xx.

## 1.0.0 — 2026-09-29

Initial release.

- `robots-txt-tester <site>`: fetches `/robots.txt`, lints it line by line,
  tests URLs (`-u`, repeatable) as user agents (`-a`, default `*`, Googlebot,
  Bingbot) with the same robots-parser the Crawl Cove crawler uses, and
  reports the deciding line for each verdict.
- Findings: `fetch-error`, `server-error` (Google stops crawling on 5xx),
  `not-text`, `too-large` (500 KiB), `redirected-off-host`,
  `blocks-everything`, `rule-without-agent`, `unknown-directive`,
  `noindex-directive`, `crawl-delay`, `sitemap-relative`,
  `sitemap-not-found` (Sitemap: URLs are HEADed), `no-sitemap`,
  `duplicate-agent-group`, `blocks-assets`, `wp-admin-ajax`, and
  `url-blocked` with `--expect-allowed`.
- `--fail-on error|warning|none`, `--json`, `--no-check-sitemaps`.
