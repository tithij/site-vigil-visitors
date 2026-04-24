import { useEffect } from 'react'
import { createTracker, type TrackerConfig } from './core.js'

export interface TrackingProps extends TrackerConfig {}

export function Tracking({
  siteId,
  endpoint,
  sessionKey,
  includeLeaveEvent,
}: TrackingProps) {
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
