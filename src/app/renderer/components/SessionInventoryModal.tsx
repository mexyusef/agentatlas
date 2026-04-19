import { useMemo, useState } from 'react'
import type { SessionInventoryEntry, SessionRecoverability } from '../../../shared/types/app'

type InventoryFilter = 'all' | SessionRecoverability

function prettyRecoverability(value: SessionRecoverability): string {
  if (value === 'live') return 'Live'
  if (value === 'recoverable') return 'Recoverable'
  if (value === 'relaunchable') return 'Relaunchable'
  return 'Terminal'
}

export function SessionInventoryModal({
  open,
  sessions,
  onClose,
  onResume,
  onStop,
  onRemove,
  onRemoveFinished,
}: {
  open: boolean
  sessions: SessionInventoryEntry[]
  onClose: () => void
  onResume: (sessionId: string) => void
  onStop: (sessionId: string) => void
  onRemove: (sessionId: string) => void
  onRemoveFinished: () => void
}): React.JSX.Element | null {
  const [filter, setFilter] = useState<InventoryFilter>('all')
  const [query, setQuery] = useState('')
  const finished = sessions.filter(session => ['completed', 'failed', 'stopped', 'interrupted'].includes(session.status))
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return sessions.filter(session => {
      if (filter !== 'all' && session.recoverability !== filter) return false
      if (!normalized) return true
      return [session.providerId, session.prompt, session.lastSummary, session.resumeStrategy, session.recoverability]
        .join(' ')
        .toLowerCase()
        .includes(normalized)
    })
  }, [filter, query, sessions])
  if (!open) return null

  return (
    <div className="search-overlay" onClick={onClose}>
      <div className="search-overlay__panel session-manager" onClick={event => event.stopPropagation()}>
        <div className="session-manager__header">
          <div>
            <div className="sidebar__eyebrow">Session Manager</div>
            <strong>Session Inventory</strong>
          </div>
          <div className="sidebar__inline">
            <button className="sidebar__button sidebar__button--secondary" onClick={onRemoveFinished}>Clear Finished</button>
            <button className="sidebar__button sidebar__button--secondary" onClick={onClose}>Close</button>
          </div>
        </div>
        <div className="command-filters">
          {(['all', 'live', 'recoverable', 'relaunchable', 'terminal'] as InventoryFilter[]).map(value => (
            <button
              key={value}
              className={`command-filter ${filter === value ? 'command-filter--active' : ''}`}
              onClick={() => setFilter(value)}
            >
              {value === 'all' ? 'All' : prettyRecoverability(value)}
            </button>
          ))}
        </div>
        <input
          className="search-overlay__input"
          placeholder="Filter by provider, prompt, summary, or resume strategy"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
        <div className="search-overlay__results">
          {filtered.map(session => (
            <div key={session.id} className="session-manager__row">
              <div className="session-manager__meta">
                <strong>{session.providerId}</strong>
                <span className={`atlas-pill atlas-pill--${session.status}`}>{session.status}</span>
                <span className="atlas-pill">{prettyRecoverability(session.recoverability)}</span>
                <span className="atlas-pill">{session.resumeStrategy}</span>
                <span className="atlas-pill">{new Date(session.updatedAt).toLocaleString()}</span>
              </div>
              <small>{session.lastSummary || session.prompt.slice(0, 180)}</small>
              <div className="detail-list">
                <div className="detail-list__row"><span>Checkpoint</span><strong>{session.checkpoint ? `${session.checkpoint.lineCount} lines` : 'none'}</strong></div>
                <div className="detail-list__row"><span>Origin</span><strong>{session.originSessionId.slice(0, 8)}</strong></div>
                <div className="detail-list__row"><span>Resume Count</span><strong>{session.resumeCount}</strong></div>
              </div>
              {session.recoveryNotes.length > 0 ? <small>{session.recoveryNotes.join(' ')}</small> : null}
              <div className="sidebar__inline">
                {session.canResume ? <button className="sidebar__button sidebar__button--secondary" onClick={() => onResume(session.id)}>Resume</button> : null}
                {session.status === 'running' || session.status === 'queued' ? <button className="sidebar__button sidebar__button--secondary" onClick={() => onStop(session.id)}>Stop</button> : null}
                <button className="sidebar__button sidebar__button--secondary" onClick={() => onRemove(session.id)}>Remove</button>
              </div>
            </div>
          ))}
          {filtered.length === 0 ? <div className="search-overlay__empty">No sessions match the current recoverability filter.</div> : null}
          {sessions.length > 0 && finished.length === 0 ? <div className="search-overlay__empty">No finished sessions to clear.</div> : null}
        </div>
      </div>
    </div>
  )
}
