import { useEffect } from 'react'
import { createTracker, type TrackerConfig } from './core.js'

export interface SiteVigilProps extends TrackerConfig {}

export function SiteVigil({
  siteId,
  endpoint,
  sessionKey,
  includeLeaveEvent,
}: SiteVigilProps) {
  useEffect(() => {
    const tracker = createTracker({
      siteId,
      endpoint,
      sessionKey,
      includeLeaveEvent,
    })

    tracker.start()

    return () => {
      tracker.destroy()
    }
  }, [siteId, endpoint, sessionKey, includeLeaveEvent])

  return null
}
