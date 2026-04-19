import { useState } from 'react'
import type { BootstrapPayload } from '../../../shared/types/app'

export function TemplateSection({
  workspaceId,
  templates,
  onSaveTemplate,
  onApplyTemplate,
  onDeleteTemplate,
}: {
  workspaceId: string
  templates: BootstrapPayload['templates']
  onSaveTemplate: (name: string) => void
  onApplyTemplate: (templateId: string) => void
  onDeleteTemplate: (templateId: string) => void
}): React.JSX.Element {
  const [templateName, setTemplateName] = useState('')

  return (
    <section className="sidebar__section">
      <h2>Templates</h2>
      <label className="sidebar__label">
        Template Name
        <input
          className="atlas-input atlas-input--compact"
          value={templateName}
          placeholder="Current layout template"
          onChange={event => setTemplateName(event.target.value)}
        />
      </label>
      <button
        className="sidebar__button sidebar__button--secondary"
        onClick={() => {
          onSaveTemplate(templateName)
          setTemplateName('')
        }}
      >
        Save Current Space As Template
      </button>
      <ul className="sidebar__providers">
        {templates.map(template => (
          <li key={template.id} className="provider-row provider-row--stack">
            <strong>{template.name}</strong>
            <small>{new Date(template.createdAt).toLocaleString()}</small>
            <div className="sidebar__inline">
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onApplyTemplate(template.id)}>
                Apply Template
              </button>
              <button className="sidebar__button sidebar__button--secondary" onClick={() => onDeleteTemplate(template.id)}>
                Delete
              </button>
            </div>
          </li>
        ))}
        {templates.length === 0 ? <li className="sidebar__empty">No saved templates yet.</li> : null}
      </ul>
      <div className="sidebar__subtle">Workspace: {workspaceId}</div>
    </section>
  )
}
