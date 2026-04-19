import type { BootstrapPayload, ProviderInfo } from '../../../shared/types/app'

type ContextNodeOption = { id: string; title: string; kind: string }

export function LaunchSection({
  providers,
  providerId,
  setProviderId,
  prompt,
  setPrompt,
  contextCandidates,
  launchContextIds,
  setLaunchContextIds,
  onLaunch,
}: {
  providers: BootstrapPayload['providers']
  providerId: ProviderInfo['id']
  setProviderId: (value: ProviderInfo['id']) => void
  prompt: string
  setPrompt: (value: string) => void
  contextCandidates: ContextNodeOption[]
  launchContextIds: string[]
  setLaunchContextIds: React.Dispatch<React.SetStateAction<string[]>>
  onLaunch: () => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Launch Agent</h2>
      <label className="sidebar__label">
        Provider
        <select value={providerId} onChange={event => setProviderId(event.target.value as ProviderInfo['id'])}>
          {providers.map(provider => (
            <option key={provider.id} value={provider.id}>
              {provider.label}{!provider.available ? ' (not installed)' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="sidebar__label">
        Prompt
        <textarea value={prompt} onChange={event => setPrompt(event.target.value)} rows={4} />
      </label>
      <label className="sidebar__label">
        Launch Context
        <div className="context-picker">
          {contextCandidates.map(candidate => (
            <label key={candidate.id} className="context-chip">
              <input
                type="checkbox"
                checked={launchContextIds.includes(candidate.id)}
                onChange={event =>
                  setLaunchContextIds(value => event.target.checked ? [...value, candidate.id] : value.filter(item => item !== candidate.id))
                }
              />
              <span>{candidate.title}</span>
              <small>{candidate.kind}</small>
            </label>
          ))}
        </div>
      </label>
      <button className="sidebar__button" onClick={onLaunch}>Launch Session</button>
    </section>
  )
}
