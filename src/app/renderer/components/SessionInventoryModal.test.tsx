import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SessionInventoryModal } from './SessionInventoryModal'
import type { SessionInventoryEntry } from '../../../shared/types/app'

function createSession(overrides: Partial<SessionInventoryEntry>): SessionInventoryEntry {
  return {
    id: 'session-1',
    workspaceId: 'workspace-1',
    providerId: 'shell',
    prompt: 'Interactive shell',
    status: 'interrupted',
    startedAt: '2026-04-18T10:00:00.000Z',
    updatedAt: '2026-04-18T10:01:00.000Z',
    endedAt: '2026-04-18T10:01:00.000Z',
    lastSummary: 'Recovered prompt',
    resumeCount: 1,
    agentNodeId: null,
    terminalNodeId: 'terminal-1',
    spaceId: 'space-1',
    parentSessionId: null,
    originSessionId: 'origin-1',
    resumeStrategy: 'recover-interrupted',
    recoverability: 'recoverable',
    recoveryNotes: ['Interrupted output checkpoint is available.'],
    checkpoint: {
      outputChars: 42,
      lineCount: 3,
      lastSummary: 'Recovered prompt',
      updatedAt: '2026-04-18T10:01:00.000Z',
    },
    canResume: true,
    ...overrides,
  }
}

describe('SessionInventoryModal', () => {
  it('filters sessions by recoverability', () => {
    render(
      <SessionInventoryModal
        open
        sessions={[
          createSession({ id: 'recoverable', prompt: 'recoverable prompt', lastSummary: '', recoverability: 'recoverable' }),
          createSession({ id: 'terminal', prompt: 'terminal prompt', lastSummary: '', recoverability: 'terminal', canResume: false, checkpoint: null }),
        ]}
        onClose={vi.fn()}
        onResume={vi.fn()}
        onStop={vi.fn()}
        onRemove={vi.fn()}
        onRemoveFinished={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Terminal' }))

    expect(screen.getByText('terminal prompt')).toBeInTheDocument()
    expect(screen.queryByText('recoverable prompt')).not.toBeInTheDocument()
  })

  it('resumes matching sessions from search results', () => {
    const onResume = vi.fn()
    render(
      <SessionInventoryModal
        open
        sessions={[
          createSession({ id: 'match', prompt: 'shell for agentatlas workspace', lastSummary: '' }),
          createSession({ id: 'other', prompt: 'another prompt', lastSummary: '', recoverability: 'relaunchable', canResume: false }),
        ]}
        onClose={vi.fn()}
        onResume={onResume}
        onStop={vi.fn()}
        onRemove={vi.fn()}
        onRemoveFinished={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Filter by provider, prompt, summary, or resume strategy'), {
      target: { value: 'agentatlas' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))

    expect(screen.getByText('shell for agentatlas workspace')).toBeInTheDocument()
    expect(screen.queryByText('another prompt')).not.toBeInTheDocument()
    expect(onResume).toHaveBeenCalledWith('match')
  })
})
