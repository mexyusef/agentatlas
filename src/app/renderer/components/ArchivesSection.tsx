import type { WorkspaceArchive } from '../../../shared/types/app'

export function ArchivesSection({
  archives,
  onRestore,
  onDelete,
}: {
  archives: WorkspaceArchive[]
  onRestore: (archiveId: string) => void
  onDelete: (archiveId: string) => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Archives</h2>
      <ul className="sidebar__providers">
        {archives.map(archive => (
          <li key={archive.id} className="provider-row provider-row--stack">
            <strong>{archive.name}</strong>
            <small>{new Date(archive.createdAt).toLocaleString()}</small>
            <div className="sidebar__inline">
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onRestore(archive.id)}>Restore</button>
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onDelete(archive.id)}>Delete</button>
            </div>
          </li>
        ))}
        {archives.length === 0 ? <li className="sidebar__empty">No archives yet</li> : null}
      </ul>
    </section>
  )
}
