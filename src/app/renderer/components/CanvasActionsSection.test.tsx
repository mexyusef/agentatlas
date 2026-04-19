import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CanvasActionsSection } from './CanvasActionsSection'

describe('CanvasActionsSection', () => {
  it('renders terminal creation and smart layout controls', () => {
    render(
      <CanvasActionsSection
        onCreateTask={vi.fn()}
        onCreateNote={vi.fn()}
        onCreateTerminal={vi.fn()}
        onCreateBrowser={vi.fn()}
        onOpenDocument={vi.fn()}
        onSolo={vi.fn()}
        onParallel={vi.fn()}
        onReview={vi.fn()}
        onStacked={vi.fn()}
        smartLayoutEnabled={false}
        onToggleSmartLayout={vi.fn()}
        onSmartLayout={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Terminal' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Auto Layout Off' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run Smart Layout' })).toBeInTheDocument()
  })

  it('invokes handlers for terminal creation and layout toggles', () => {
    const onCreateTerminal = vi.fn()
    const onToggleSmartLayout = vi.fn()

    render(
      <CanvasActionsSection
        onCreateTask={vi.fn()}
        onCreateNote={vi.fn()}
        onCreateTerminal={onCreateTerminal}
        onCreateBrowser={vi.fn()}
        onOpenDocument={vi.fn()}
        onSolo={vi.fn()}
        onParallel={vi.fn()}
        onReview={vi.fn()}
        onStacked={vi.fn()}
        smartLayoutEnabled={true}
        onToggleSmartLayout={onToggleSmartLayout}
        onSmartLayout={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Terminal' }))
    fireEvent.click(screen.getByRole('button', { name: 'Auto Layout On' }))

    expect(onCreateTerminal).toHaveBeenCalledTimes(1)
    expect(onToggleSmartLayout).toHaveBeenCalledTimes(1)
  })
})
