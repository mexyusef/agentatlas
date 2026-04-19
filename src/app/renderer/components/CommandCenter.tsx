type CommandFilter = 'all' | 'actions' | 'nodes' | 'sessions' | 'spaces' | 'alerts' | 'remote'

type CommandResult = {
  id: string
  label: string
  meta: string
  group: Exclude<CommandFilter, 'all'>
}

export function CommandCenter<TResult extends CommandResult>({
  open,
  query,
  filter,
  recentIds,
  setQuery,
  setFilter,
  results,
  onClose,
  onPick,
}: {
  open: boolean
  query: string
  filter: CommandFilter
  recentIds: string[]
  setQuery: (value: string) => void
  setFilter: (value: CommandFilter) => void
  results: TResult[]
  onClose: () => void
  onPick: (result: TResult) => void
}): React.JSX.Element | null {
  if (!open) return null
  const groups: Array<{ id: CommandFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'actions', label: 'Actions' },
    { id: 'nodes', label: 'Nodes' },
    { id: 'sessions', label: 'Sessions' },
    { id: 'spaces', label: 'Spaces' },
    { id: 'alerts', label: 'Alerts' },
    { id: 'remote', label: 'Remote' },
  ]

  return (
    <div className="search-overlay" onClick={onClose}>
      <div className="search-overlay__panel" onClick={event => event.stopPropagation()}>
        <input autoFocus className="search-overlay__input" placeholder="Search nodes, spaces, sessions, actions..." value={query} onChange={event => setQuery(event.target.value)} />
        <div className="command-filters">
          {groups.map(group => (
            <button key={group.id} className={`command-filter ${filter === group.id ? 'command-filter--active' : ''}`} onClick={() => setFilter(group.id)}>
              {group.label}
            </button>
          ))}
        </div>
        <div className="search-overlay__results">
          {results.map(result => (
            <button key={result.id} className="search-overlay__item" onClick={() => onPick(result)}>
              <strong>{result.label}{recentIds.includes(result.id) ? <span className="search-overlay__badge">recent</span> : null}</strong>
              <span>{result.meta}</span>
            </button>
          ))}
          {results.length === 0 ? <div className="search-overlay__empty">No matches.</div> : null}
        </div>
      </div>
    </div>
  )
}
