import type { ExtensionSummary } from '../../../shared/types/app'

export function ExtensionSection({
  extensions,
  onToggleEnabled,
  onToggleApproved,
  onCreateNode,
}: {
  extensions: ExtensionSummary[]
  onToggleEnabled: (extensionId: string, enabled: boolean) => void
  onToggleApproved: (extensionId: string, approved: boolean) => void
  onCreateNode: (extensionId: string, nodeType: string) => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Extensions</h2>
      <ul className="sidebar__providers">
        {extensions.map(extension => (
          <li key={extension.id} className="extension-card">
            <div className="provider-row">
              <strong>{extension.name}</strong>
              <span className="provider-pill">{extension.tier}</span>
            </div>
            <small>{extension.description || 'No description provided.'}</small>
            <div className="atlas-meta-row">
              <span className="atlas-pill">sdk {extension.sdkVersion}</span>
              {extension.permissions.map(permission => <span key={`${extension.id}:${permission}`} className="atlas-pill">{permission}</span>)}
              {extension.permissions.length === 0 ? <span className="atlas-pill">no extra permissions</span> : null}
            </div>
            <div className="atlas-meta-row">
              {extension.capabilities.map(capability => <span key={`${extension.id}:${capability}`} className="atlas-pill">{capability}</span>)}
            </div>
            <div className="sidebar__inline">
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onToggleEnabled(extension.id, !extension.enabled)}>
                {extension.enabled ? 'Disable' : 'Enable'}
              </button>
              {extension.tier !== 'safe' ? (
                <button className="sidebar__button sidebar__button--secondary" onClick={() => onToggleApproved(extension.id, !extension.approved)}>
                  {extension.approved ? 'Revoke' : 'Approve'}
                </button>
              ) : null}
            </div>
            <div className="atlas-meta-row">
              <span className={`atlas-pill atlas-pill--${extension.status === 'ready' ? 'completed' : extension.status === 'blocked' ? 'failed' : extension.status === 'disabled' ? 'stopped' : 'queued'}`}>{extension.status}</span>
              <span className={`atlas-pill atlas-pill--${extension.enabled ? 'completed' : 'stopped'}`}>{extension.enabled ? 'enabled' : 'disabled'}</span>
              <span className={`atlas-pill atlas-pill--${extension.approved ? 'completed' : 'queued'}`}>{extension.approved ? 'approved' : 'not approved'}</span>
              <span className={`atlas-pill atlas-pill--${extension.valid ? 'completed' : 'failed'}`}>{extension.valid ? 'valid' : 'blocked'}</span>
            </div>
            {extension.errors.length > 0 ? <small>{extension.errors.join(' ')}</small> : null}
            <div className="extension-card__actions">
              {extension.contributedNodes.map(node => (
                <button
                  key={`${extension.id}:${node.type}`}
                  disabled={extension.status !== 'ready'}
                  className="sidebar__button sidebar__button--secondary"
                  onClick={() => onCreateNode(extension.id, node.type)}
                >
                  {node.title}
                </button>
              ))}
            </div>
          </li>
        ))}
        {extensions.length === 0 ? <li className="sidebar__empty">No extensions found</li> : null}
      </ul>
    </section>
  )
}
