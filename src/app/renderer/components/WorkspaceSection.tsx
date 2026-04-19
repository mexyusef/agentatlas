import type { WorkspaceSummary } from '../../../shared/types/app'

export function WorkspaceSection({
  workspaceId,
  workspaces,
  onCreate,
  onArchive,
  onSwitch,
}: {
  workspaceId: string
  workspaces: WorkspaceSummary[]
  onCreate: () => void
  onArchive: () => void
  onSwitch: (workspaceId: string) => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Workspaces</h2>
      <div className="sidebar__inline">
        <button className="sidebar__button sidebar__button--secondary" onClick={onCreate}>New Workspace</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onArchive}>Archive</button>
      </div>
      <ul className="sidebar__providers">
        {workspaces.map(workspace => (
          <li key={workspace.id} className={`provider-row ${workspace.id === workspaceId ? 'provider-row--active' : ''}`}>
            <button className="workspace-switch" onClick={() => onSwitch(workspace.id)}>
              <strong>{workspace.name}</strong>
              <span>{workspace.rootPath}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
