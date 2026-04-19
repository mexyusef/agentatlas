import type { BootstrapPayload } from '../../../shared/types/app'
import { AttentionList, RemoteHostList } from './OperationalLists'

export function OperationsSection({
  snapshot,
  selectedGitPath,
  onSelectGitFile,
}: {
  snapshot: BootstrapPayload
  selectedGitPath: string | null
  onSelectGitFile: (path: string) => void
}): React.JSX.Element {
  const gitChangedCount = snapshot.git?.changedFiles.length ?? 0
  const activeAttention = snapshot.health.attention

  return (
    <>
      <section className="sidebar__section">
        <h2>Operations</h2>
        <div className="detail-list">
          <div className="detail-list__row"><span>Sessions</span><strong>{snapshot.usage.totalSessions}</strong></div>
          <div className="detail-list__row"><span>Running</span><strong>{snapshot.usage.runningSessions}</strong></div>
          <div className="detail-list__row"><span>Output</span><strong>{snapshot.usage.outputChars.toLocaleString()} chars</strong></div>
          <div className="detail-list__row"><span>Attention</span><strong>{activeAttention.length}</strong></div>
        </div>
      </section>

      <section className="sidebar__section">
        <h2>Usage</h2>
        <ul className="sidebar__providers">
          {snapshot.usage.providers.map(provider => (
            <li key={provider.providerId} className="provider-row provider-row--stack">
              <div className="atlas-meta-row"><strong>{provider.providerId}</strong><span className="atlas-pill">{provider.sessionCount} sessions</span></div>
              <small>{provider.runningCount} running · {provider.completedCount} completed · {provider.outputChars.toLocaleString()} chars</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="sidebar__section">
        <h2>Attention Feed</h2>
        <AttentionList items={activeAttention.slice(0, 6)} />
      </section>

      <section className="sidebar__section">
        <h2>Git Workspace</h2>
        {snapshot.git ? (
          <>
            <div className="detail-list">
              <div className="detail-list__row"><span>Branch</span><strong>{snapshot.git.branch ?? 'detached'}</strong></div>
              <div className="detail-list__row"><span>Ahead / Behind</span><strong>{snapshot.git.aheadBy} / {snapshot.git.behindBy}</strong></div>
              <div className="detail-list__row"><span>Changed Files</span><strong>{gitChangedCount}</strong></div>
            </div>
            <ul className="sidebar__providers">
              {snapshot.git.changedFiles.slice(0, 5).map(file => (
                <li key={file.path}>
                  <button
                    className={`workspace-switch ${selectedGitPath === file.path ? 'provider-row--active' : ''}`}
                    onClick={() => onSelectGitFile(file.path)}
                  >
                    <div className="atlas-meta-row"><strong>{file.path}</strong><span className="atlas-pill">{file.status}</span></div>
                    <small>+{file.insertions} / -{file.deletions}</small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="sidebar__empty">No git repository detected for this workspace.</div>
        )}
      </section>

      <section className="sidebar__section">
        <h2>Remote Hosts</h2>
        <RemoteHostList hosts={snapshot.remoteHosts} />
      </section>
    </>
  )
}
