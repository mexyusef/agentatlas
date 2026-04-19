export function BrandSection({
  workspaceName,
  rootPath,
  onOpenCommandCenter,
  onOpenSessions,
}: {
  workspaceName: string
  rootPath: string
  onOpenCommandCenter: () => void
  onOpenSessions: () => void
}): React.JSX.Element {
  return (
    <div className="sidebar__brand">
      <div>
        <div className="sidebar__eyebrow">AgentAtlas</div>
        <h1>{workspaceName}</h1>
        <div className="sidebar__subtle">{rootPath}</div>
      </div>
      <div className="sidebar__inline">
        <button className="sidebar__button sidebar__button--secondary" onClick={onOpenCommandCenter}>Command Center</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onOpenSessions}>Sessions</button>
      </div>
    </div>
  )
}
