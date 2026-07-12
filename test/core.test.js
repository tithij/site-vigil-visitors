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
    assert.equal(document.listeners.get('visibilitychange')?.size, 0)
  })
})

test('prefers navigator.sendBeacon over fetch when available', () => {
  let beaconCalls = 0
  let fetchCalls = 0
  const originalFetch = globalThis.fetch
  globalThis.fetch = () => {
    fetchCalls += 1
    return Promise.resolve()
  }

  withBrowserGlobals(
    {
      navigator: {
        sendBeacon: () => {
          beaconCalls += 1
          return true
        },
      },
    },
    () => {
      const tracker = createTracker({
        siteId: 'test-site',
        endpoint: 'https://example.com/track',
      })

      tracker.trackEvent('visit')

      assert.equal(beaconCalls, 1)
      assert.equal(fetchCalls, 0)
    }
  )

  globalThis.fetch = originalFetch
})

test('falls back to fetch when sendBeacon is unavailable', () => {
  let fetchCalls = 0
  let fetchInit
  const originalFetch = globalThis.fetch
  globalThis.fetch = (_url, init) => {
    fetchCalls += 1
    fetchInit = init
    return Promise.resolve()
  }

  withBrowserGlobals({ navigator: {} }, () => {
    const tracker = createTracker({
      siteId: 'test-site',
      endpoint: 'https://example.com/track',
    })

    tracker.trackEvent('visit')

    assert.equal(fetchCalls, 1)
    assert.equal(fetchInit.mode, 'cors')
    assert.equal(fetchInit.credentials, 'omit')
    assert.equal(fetchInit.keepalive, true)
  })

  globalThis.fetch = originalFetch
})
