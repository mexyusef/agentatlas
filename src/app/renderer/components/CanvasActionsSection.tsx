export function CanvasActionsSection({
  onCreateTask,
  onCreateNote,
  onCreateTerminal,
  onCreateBrowser,
  onOpenDocument,
  onSolo,
  onParallel,
  onReview,
  onStacked,
  smartLayoutEnabled,
  onToggleSmartLayout,
  onSmartLayout,
}: {
  onCreateTask: () => void
  onCreateNote: () => void
  onCreateTerminal: () => void
  onCreateBrowser: () => void
  onOpenDocument: () => void
  onSolo: () => void
  onParallel: () => void
  onReview: () => void
  onStacked: () => void
  smartLayoutEnabled: boolean
  onToggleSmartLayout: () => void
  onSmartLayout: () => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Canvas Actions</h2>
      <div className="sidebar__button-grid">
        <button className="sidebar__button sidebar__button--secondary" onClick={onCreateTask}>New Task</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onCreateNote}>New Note</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onCreateTerminal}>Terminal</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onCreateBrowser}>Browser</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onOpenDocument}>Open Document</button>
      </div>
      <div className="sidebar__button-grid">
        <button className="sidebar__button sidebar__button--secondary" onClick={onSolo}>Solo Agent</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onParallel}>Parallel</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onReview}>Review Board</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onStacked}>Stacked</button>
      </div>
      <div className="sidebar__button-grid">
        <button className="sidebar__button sidebar__button--secondary" onClick={onToggleSmartLayout}>
          {smartLayoutEnabled ? 'Auto Layout On' : 'Auto Layout Off'}
        </button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onSmartLayout}>Run Smart Layout</button>
      </div>
    </section>
  )
}
