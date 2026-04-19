import type { SpaceSummary, WorkspaceHealthSummary } from '../../../shared/types/app'

export function SpaceSection({
  activeSpaceId,
  spaces,
  health,
  onCreate,
  onActivate,
}: {
  activeSpaceId: string | null
  spaces: SpaceSummary[]
  health: WorkspaceHealthSummary
  onCreate: () => void
  onActivate: (spaceId: string) => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Spaces</h2>
      <button className="sidebar__button sidebar__button--secondary" onClick={onCreate}>New Space</button>
      <ul className="sidebar__providers">
        {spaces.map(space => {
          const spaceHealth = health.spaces.find(item => item.spaceId === space.id)
          return (
            <li key={space.id} className={`provider-row provider-row--stack ${space.id === activeSpaceId ? 'provider-row--active' : ''}`}>
              <button className="workspace-switch" onClick={() => onActivate(space.id)}>
                <strong>{space.title}</strong>
                <span>{space.activeAgentCount} agents, {space.taskCount} tasks{spaceHealth && spaceHealth.attentionCount > 0 ? ` · ${spaceHealth.attentionCount} alerts` : ''}</span>
                <small>{space.rootPath}</small>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
