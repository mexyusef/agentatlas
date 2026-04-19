import type { AttentionItem, RemoteHost } from '../../../shared/types/app'

export function AttentionList({ items }: { items: AttentionItem[] }): React.JSX.Element {
  if (items.length === 0) {
    return <div className="sidebar__empty">No active attention items.</div>
  }
  return (
    <ul className="sidebar__providers">
      {items.map(item => (
        <li key={item.id} className="provider-row provider-row--stack">
          <div className="atlas-meta-row">
            <strong>{item.title}</strong>
            <span className={`atlas-pill atlas-pill--${item.severity === 'critical' ? 'failed' : item.severity === 'warning' ? 'queued' : 'running'}`}>{item.severity}</span>
          </div>
          <small>{item.detail}</small>
        </li>
      ))}
    </ul>
  )
}

export function RemoteHostList({ hosts }: { hosts: RemoteHost[] }): React.JSX.Element {
  if (hosts.length === 0) {
    return <div className="sidebar__empty">No SSH config hosts discovered.</div>
  }
  return (
    <ul className="sidebar__providers">
      {hosts.slice(0, 6).map(host => (
        <li key={host.id} className="provider-row provider-row--stack">
          <strong>{host.label}</strong>
          <span>{host.user ? `${host.user}@${host.host}` : host.host}</span>
        </li>
      ))}
    </ul>
  )
}
