import type { GitFileDiff } from '../../../shared/types/app'

export function GitDiffPanel({
  diff,
  loading,
  selectedPath,
}: {
  diff: GitFileDiff | null
  loading: boolean
  selectedPath: string | null
}): React.JSX.Element {
  return (
    <section className="detail-card">
      <div className="sidebar__eyebrow">Git Review</div>
      <h2>{selectedPath ?? 'No File Selected'}</h2>
      {!selectedPath ? <p className="atlas-paragraph">Pick a changed file from the Operations sidebar to inspect its diff.</p> : null}
      {loading ? <p className="atlas-paragraph">Loading diff…</p> : null}
      {selectedPath && !loading && !diff ? <p className="atlas-paragraph">No diff could be loaded for this file.</p> : null}
      {diff ? (
        <>
          <div className="atlas-meta-row">
            <span className="atlas-pill">{diff.status}</span>
            {diff.oldPath ? <span className="atlas-pill">{diff.oldPath}</span> : null}
            <span className="atlas-pill">{diff.hunks.length} hunks</span>
          </div>
          <div className="git-diff">
            {diff.hunks.map((hunk, index) => (
              <div key={`${hunk.header}:${index}`} className="git-diff__hunk">
                <div className="git-diff__header">{hunk.header}</div>
                {hunk.lines.map((line, lineIndex) => (
                  <div key={`${index}:${lineIndex}`} className={`git-diff__line git-diff__line--${line.type}`}>
                    <span className="git-diff__number">{line.oldNumber ?? ''}</span>
                    <span className="git-diff__number">{line.newNumber ?? ''}</span>
                    <code>{line.text || ' '}</code>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {diff.truncated ? <small>Diff output truncated after the first large hunk segment for readability.</small> : null}
        </>
      ) : null}
    </section>
  )
}
