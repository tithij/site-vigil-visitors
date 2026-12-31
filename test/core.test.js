import test from 'node:test'
import assert from 'node:assert/strict'

import { createTracker } from '../dist/index.js'

test('tracker methods are safe outside the browser', () => {
  const tracker = createTracker({
    siteId: 'test-site',
    endpoint: 'https://example.com/track',
  })

  assert.doesNotThrow(() => tracker.start())
  assert.doesNotThrow(() => tracker.trackPageView())
  assert.doesNotThrow(() => tracker.trackEvent('button_click', { label: 'hero' }))
  assert.doesNotThrow(() => tracker.destroy())
})

function makeListenerTarget() {
  const listeners = new Map()
  return {
    listeners,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(handler)
    },
    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler)
    },
  }
}

function setGlobal(name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  })
  return descriptor
}

function restoreGlobal(name, descriptor) {
  if (descriptor) {
    Object.defineProperty(globalThis, name, descriptor)
  } else {
    delete globalThis[name]
  }
}

function withBrowserGlobals(overrides, fn) {
  const win = makeListenerTarget()
  win.location = { pathname: '/test' }
  const sessionStore = new Map()
  win.sessionStorage = {
    getItem: (key) => sessionStore.get(key) ?? null,
    setItem: (key, value) => sessionStore.set(key, value),
  }
  const doc = makeListenerTarget()
  doc.referrer = ''
  doc.visibilityState = 'visible'

  const originalWindow = setGlobal('window', win)
  const originalDocument = setGlobal('document', doc)
  const originalNavigator = setGlobal('navigator', overrides.navigator ?? {})

  try {
    return fn({ window: win, document: doc })
  } finally {
    restoreGlobal('window', originalWindow)
    restoreGlobal('document', originalDocument)
    restoreGlobal('navigator', originalNavigator)
  }
}

test('start() wires beforeunload, pagehide, and visibilitychange; destroy() removes them', () => {
  withBrowserGlobals({}, ({ window, document }) => {
    const tracker = createTracker({
      siteId: 'test-site',
      endpoint: 'https://example.com/track',
    })

    tracker.start()

    assert.equal(window.listeners.get('beforeunload')?.size, 1)
    assert.equal(window.listeners.get('pagehide')?.size, 1)
    assert.equal(document.listeners.get('visibilitychange')?.size, 1)

    tracker.destroy()

    assert.equal(window.listeners.get('beforeunload')?.size, 0)
    assert.equal(window.listeners.get('pagehide')?.size, 0)
    assert.equal(window.listeners.get('pageshow')?.size, 0)
    assert.equal(document.listeners.get('visibilitychange')?.size, 0)
  })
})

// Runs fn with a mocked fetch and sendBeacon, recording what each was sent.
function withTransports({ fetchImpl, hasFetch = true }, fn) {
  const fetchCalls = []
  const beaconCalls = []
  const originalFetch = setGlobal(
    'fetch',
    hasFetch
      ? (url, init) => {
          fetchCalls.push({ url, init, body: JSON.parse(init.body) })
          return fetchImpl ? fetchImpl() : Promise.resolve()
        }
      : undefined
  )
  const navigator = {
    sendBeacon: (url, blob) => {
      beaconCalls.push({ url, blob })
      return true
    },
  }

  try {
    return withBrowserGlobals({ navigator }, (globals) => {
      const tracker = createTracker({
        siteId: 'test-site',
        endpoint: 'https://example.com/track',
      })
      return fn({ ...globals, tracker, fetchCalls, beaconCalls })
    })
  } finally {
    restoreGlobal('fetch', originalFetch)
  }
}

function fire(target, type, event = {}) {
  for (const handler of target.listeners.get(type) ?? []) handler(event)
}

// What a browser fires when a tab is closed.
function closePage({ window, document }) {
  fire(window, 'beforeunload')
  fire(window, 'pagehide', { persisted: false })
  document.visibilityState = 'hidden'
  fire(document, 'visibilitychange')
}

const actions = (calls) => calls.map((call) => call.body.action)

test('uses fetch first, even when sendBeacon is available', () => {
  withTransports({}, ({ tracker, fetchCalls, beaconCalls }) => {
    tracker.trackPageView()

    assert.equal(fetchCalls.length, 1)
    assert.equal(beaconCalls.length, 0)

    const { url, init, body } = fetchCalls[0]
    assert.equal(url, 'https://example.com/track')
    assert.equal(init.method, 'POST')
    assert.equal(init.mode, 'cors')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.keepalive, true)
    assert.equal(init.headers['Content-Type'], 'application/json')
    assert.equal(body.siteId, 'test-site')
    assert.equal(body.action, 'visit')
  })
})

test('falls back to sendBeacon when fetch is missing', async () => {
  const blob = withTransports({ hasFetch: false }, ({ tracker, beaconCalls }) => {
    tracker.trackPageView()
    assert.equal(beaconCalls.length, 1)
    return beaconCalls[0].blob
  })

  assert.equal(blob.type, 'application/json')
  assert.equal(JSON.parse(await blob.text()).siteId, 'test-site')
})

test('falls back to sendBeacon when fetch throws synchronously', () => {
  const fetchImpl = () => {
    throw new TypeError('blocked')
  }
  withTransports({ fetchImpl }, ({ tracker, fetchCalls, beaconCalls }) => {
    assert.doesNotThrow(() => tracker.trackPageView())
    assert.equal(fetchCalls.length, 1)
    assert.equal(beaconCalls.length, 1)
  })
})

test('does not throw when neither fetch nor sendBeacon exists', () => {
  withTransports({ hasFetch: false }, ({ tracker }) => {
    delete globalThis.navigator.sendBeacon
    assert.doesNotThrow(() => tracker.trackPageView())
  })
})

test('does not resend when fetch rejects, and handles the rejection', async () => {
  const unhandled = []
  const onUnhandled = (reason) => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  try {
    const fetchImpl = () => Promise.reject(new TypeError('Failed to fetch'))
    const calls = withTransports({ fetchImpl }, ({ tracker, fetchCalls, beaconCalls }) => {
      tracker.trackPageView()
      return { fetchCalls, beaconCalls }
    })
    await new Promise((resolve) => setTimeout(resolve, 20))

    assert.equal(calls.fetchCalls.length, 1)
    assert.equal(calls.beaconCalls.length, 0)
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('closing a page records one leave', () => {
  withTransports({}, (ctx) => {
    ctx.tracker.start()
    closePage(ctx)
    assert.deepEqual(actions(ctx.fetchCalls), ['visit', 'leave'])
  })
})

test('switching tabs and then closing records one leave', () => {
  withTransports({}, (ctx) => {
    ctx.tracker.start()
    ctx.document.visibilityState = 'hidden'
    fire(ctx.document, 'visibilitychange')
    ctx.document.visibilityState = 'visible'
    fire(ctx.document, 'visibilitychange')
    closePage(ctx)
    assert.deepEqual(actions(ctx.fetchCalls), ['visit', 'leave'])
  })
})

test('a new page view can record its own leave', () => {
  withTransports({}, (ctx) => {
    ctx.tracker.start()
    closePage(ctx)
    ctx.tracker.trackPageView()
    closePage(ctx)
    assert.deepEqual(actions(ctx.fetchCalls), ['visit', 'leave', 'visit', 'leave'])
  })
})

test('only a back/forward cache restore allows another leave', () => {
  withTransports({}, (ctx) => {
    ctx.tracker.start()
    closePage(ctx)
    fire(ctx.window, 'pageshow', { persisted: false })
    closePage(ctx)
    assert.deepEqual(actions(ctx.fetchCalls), ['visit', 'leave'])

    fire(ctx.window, 'pageshow', { persisted: true })
    closePage(ctx)
    assert.deepEqual(actions(ctx.fetchCalls), ['visit', 'leave', 'leave'])
  })
})
