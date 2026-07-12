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

    if (typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' })
      if (navigator.sendBeacon(endpoint, blob)) return
    }

    void fetch(endpoint, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {})
  }

  const handlePageLeave = () => send('leave')

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') handlePageLeave()
  }

  return {
    start() {
      send('visit')

      if (includeLeaveEvent && isBrowser) {
        window.addEventListener('beforeunload', handlePageLeave)
        window.addEventListener('pagehide', handlePageLeave)
        document.addEventListener('visibilitychange', handleVisibilityChange)
      }
    },
    destroy() {
      if (includeLeaveEvent && isBrowser) {
        window.removeEventListener('beforeunload', handlePageLeave)
        window.removeEventListener('pagehide', handlePageLeave)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    },
    trackPageView() {
      send('visit')
    },
    trackEvent(action: string, metadata: TrackMetadata = {}) {
      send(action, metadata)
    },
  }
}
