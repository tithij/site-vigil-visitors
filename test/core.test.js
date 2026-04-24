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
