# site-vigil-visitors

## Tracking rules

- `fetch` with `keepalive` is the primary transport. Never put `sendBeacon` first: it returns `true` once a request is queued, even if an ad blocker then cancels it.
- A 200 response does not prove a visit was stored. Check the stored record.
- Before each tracker release, test in Edge and Firefox with uBlock Origin on and off, using a registered site ID.
