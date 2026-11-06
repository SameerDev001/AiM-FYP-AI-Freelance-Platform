import React from 'react'
import { useBackendHealth } from '../../hooks/useBackendHealth'

/**
 * Displays the real-time connection status between the React frontend
 * and the AiM NestJS backend.
 *
 * States:
 *  - Loading  → first request is in-flight
 *  - Success  → backend responded with { status: "ok" }
 *  - Error    → network failure or non-2xx response
 */
export interface ApiConnectionStatusProps {
  retry?: boolean | number
}

export const ApiConnectionStatus: React.FC<ApiConnectionStatusProps> = ({ retry }) => {
  const { data, isPending, isError, error, refetch } = useBackendHealth(
    retry !== undefined ? { retry } : undefined,
  )

  if (isPending) {
    return (
      <div className="api-status api-status--loading" role="status" aria-live="polite">
        <span className="api-status__dot api-status__dot--loading" aria-hidden="true" />
        <span className="api-status__text">Checking backend connection…</span>
      </div>
    )
  }

  if (isError) {
    const message =
      error instanceof Error ? error.message : 'Unable to reach the AiM backend.'

    return (
      <div className="api-status api-status--error" role="alert" aria-live="assertive">
        <span className="api-status__dot api-status__dot--error" aria-hidden="true" />
        <div className="api-status__body">
          <span className="api-status__text">Backend Disconnected</span>
          <span className="api-status__detail">{message}</span>
        </div>
        <button
          className="btn btn-outline btn-sm api-status__retry"
          onClick={() => refetch()}
          aria-label="Retry backend connection"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="api-status api-status--success" role="status" aria-live="polite">
      <span className="api-status__dot api-status__dot--success" aria-hidden="true" />
      <div className="api-status__body">
        <span className="api-status__text">Backend Connected</span>
        {data?.application && (
          <span className="api-status__detail">{data.application}</span>
        )}
      </div>
    </div>
  )
}
