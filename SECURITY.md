# Security Policy

If you find a security vulnerability in this package, please report it privately rather than opening a public issue.

**Contact:** hello@site-vigil.com

Please include:
- The package version affected
- Steps to reproduce
- Impact (what an attacker could do)

We'll acknowledge your report and let you know a timeline for a fix. Please give us a reasonable window to release a patch before any public disclosure.

## Scope

This package sends anonymous, unauthenticated visit events to Site Vigil's tracking endpoint (`t.site-vigil.com`) — it never handles a Site Vigil account password or session, and the tracking ID it sends is not a secret (it's necessarily public, since it ships in your site's client-side code). The `init`/`remove` CLI commands modify files under your project's `src/` directory; a vulnerability there would mean the CLI mutating files it shouldn't, not a remote issue.
