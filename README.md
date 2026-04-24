# `site-vigil-visitors`

Lightweight browser visit tracking with an optional React wrapper.

## Features

- small browser-side tracker
- configurable `siteId` and `endpoint`
- uses `navigator.sendBeacon()` when available
- optional `beforeunload` leave event
- framework-agnostic core API
- React wrapper available via `site-vigil-visitors/react`

## Installation

```bash
npm install site-vigil-visitors
```

For React projects:

```bash
npm install react site-vigil-visitors
```

## Quick start

### React

```tsx
import { Tracking } from 'site-vigil-visitors/react'

export function App() {
  return (
    <Tracking
      siteId="my-site"
      endpoint="https://visit-tracker.tithij.workers.dev"
    />
  )
}
```

### Plain JavaScript / TypeScript

```ts
import { createTracker } from 'site-vigil-visitors'

const tracker = createTracker({
  siteId: 'my-site',
  endpoint: 'https://visit-tracker.tithij.workers.dev',
})

tracker.start()
```

## Core usage

```ts
import { createTracker } from 'site-vigil-visitors'

const tracker = createTracker({
  siteId: 'my-site',
  endpoint: 'https://visit-tracker.tithij.workers.dev',
})

tracker.start()
tracker.trackEvent('cta_click', { label: 'Register' })
```

## React usage

```tsx
import { Tracking } from 'site-vigil-visitors/react'

export function App() {
  return (
    <>
      <Tracking
        siteId="my-site"
        endpoint="https://visit-tracker.tithij.workers.dev"
      />
      <main>Hello world</main>
    </>
  )
}
```

## Small demo app

Here is a minimal Vite + React example using the package:

```tsx
import { Tracking } from 'site-vigil-visitors/react'

export default function App() {
  return (
    <div>
      <Tracking
        siteId="demo-site"
        endpoint="https://visit-tracker.tithij.workers.dev"
      />

      <h1>Visit Tracker Demo</h1>
      <button
        onClick={() => {
          console.log('CTA clicked')
        }}
      >
        Click me
      </button>
    </div>
  )
}
```

If you want manual event tracking in the same app:

```ts
import { createTracker } from 'site-vigil-visitors'

const tracker = createTracker({
  siteId: 'demo-site',
  endpoint: 'https://visit-tracker.tithij.workers.dev',
})

tracker.trackEvent('button_click', { button: 'hero-cta' })
```

## Next.js example

Use the React wrapper inside a client component:

```tsx
'use client'

import { Tracking } from 'site-vigil-visitors/react'

export default function TrackingClient() {
  return (
    <Tracking
      siteId="next-app"
      endpoint="https://visit-tracker.tithij.workers.dev"
    />
  )
}
```

Then include it in your app layout or page.

## Plain JavaScript example

```html
<script type="module">
  import { createTracker } from 'site-vigil-visitors'

  const tracker = createTracker({
    siteId: 'marketing-site',
    endpoint: 'https://visit-tracker.tithij.workers.dev',
  })

  tracker.start()

  document.getElementById('cta')?.addEventListener('click', () => {
    tracker.trackEvent('cta_click', { location: 'hero' })
  })
</script>
```

## API

### `createTracker(config)`

Config options:

- `siteId: string` — unique identifier for the website/app
- `endpoint: string` — tracking endpoint URL
- `sessionKey?: string` — session storage key, defaults to `tithij_session`
- `includeLeaveEvent?: boolean` — whether to send a `leave` event on unload, defaults to `true`

Returned methods:

- `start()` — sends the initial `visit` event and binds unload tracking
- `destroy()` — removes unload tracking
- `trackPageView()` — manually sends a `visit` event
- `trackEvent(action, metadata?)` — sends a custom event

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

## Publishing

1. Update the version in `package.json`
2. Verify the package:
   ```bash
   npm test
   npm run pack:check
   ```
3. Publish to npm:
   ```bash
   npm publish --access public
   ```

## Notes

- This package is intended for browser environments.
- In React development mode with `StrictMode`, effects may run twice.
