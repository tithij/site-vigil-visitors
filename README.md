# site-vigil-visitors

Lightweight browser visit tracking, with an optional React wrapper, powered by [Site Vigil](https://site-vigil.com).

A small script posts `visit`/`leave`/custom events to Site Vigil's tracking endpoint using `fetch()` with `keepalive`, falling back to `navigator.sendBeacon()` only if `fetch` is unavailable. Nothing runs in the plugin/package other than sending those events — all your traffic data lives in your [dashboard](https://app.site-vigil.com).

**Requires a [Site Vigil](https://app.site-vigil.com) account.** This package is a client, not a standalone analytics tool — there's nothing to configure beyond a site ID from your dashboard.

Published on npm as `[site-vigil-visitors](https://www.npmjs.com/package/site-vigil-visitors)`. Install it with `npm`/`npx` as below — don't clone this repository into your project, it's the source, not the package.

## Install

1. Navigate to the root of your project.
2. Install the package:
  ```bash
   npm install site-vigil-visitors
  ```
   To force the latest version: `npm install site-vigil-visitors@latest`
3. Run setup — this prompts you for your site ID:
  ```bash
   npx site-vigil-visitors init
  ```
   To force the latest CLI as well: `npx site-vigil-visitors@latest init`
4. Enter the site ID you generated on sign-up when prompted:
  ```
   Enter your site ID (e.g. my-website):
  ```
   

### What `init` does

- Finds your app's entry file: the first match of `src/App.tsx`, `src/App.jsx`, `src/main.tsx`, `src/main.jsx` (falling back to a recursive search for `App`/`main`/`__root`/`_app`/`layout` files, then to a manual prompt for the path).
- Adds `import { SiteVigil } from "site-vigil-visitors/react"` after your existing imports, matching the file's quote style.
- Adds `<SiteVigil siteId="..." endpoint="https://t.site-vigil.com" />` as the last child of the file's root JSX element.
- Safe to run twice — it detects existing tracking and does nothing.
- If it can't find a safe insertion point, it changes nothing and prints the snippet for you to paste manually.



### Verify it's working

1. Start your dev server.
2. Open DevTools → Network, filter for `t.site-vigil.com`.
3. Reload — you should see a POST with status 200.
4. Check your [dashboard](https://app.site-vigil.com) — a visit for your site ID should be recorded.



## Uninstall

Order matters — the `remove` command needs the package to still be installed:

1. Navigate to the root of your project.
2. **First**, strip the code:
  ```bash
   npx site-vigil-visitors remove
  ```
3. **Then**, remove the package:
  ```bash
   npm uninstall site-vigil-visitors
  ```
4. Rebuild and re-deploy so the live site stops tracking too.



### What `remove` does

- Scans every `.tsx`/`.jsx`/`.ts`/`.js` file under `src/` — not just the entry file.
- Deletes all imports referencing the package and all `<SiteVigil>` elements (including the legacy `<Tracking>` name from before v0.3.0), single- or multi-line.
- Lists exactly which files it changed.
- Warns you if a file needs manual review — for example, custom `createTracker` usage it won't blindly delete.



### If you do it in the wrong order

If you run `npm uninstall` first, `npx site-vigil-visitors remove` will still work — npx just fetches the CLI from the registry on the fly instead of using the local copy. The order above is recommended mainly so your project never sits in a state where code imports a package that isn't installed.

> npm 7+ no longer runs `preuninstall` scripts, so the package can't clean up automatically on `npm uninstall` — `remove` is the supported way to do it.



## Quick start



### React

```tsx
import { SiteVigil } from 'site-vigil-visitors/react'

export function App() {
  return (
    <SiteVigil siteId="my-site" endpoint="https://t.site-vigil.com" />
  )
}
```



### Plain JavaScript / TypeScript

```ts
import { createTracker } from 'site-vigil-visitors'

const tracker = createTracker({
  siteId: 'my-site',
  endpoint: 'https://t.site-vigil.com',
})

tracker.start()
tracker.trackEvent('cta_click', { label: 'Register' })
```



## API



### `createTracker(config)`

Config options:

- `siteId: string` — unique identifier for the website/app
- `endpoint: string` — tracking endpoint URL
- `sessionKey?: string` — session storage key, defaults to `tithij_session`
- `includeLeaveEvent?: boolean` — whether to send a `leave` event the first time the page is hidden or closed (at most one per page view), defaults to `true`

Returned methods:

- `start()` — sends the initial `visit` event and binds unload tracking
- `destroy()` — removes unload tracking
- `trackPageView()` — manually sends a `visit` event
- `trackEvent(action, metadata?)` — sends a custom event



## Notes

- Intended for browser environments.
- In React `StrictMode` during development, effects may run twice.



## Local development

From the package folder:

```bash
npm install
npm run build
npm test
```

To preview what will be published:

```bash
npm run pack:check
```



## License

MIT — see [LICENSE](LICENSE).

## Reporting issues

Bugs and feature requests: [open an issue](https://github.com/tithij/site-vigil-visitors/issues).