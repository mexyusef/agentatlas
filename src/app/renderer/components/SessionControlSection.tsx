import type { SessionRecord } from '../../../shared/types/app'

export function SessionControlSection({
  sessionInventoryCount,
  runningSessions,
  activeSessions,
  onResume,
  onStop,
}: {
  sessionInventoryCount: number
  runningSessions: number
  activeSessions: SessionRecord[]
  onResume: (sessionId: string) => void
  onStop: (sessionId: string) => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Session Control Center</h2>
      <div className="detail-list">
        <div className="detail-list__row"><span>Inventory</span><strong>{sessionInventoryCount}</strong></div>
        <div className="detail-list__row"><span>Running</span><strong>{runningSessions}</strong></div>
      </div>
      <ul className="sidebar__providers">
        {activeSessions.map(session => (
          <li key={session.id} className="provider-row provider-row--stack">
            <strong>{session.providerId}</strong>
            <span>{session.status}</span>
            <small>{session.lastSummary || session.prompt.slice(0, 80)}</small>
            <div className="sidebar__inline">
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onResume(session.id)}>Resume</button>
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onStop(session.id)}>Stop</button>
            </div>
          </li>
        ))}
        {activeSessions.length === 0 ? <li className="sidebar__empty">No active or recoverable sessions</li> : null}
      </ul>
    </section>
  )
}
