export interface TrackerConfig {
  siteId: string
  endpoint: string
  sessionKey?: string
  includeLeaveEvent?: boolean
}

export type TrackMetadata = Record<string, unknown>

export interface Tracker {
  start: () => void
  destroy: () => void
  trackPageView: () => void
  trackEvent: (action: string, metadata?: TrackMetadata) => void
}

function createSessionId() {
  const randomUUID = globalThis.crypto?.randomUUID?.bind(globalThis.crypto)

  if (randomUUID) {
    return randomUUID()
  }

  return `session-${Math.random().toString(36).slice(2)}-${Date.now()}`
}

export function createTracker({
  siteId,
  endpoint,
  sessionKey = 'tithij_session',
  includeLeaveEvent = true,
}: TrackerConfig): Tracker {
  const isBrowser =
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof navigator !== 'undefined'

  const getSessionId = () => {
    if (!isBrowser) return 'server'

    const existing = window.sessionStorage.getItem(sessionKey)
    if (existing) return existing

    const id = createSessionId()
    window.sessionStorage.setItem(sessionKey, id)
    return id
  }

  const send = (action: string, metadata: TrackMetadata = {}) => {
    if (!isBrowser) return

    const payload = {
      siteId,
      timestamp: new Date().toISOString(),
      page: window.location.pathname,
      referrer: document.referrer,
      action,
      sessionId: getSessionId(),
      ...metadata,
    }

    const body = JSON.stringify(payload)

    // fetch + keepalive must stay first. sendBeacon returns true once the
    // request is queued, so if an ad blocker cancels it afterwards there is
    // no way to notice and fall back.
    let request: Promise<Response>
    try {
      request = fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      })
    } catch {
      // fetch is missing or threw synchronously, so nothing was sent.
      sendWithBeacon(body)
      return
    }

    // Never resend on rejection: the server may already have the event.
    void Promise.resolve(request).catch(() => {})
  }

  const sendWithBeacon = (body: string) => {
    try {
      navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'application/json' }))
    } catch {
      // Tracking must never break the host page.
    }
  }

  // Closing a page fires several of the leave events below, so record only
  // the first one per page view.
  let leaveSent = false

  const sendVisit = () => {
    leaveSent = false
    send('visit')
  }

  const handlePageLeave = () => {
    if (leaveSent) return
    leaveSent = true
    send('leave')
  }

  // Restored from the back/forward cache: the page can be left again.
  const handlePageShow = (event: PageTransitionEvent) => {
    if (event.persisted) leaveSent = false
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') handlePageLeave()
  }

  return {
    start() {
      sendVisit()

      if (includeLeaveEvent && isBrowser) {
        window.addEventListener('beforeunload', handlePageLeave)
        window.addEventListener('pagehide', handlePageLeave)
        window.addEventListener('pageshow', handlePageShow)
        document.addEventListener('visibilitychange', handleVisibilityChange)
      }
    },
    destroy() {
      if (includeLeaveEvent && isBrowser) {
        window.removeEventListener('beforeunload', handlePageLeave)
        window.removeEventListener('pagehide', handlePageLeave)
        window.removeEventListener('pageshow', handlePageShow)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    },
    trackPageView() {
      sendVisit()
    },
    trackEvent(action: string, metadata: TrackMetadata = {}) {
      send(action, metadata)
    },
  }
}
