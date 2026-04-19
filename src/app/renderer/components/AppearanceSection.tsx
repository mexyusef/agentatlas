import type { BootstrapPayload } from '../../../shared/types/app'

export function AppearanceSection({
  preferences,
  onSetTheme,
  onSetLayout,
}: {
  preferences: BootstrapPayload['preferences']
  onSetTheme: (themeId: BootstrapPayload['preferences']['themeId']) => void
  onSetLayout: (layoutMode: BootstrapPayload['preferences']['layoutMode']) => void
}): React.JSX.Element {
  return (
    <section className="sidebar__section">
      <h2>Appearance</h2>
      <label className="sidebar__label">
        Theme
        <select value={preferences.themeId} onChange={event => onSetTheme(event.target.value as BootstrapPayload['preferences']['themeId'])}>
          <option value="azure-glass">Brass Atelier</option>
          <option value="midnight-ops">Signal Noir</option>
          <option value="paper-grid">Paper Ledger</option>
          <option value="warm-console">Amber Console</option>
          <option value="field-notebook">Field Ledger</option>
        </select>
      </label>
      <label className="sidebar__label">
        Layout
        <select value={preferences.layoutMode} onChange={event => onSetLayout(event.target.value as BootstrapPayload['preferences']['layoutMode'])}>
          <option value="canvas">Canvas</option>
          <option value="panel">Panel</option>
        </select>
      </label>
    </section>
  )
}
