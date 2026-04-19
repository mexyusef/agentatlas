import React, { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import 'xterm/css/xterm.css'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from 'xterm'
import {
  Background,
  Controls,
  MiniMap,
  NodeResizer,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type ResizeParams,
} from '@xyflow/react'
import { SessionInventoryModal } from './components/SessionInventoryModal'
import { TemplateSection } from './components/TemplateSection'
import { CommandCenter } from './components/CommandCenter'
import { OperationsSection } from './components/OperationsSection'
import { LaunchSection } from './components/LaunchSection'
import { SessionControlSection } from './components/SessionControlSection'
import { WorkspaceSection } from './components/WorkspaceSection'
import { SpaceSection } from './components/SpaceSection'
import { AppearanceSection } from './components/AppearanceSection'
import { CanvasActionsSection } from './components/CanvasActionsSection'
import { ExtensionSection } from './components/ExtensionSection'
import { BrandSection } from './components/BrandSection'
import { ArchivesSection } from './components/ArchivesSection'
import { GitDiffPanel } from './components/GitDiffPanel'
import type {
  AtlasNode,
  BootstrapPayload,
  ExtensionSummary,
  GitFileDiff,
  LayoutMode,
  LayoutPresetId,
  ProviderInfo,
  SessionRecord,
} from '../../shared/types/app'

type AgentOption = { id: string; title: string }
type ContextNodeOption = { id: string; title: string; kind: string }
type CommandFilter = 'all' | 'actions' | 'nodes' | 'sessions' | 'spaces' | 'alerts' | 'remote'
type CommandResult = {
  id: string
  label: string
  meta: string
  group: Exclude<CommandFilter, 'all'>
  action: 'focus-node' | 'activate-space' | 'resume-session' | 'stop-session' | 'create-note' | 'create-task' | 'create-terminal' | 'create-browser' | 'open-document' | 'archive-workspace' | 'set-layout' | 'apply-layout-preset' | 'focus-alert' | 'copy-remote-host' | 'apply-smart-layout' | 'toggle-smart-layout' | 'apply-template' | 'restore-archive' | 'remove-node'
  nodeId?: string
  sessionId?: string
  spaceId?: string
  layoutMode?: LayoutMode
  presetId?: LayoutPresetId
  host?: string
  templateId?: string
  archiveId?: string
}

type ScoredCommandResult = CommandResult & { score: number }

type AtlasNodeData = AtlasNode['data'] & {
  atlasNode: AtlasNode
  agentOptions: AgentOption[]
  isExpanded: boolean
  onSave: (node: AtlasNode, patch: { title?: string; data?: Record<string, unknown> }) => void
  onResizeStart: () => void
  onResizeEnd: (node: AtlasNode, params: ResizeParams) => void
  onExpandNode: (node: AtlasNode) => void
  onLinkTask: (taskNodeId: string, agentNodeId: string | null) => void
  onAttachContext: (sourceNodeId: string, targetAgentNodeId: string | null) => void
  onSaveDocument: (nodeId: string, content: string) => void
  onOpenExternal: (url: string) => void
  onWriteSession: (sessionId: string, input: string) => void
  onResizeSession: (sessionId: string, cols: number, rows: number) => void
}

type FlowNode = Node<AtlasNodeData, AtlasNode['kind']>

function setEmbeddedSurfaceInteractionBlocked(blocked: boolean): void {
  if (typeof document === 'undefined') return
  document.querySelectorAll('webview, iframe').forEach(element => {
    ;(element as HTMLElement).style.pointerEvents = blocked ? 'none' : 'auto'
  })
}

function reportSlowPath(label: string, startedAt: number): void {
  if (typeof window === 'undefined') return
  const diagnosticsEnabled = import.meta.env.DEV || window.localStorage.getItem('agentatlas:perf') === '1'
  if (!diagnosticsEnabled) return
  const duration = performance.now() - startedAt
  if (duration < 14) return
  console.warn(`[perf] ${label} took ${duration.toFixed(1)}ms`)
}

function useBootstrap(): [BootstrapPayload | null, React.Dispatch<React.SetStateAction<BootstrapPayload | null>>] {
  const [snapshot, setSnapshot] = useState<BootstrapPayload | null>(null)
  useEffect(() => {
    let cancelled = false
    let frame = 0
    let pending: BootstrapPayload | null = null
    const flush = (): void => {
      frame = 0
      if (cancelled || !pending) return
      const startedAt = performance.now()
      const nextSnapshot = pending
      pending = null
      startTransition(() => {
        setSnapshot(nextSnapshot)
        reportSlowPath('workspace snapshot apply', startedAt)
      })
    }
    window.agentAtlas.bootstrap().then(value => {
      if (!cancelled) {
        startTransition(() => setSnapshot(value))
      }
    })
    const unsubscribe = window.agentAtlas.onRuntimeEvent(event => {
      if (event.type === 'workspace.updated') {
        pending = event.payload
        if (frame) return
        frame = window.requestAnimationFrame(flush)
        return
      }
      const startedAt = performance.now()
      startTransition(() => {
        setSnapshot(current => {
          if (!current || current.workspace.id !== event.payload.workspaceId) return current
          const nextSessions = current.sessions.map(session => session.id === event.payload.session.id ? event.payload.session : session)
          const existingSession = nextSessions.some(session => session.id === event.payload.session.id)
          const sessions = existingSession ? nextSessions : [...nextSessions, event.payload.session]
          const sessionInventory = event.payload.sessionInventoryEntry
            ? (() => {
                const nextInventory = current.sessionInventory.map(entry => entry.id === event.payload.sessionInventoryEntry?.id ? event.payload.sessionInventoryEntry : entry)
                return nextInventory.some(entry => entry.id === event.payload.sessionInventoryEntry?.id) ? nextInventory : [event.payload.sessionInventoryEntry, ...nextInventory]
              })()
            : current.sessionInventory
          const workspaceNodes = current.workspace.nodes.map(node => {
            if (event.payload.terminalNode && node.id === event.payload.terminalNode.id) return event.payload.terminalNode
            if (event.payload.agentNode && node.id === event.payload.agentNode.id) return event.payload.agentNode
            return node
          })
          return {
            ...current,
            sessions,
            sessionInventory,
            workspace: { ...current.workspace, nodes: workspaceNodes },
          }
        })
        reportSlowPath('session delta apply', startedAt)
      })
    })
    return () => {
      cancelled = true
      if (frame) window.cancelAnimationFrame(frame)
      unsubscribe()
    }
  }, [])
  return [snapshot, setSnapshot]
}

function useExtensions(trigger: unknown): ExtensionSummary[] {
  const [extensions, setExtensions] = useState<ExtensionSummary[]>([])
  useEffect(() => {
    let cancelled = false
    window.agentAtlas.listExtensions().then(value => {
      if (!cancelled) setExtensions(value)
    })
    return () => {
      cancelled = true
    }
  }, [trigger])
  return extensions
}

function normalizeUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return 'https://example.com'
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

function mergeHistory(history: string[], nextUrl: string): string[] {
  return [nextUrl, ...history.filter(item => item !== nextUrl)].slice(0, 8)
}

function scoreTextMatch(query: string, ...values: string[]): number {
  if (!query) return 1
  const haystack = values.join(' ').toLowerCase()
  if (!haystack) return -1
  if (haystack === query) return 160
  if (haystack.startsWith(query)) return 120
  if (haystack.includes(` ${query}`)) return 90
  if (haystack.includes(query)) return 60
  return -1
}

function isScoredResult(value: ScoredCommandResult | null): value is ScoredCommandResult {
  return value !== null
}

function Frame({ node, title, children, tone = 'default', footer, onResizeStart, onResizeEnd, onExpandNode, isExpanded = false }: { node: AtlasNode; title: string; children: React.ReactNode; tone?: 'default' | 'agent' | 'terminal' | 'task' | 'note' | 'document' | 'website' | 'extension'; footer?: React.ReactNode; onResizeStart?: () => void; onResizeEnd?: (node: AtlasNode, params: ResizeParams) => void; onExpandNode?: (node: AtlasNode) => void; isExpanded?: boolean }): React.JSX.Element {
  return (
    <div className={`atlas-node atlas-node--${tone}`}>
      {node.kind !== 'space' ? (
        <NodeResizer
          minWidth={240}
          minHeight={150}
          color="#8ab4ff"
          handleStyle={{ width: 16, height: 16, borderWidth: 2, borderRadius: 6, background: '#17110e' }}
          lineStyle={{ borderWidth: 4 }}
          onResizeStart={() => onResizeStart?.()}
          onResizeEnd={(_event, params) => onResizeEnd?.(node, params)}
        />
      ) : null}
      <div className="atlas-node__header">
        <strong>{title}</strong>
        <div className="atlas-node__header-actions">
          {node.kind !== 'space' ? <button className="inline-button inline-button--ghost atlas-node__header-button nodrag nopan nowheel" onClick={() => onExpandNode?.(node)}>{isExpanded ? 'Reset' : 'Large'}</button> : null}
          <span className="atlas-node__kind">{node.kind}</span>
        </div>
      </div>
      <div className="atlas-node__body nodrag nowheel">{children}</div>
      {footer ? <div className="atlas-node__footer">{footer}</div> : null}
    </div>
  )
}

function ContextAttach({ sourceNodeId, linkedAgentNodeId, agentOptions, onAttachContext }: { sourceNodeId: string; linkedAgentNodeId: string; agentOptions: AgentOption[]; onAttachContext: (sourceNodeId: string, targetAgentNodeId: string | null) => void }): React.JSX.Element {
  return (
    <select className="atlas-select atlas-select--compact" value={linkedAgentNodeId} onChange={event => onAttachContext(sourceNodeId, event.target.value || null)}>
      <option value="">Attach context</option>
      {agentOptions.map(option => (
        <option key={option.id} value={option.id}>
          {option.title}
        </option>
      ))}
    </select>
  )
}

function XTermViewport({
  output,
  sessionId,
  onWriteSession,
  onResizeSession,
}: {
  output: string
  sessionId: string
  onWriteSession: (sessionId: string, input: string) => void
  onResizeSession: (sessionId: string, cols: number, rows: number) => void
}): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const previousOutputRef = useRef('')
  const resizeSignatureRef = useRef('')
  const hostSizeRef = useRef('')
  const writeSessionRef = useRef(onWriteSession)
  const resizeSessionRef = useRef(onResizeSession)
  const shouldRetainFocusRef = useRef(false)
  const focusRestoreTimerRef = useRef<number | null>(null)

  const restoreTerminalFocus = (attempts = 6): void => {
    const terminal = terminalRef.current
    if (!terminal || !shouldRetainFocusRef.current) return
    if (focusRestoreTimerRef.current !== null) {
      window.clearTimeout(focusRestoreTimerRef.current)
      focusRestoreTimerRef.current = null
    }

    const run = (remaining: number): void => {
      const current = terminalRef.current
      if (!current || !shouldRetainFocusRef.current) return
      current.focus()
      if (remaining <= 1) return
      focusRestoreTimerRef.current = window.setTimeout(() => {
        focusRestoreTimerRef.current = null
        run(remaining - 1)
      }, 40)
    }

    requestAnimationFrame(() => run(attempts))
  }

  useEffect(() => {
    writeSessionRef.current = onWriteSession
    resizeSessionRef.current = onResizeSession
  }, [onResizeSession, onWriteSession])

  useEffect(() => {
    if (!hostRef.current || terminalRef.current) return
    const terminal = new Terminal({
      convertEol: true,
      cursorBlink: true,
      fontFamily: '"IBM Plex Mono", "Consolas", monospace',
      fontSize: 12,
      lineHeight: 1.15,
      scrollback: 8000,
      theme: {
        background: '#17120f',
        foreground: '#efe2d4',
        cursor: '#dca25e',
        cursorAccent: '#17120f',
        selectionBackground: 'rgba(220, 162, 94, 0.22)',
      },
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(hostRef.current)
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target
      shouldRetainFocusRef.current = Boolean(target instanceof globalThis.Node && hostRef.current?.contains(target))
    }
    const syncSize = (): void => {
      try {
        const host = hostRef.current
        if (!host) return
        const hostSize = `${host.clientWidth}x${host.clientHeight}`
        if (hostSizeRef.current === hostSize) return
        hostSizeRef.current = hostSize
        fit.fit()
        const signature = `${terminal.cols}x${terminal.rows}`
        if (resizeSignatureRef.current === signature) return
        resizeSignatureRef.current = signature
        resizeSessionRef.current(sessionId, terminal.cols, terminal.rows)
      } catch {
        // ignore fit errors during mount/unmount churn
      }
    }
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(syncSize)
    })
    observer.observe(hostRef.current)
    document.addEventListener('pointerdown', handlePointerDown, true)
    const disposable = terminal.onData(data => writeSessionRef.current(sessionId, data))
    const handleTerminalFocus = (): void => {
      shouldRetainFocusRef.current = true
    }
    const handleTerminalBlur = (): void => {
      restoreTerminalFocus()
    }
    terminal.textarea?.addEventListener('focus', handleTerminalFocus)
    terminal.textarea?.addEventListener('blur', handleTerminalBlur)
    terminal.attachCustomKeyEventHandler(event => {
      if (event.type !== 'keydown') return true
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
        void navigator.clipboard.writeText(terminal.getSelection())
        return false
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'v') {
        void navigator.clipboard.readText().then(text => {
          if (text) writeSessionRef.current(sessionId, text)
        })
        return false
      }
      return true
    })
    terminalRef.current = terminal
    fitRef.current = fit
    requestAnimationFrame(syncSize)
    return () => {
      disposable.dispose()
      terminal.textarea?.removeEventListener('focus', handleTerminalFocus)
      terminal.textarea?.removeEventListener('blur', handleTerminalBlur)
      observer.disconnect()
      document.removeEventListener('pointerdown', handlePointerDown, true)
      if (focusRestoreTimerRef.current !== null) {
        window.clearTimeout(focusRestoreTimerRef.current)
        focusRestoreTimerRef.current = null
      }
      terminal.dispose()
      terminalRef.current = null
      fitRef.current = null
      previousOutputRef.current = ''
      resizeSignatureRef.current = ''
      hostSizeRef.current = ''
      shouldRetainFocusRef.current = false
    }
  }, [sessionId])

  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) return
    if (output.startsWith(previousOutputRef.current)) terminal.write(output.slice(previousOutputRef.current.length))
    else {
      terminal.reset()
      terminal.write(output)
    }
    previousOutputRef.current = output
    terminal.scrollToBottom()
    if (shouldRetainFocusRef.current) {
      restoreTerminalFocus()
    }
  }, [output])

  return (
    <div
      ref={hostRef}
      className="terminal-shell nodrag nopan nowheel"
      onMouseDown={event => {
        event.stopPropagation()
        shouldRetainFocusRef.current = true
        terminalRef.current?.focus()
      }}
      onClick={event => {
        event.stopPropagation()
        shouldRetainFocusRef.current = true
        terminalRef.current?.focus()
      }}
      onDoubleClick={event => event.stopPropagation()}
      onWheel={event => event.stopPropagation()}
    />
  )
}

function SpaceNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const subtitle = String(data.atlasNode.data.subtitle ?? '')
  const agents = Number(data.atlasNode.data.activeAgentCount ?? 0)
  const tasks = Number(data.atlasNode.data.taskCount ?? 0)
  const warningState = String(data.atlasNode.data.warningState ?? 'healthy')
  return (
    <div className={`space-node space-node--${warningState}`}>
      <div className="space-node__label">
        <span>{data.atlasNode.title}</span>
        <small>{subtitle}</small>
      </div>
      <div className="space-node__stats">
        <span>{agents} agents</span>
        <span>{tasks} tasks</span>
      </div>
    </div>
  )
}

function AgentNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  const status = String(node.data.status ?? 'queued')
  const prompt = String(node.data.prompt ?? '')
  const providerId = String(node.data.providerId ?? 'demo')
  const lastSummary = String(node.data.lastSummary ?? '')
  const contextCount = Array.isArray(node.data.contextNodeIds) ? node.data.contextNodeIds.length : 0
  return (
    <Frame node={node} title={node.title} tone="agent" footer={<div className="atlas-meta-row"><span>{contextCount} context nodes</span><span>{lastSummary || 'No summary yet'}</span></div>} onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <div className="atlas-meta-row">
        <span className="atlas-pill">{providerId}</span>
        <span className={`atlas-pill atlas-pill--${status}`}>{status}</span>
      </div>
      <textarea className="atlas-textarea atlas-textarea--compact" defaultValue={prompt} onBlur={event => data.onSave(node, { data: { prompt: event.target.value } })} />
    </Frame>
  )
}

function TerminalNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  const output = String(node.data.output ?? '')
  const status = String(node.data.status ?? 'queued')
  const sessionId = String(node.data.sessionId ?? '')
  const lineCount = Number(node.data.outputLineCount ?? (output ? output.split(/\r?\n/).length : 0))
  const charCount = Number(node.data.outputCharCount ?? output.length)
  return (
    <Frame node={node} title={node.title} tone="terminal" footer={<div className="atlas-meta-row"><span>Click terminal body to focus. Type directly into the session.</span></div>} onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <div className="terminal-toolbar">
        <span className={`atlas-pill atlas-pill--${status}`}>{status}</span>
        <span className="atlas-pill">{lineCount} lines</span>
        <span className="atlas-pill">{charCount} chars</span>
        <button className="inline-button inline-button--ghost" onClick={() => void navigator.clipboard.writeText(output)}>
          Copy Output
        </button>
      </div>
      <XTermViewport
        output={output || 'Waiting for runtime output...\r\n'}
        sessionId={sessionId}
        onWriteSession={data.onWriteSession}
        onResizeSession={data.onResizeSession}
      />
    </Frame>
  )
}

function TaskNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  const linkedAgentNodeId = typeof node.data.linkedAgentNodeId === 'string' ? node.data.linkedAgentNodeId : ''
  return (
    <Frame node={node} title={node.title} tone="task" footer={<ContextAttach sourceNodeId={node.id} linkedAgentNodeId={linkedAgentNodeId} agentOptions={data.agentOptions} onAttachContext={data.onAttachContext} />} onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <input className="atlas-input" defaultValue={node.title} onBlur={event => data.onSave(node, { title: event.target.value })} />
      <div className="atlas-grid atlas-grid--two">
        <select className="atlas-select" value={String(node.data.status ?? 'todo')} onChange={event => data.onSave(node, { data: { status: event.target.value } })}>
          <option value="todo">Todo</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
          <option value="done">Done</option>
        </select>
        <select className="atlas-select" value={String(node.data.priority ?? 'medium')} onChange={event => data.onSave(node, { data: { priority: event.target.value } })}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="critical">Critical</option>
        </select>
      </div>
      <select className="atlas-select" value={linkedAgentNodeId} onChange={event => data.onLinkTask(node.id, event.target.value || null)}>
        <option value="">No linked agent</option>
        {data.agentOptions.map(option => (
          <option key={option.id} value={option.id}>
            {option.title}
          </option>
        ))}
      </select>
      <input className="atlas-input atlas-input--compact" defaultValue={String(node.data.summary ?? '')} placeholder="Task summary" onBlur={event => data.onSave(node, { data: { summary: event.target.value } })} />
      <textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.body ?? '')} onBlur={event => data.onSave(node, { data: { body: event.target.value } })} />
      <textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.outcome ?? '')} placeholder="Expected outcome" onBlur={event => data.onSave(node, { data: { outcome: event.target.value } })} />
    </Frame>
  )
}

function NoteNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  return (
    <Frame node={node} title={node.title} tone="note" footer={<ContextAttach sourceNodeId={node.id} linkedAgentNodeId="" agentOptions={data.agentOptions} onAttachContext={data.onAttachContext} />} onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <input className="atlas-input" defaultValue={node.title} onBlur={event => data.onSave(node, { title: event.target.value })} />
      <textarea className="atlas-textarea" defaultValue={String(node.data.body ?? '')} onBlur={event => data.onSave(node, { data: { body: event.target.value } })} />
    </Frame>
  )
}

function DocumentNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  const [content, setContent] = useState(String(node.data.content ?? ''))
  const path = String(node.data.path ?? '')
  useEffect(() => {
    setContent(String(node.data.content ?? ''))
  }, [node.data.content])
  return (
    <Frame node={node} title={node.title} tone="document" footer={<ContextAttach sourceNodeId={node.id} linkedAgentNodeId="" agentOptions={data.agentOptions} onAttachContext={data.onAttachContext} />} onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <div className="atlas-meta-row">
        <span className="atlas-pill">{path.split(/[\\/]/).slice(-2).join('/') || 'document'}</span>
        <button className="inline-button" onClick={() => data.onSaveDocument(node.id, content)}>Save</button>
      </div>
      <textarea className="atlas-textarea atlas-textarea--document" value={content} onChange={event => setContent(event.target.value)} onBlur={event => data.onSave(node, { data: { content: event.target.value } })} />
    </Frame>
  )
}

function WebsiteNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  const persistedUrl = normalizeUrl(String(node.data.url ?? 'https://example.com'))
  const history = Array.isArray(node.data.history) ? node.data.history.map(value => normalizeUrl(String(value))) : [persistedUrl]
  const partition = `persist:agentatlas-website-${node.id}`
  const webviewRef = useRef<HTMLElement | null>(null)
  const lastCommittedUrlRef = useRef(persistedUrl)
  const suppressNextBlurCommitRef = useRef(false)
  const [draftUrl, setDraftUrl] = useState(persistedUrl)
  const [statusLabel, setStatusLabel] = useState('ready')
  const [errorLabel, setErrorLabel] = useState('')

  useEffect(() => {
    setDraftUrl(persistedUrl)
    lastCommittedUrlRef.current = persistedUrl
  }, [persistedUrl])

  useEffect(() => {
    const webview = webviewRef.current as (HTMLElement & { src: string; canGoBack?: () => boolean; canGoForward?: () => boolean; goBack?: () => void; goForward?: () => void; reload?: () => void; addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void; removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void }) | null
    if (!webview) return
    const handleLoading = (): void => setStatusLabel('loading')
    const handleNavigation = (event: Event): void => {
      const detail = event as Event & { url?: string }
      if (detail.url) {
        const nextUrl = normalizeUrl(detail.url)
        lastCommittedUrlRef.current = nextUrl
        setDraftUrl(nextUrl)
        if (nextUrl !== persistedUrl) {
          data.onSave(node, { data: { url: nextUrl, currentUrl: nextUrl, history: mergeHistory(history, nextUrl) } })
        }
      }
      setErrorLabel('')
      setStatusLabel('ready')
    }
    const handleNavigationInPage = (event: Event): void => {
      const detail = event as Event & { url?: string }
      if (detail.url) {
        const nextUrl = normalizeUrl(detail.url)
        lastCommittedUrlRef.current = nextUrl
        setDraftUrl(nextUrl)
        if (nextUrl !== persistedUrl) {
          data.onSave(node, { data: { url: nextUrl, currentUrl: nextUrl, history: mergeHistory(history, nextUrl) } })
        }
      }
    }
    const handleTitle = (event: Event): void => {
      const detail = event as Event & { title?: string }
      if (detail.title) data.onSave(node, { data: { pageTitle: detail.title } })
    }
    const handleFailure = (event: Event): void => {
      const detail = event as Event & { errorDescription?: string }
      setStatusLabel('failed')
      setErrorLabel(detail.errorDescription ? String(detail.errorDescription) : 'Page load failed')
    }
    webview.addEventListener('did-start-loading', handleLoading)
    webview.addEventListener('did-navigate', handleNavigation)
    webview.addEventListener('did-navigate-in-page', handleNavigationInPage)
    webview.addEventListener('page-title-updated', handleTitle)
    webview.addEventListener('did-fail-load', handleFailure)
    return () => {
      webview.removeEventListener('did-start-loading', handleLoading)
      webview.removeEventListener('did-navigate', handleNavigation)
      webview.removeEventListener('did-navigate-in-page', handleNavigationInPage)
      webview.removeEventListener('page-title-updated', handleTitle)
      webview.removeEventListener('did-fail-load', handleFailure)
    }
  }, [data, history, node])

  const commitUrl = (): void => {
    if (suppressNextBlurCommitRef.current) {
      suppressNextBlurCommitRef.current = false
      return
    }
    const nextUrl = normalizeUrl(draftUrl)
    setDraftUrl(nextUrl)
    setErrorLabel('')
    if (nextUrl === lastCommittedUrlRef.current) return
    lastCommittedUrlRef.current = nextUrl
    data.onSave(node, { data: { url: nextUrl, currentUrl: nextUrl, history: mergeHistory(history, nextUrl) } })
    const webview = webviewRef.current as (HTMLElement & { src: string }) | null
    if (webview) webview.src = nextUrl
  }

  const jumpToHistory = (value: string): void => {
    const nextUrl = normalizeUrl(value)
    setDraftUrl(nextUrl)
    setErrorLabel('')
    if (nextUrl === lastCommittedUrlRef.current) return
    lastCommittedUrlRef.current = nextUrl
    data.onSave(node, { data: { url: nextUrl, currentUrl: nextUrl, history: mergeHistory(history, nextUrl) } })
    const webview = webviewRef.current as (HTMLElement & { src: string }) | null
    if (webview) webview.src = nextUrl
  }

  return (
    <Frame node={node} title={node.title} tone="website" footer={<ContextAttach sourceNodeId={node.id} linkedAgentNodeId="" agentOptions={data.agentOptions} onAttachContext={data.onAttachContext} />} onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <div className="browser-toolbar">
        <button className="inline-button" onClick={() => (webviewRef.current as { goBack?: () => void; canGoBack?: () => boolean } | null)?.canGoBack?.() && (webviewRef.current as { goBack?: () => void }).goBack?.()}>Back</button>
        <button className="inline-button" onClick={() => (webviewRef.current as { goForward?: () => void; canGoForward?: () => boolean } | null)?.canGoForward?.() && (webviewRef.current as { goForward?: () => void }).goForward?.()}>Forward</button>
        <button className="inline-button" onClick={() => (webviewRef.current as { reload?: () => void } | null)?.reload?.()}>Reload</button>
        <button className="inline-button" onClick={() => data.onOpenExternal(persistedUrl)}>External</button>
        <span className="atlas-pill">{statusLabel}</span>
      </div>
      <input
        className="atlas-input atlas-input--compact"
        value={draftUrl}
        onChange={event => setDraftUrl(event.target.value)}
        onBlur={commitUrl}
        onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          event.stopPropagation()
          suppressNextBlurCommitRef.current = true
          commitUrl()
        }}
      />
      <div className="browser-history">
        {history.map(item => (
          <button key={item} className={`history-chip ${item === persistedUrl ? 'history-chip--active' : ''}`} onClick={() => jumpToHistory(item)} title={item}>
            {new URL(item).hostname.replace(/^www\./, '')}
          </button>
        ))}
      </div>
      <div className="browser-frame-shell">
        <webview
          ref={value => {
            webviewRef.current = value as HTMLElement | null
          }}
          src={persistedUrl}
          partition={partition}
          className="browser-frame"
          allowpopups={false}
          webpreferences="contextIsolation=yes,sandbox=yes,javascript=yes"
        />
      </div>
      {errorLabel ? <div className="browser-error">{errorLabel}</div> : null}
      <textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.notes ?? '')} placeholder="Research notes" onBlur={event => data.onSave(node, { data: { notes: event.target.value } })} />
    </Frame>
  )
}

function ExtensionNode({ data }: NodeProps<FlowNode>): React.JSX.Element {
  const node = data.atlasNode
  return (
    <Frame node={node} title={node.title} tone="extension" onResizeStart={data.onResizeStart} onResizeEnd={data.onResizeEnd} onExpandNode={data.onExpandNode} isExpanded={data.isExpanded}>
      <div className="atlas-meta-row">
        <span className="atlas-pill">{String(node.data.extensionId ?? '')}</span>
        <span className="atlas-pill">{String(node.data.tier ?? 'safe')}</span>
      </div>
      <p className="atlas-paragraph">{String(node.data.description ?? '')}</p>
      <textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.body ?? '')} onBlur={event => data.onSave(node, { data: { body: event.target.value } })} />
    </Frame>
  )
}

const nodeTypes = { space: SpaceNode, agent: AgentNode, terminal: TerminalNode, task: TaskNode, note: NoteNode, document: DocumentNode, website: WebsiteNode, extension: ExtensionNode }

function PanelLayout({ nodes, sessions }: { nodes: AtlasNode[]; sessions: SessionRecord[] }): React.JSX.Element {
  const sessionMap = new Map(sessions.filter(session => session.agentNodeId).map(session => [session.agentNodeId as string, session]))
  const groups: Array<{ title: string; kinds: AtlasNode['kind'][] }> = [
    { title: 'Tasks', kinds: ['task'] },
    { title: 'Context', kinds: ['note', 'document', 'website'] },
    { title: 'Agents', kinds: ['agent', 'terminal'] },
    { title: 'Extensions', kinds: ['extension'] },
  ]
  return (
    <div className="panel-layout panel-layout--grouped">
      {groups.map(group => {
        const scoped = nodes.filter(node => group.kinds.includes(node.kind))
        if (scoped.length === 0) return null
        return (
          <section key={group.title} className="panel-group">
            <header className="panel-group__header"><strong>{group.title}</strong><span>{scoped.length} cards</span></header>
            <div className="panel-group__cards">
              {scoped.map(node => (
                <article key={node.id} className={`panel-card panel-card--${node.kind}`}>
                  <header className="panel-card__header"><strong>{node.title}</strong><span>{node.kind}</span></header>
                  <div className="panel-card__body">
                    {'summary' in node.data && typeof node.data.summary === 'string' ? <p>{node.data.summary}</p> : null}
                    {'body' in node.data && typeof node.data.body === 'string' ? <p>{node.data.body.slice(0, 220)}</p> : null}
                    {'content' in node.data && typeof node.data.content === 'string' ? <p>{node.data.content.slice(0, 220)}</p> : null}
                    {'notes' in node.data && typeof node.data.notes === 'string' ? <p>{node.data.notes.slice(0, 220)}</p> : null}
                    {'url' in node.data && typeof node.data.url === 'string' ? <p>{node.data.url}</p> : null}
                    {node.kind === 'agent' ? <p>{sessionMap.get(node.id)?.lastSummary || 'No summary yet'}</p> : null}
                    {node.kind === 'terminal' ? <pre>{String(node.data.output ?? '').slice(-240)}</pre> : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function OnboardingCard({ onDismiss, onCreateTerminal, onCreateNote }: { onDismiss: () => void; onCreateTerminal: () => void; onCreateNote: () => void }): React.JSX.Element {
  return (
    <section className="onboarding-card">
      <div className="sidebar__eyebrow">Welcome</div>
      <h2>Operate From The Canvas</h2>
      <p className="atlas-paragraph">Create a terminal, pin a mission note, then attach context before launching agents. Collapse the rails when you want more canvas space.</p>
      <div className="sidebar__button-grid">
        <button className="sidebar__button" onClick={onCreateTerminal}>New Terminal</button>
        <button className="sidebar__button sidebar__button--secondary" onClick={onCreateNote}>New Note</button>
      </div>
      <button className="inline-button inline-button--ghost" onClick={onDismiss}>Dismiss</button>
    </section>
  )
}

function Inspector({
  node,
  sessions,
  providers,
  onSave,
  onSaveDocument,
  onOpenExternal,
  onRemoveNode,
  gitDiff,
  gitDiffLoading,
  selectedGitPath,
  collapsed,
  onToggleCollapsed,
}: {
  node: AtlasNode | null
  sessions: SessionRecord[]
  providers: ProviderInfo[]
  onSave: (node: AtlasNode, patch: { title?: string; data?: Record<string, unknown> }) => void
  onSaveDocument: (nodeId: string, content: string) => void
  onOpenExternal: (url: string) => void
  onRemoveNode: (nodeId: string) => void
  gitDiff: GitFileDiff | null
  gitDiffLoading: boolean
  selectedGitPath: string | null
  collapsed: boolean
  onToggleCollapsed: () => void
}): React.JSX.Element {
  const [draftDocument, setDraftDocument] = useState('')
  useEffect(() => {
    setDraftDocument(node?.kind === 'document' ? String(node.data.content ?? '') : '')
  }, [node])
  if (collapsed) {
    return (
      <aside className="detail-rail detail-rail--collapsed">
        <button className="rail-toggle" onClick={onToggleCollapsed} title="Expand inspector">Show</button>
      </aside>
    )
  }
  if (!node) {
    return (
      <aside className="detail-rail">
        <button className="rail-toggle rail-toggle--inside" onClick={onToggleCollapsed} title="Collapse inspector">Hide</button>
        <section className="detail-card">
          <div className="sidebar__eyebrow">Inspector</div>
          <h2>No Focus</h2>
          <p className="atlas-paragraph">Select a node to refine tasks, review sessions, or inspect research context.</p>
        </section>
        <GitDiffPanel diff={gitDiff} loading={gitDiffLoading} selectedPath={selectedGitPath} />
      </aside>
    )
  }

  const session = sessions.find(item => item.agentNodeId === node.id || item.terminalNodeId === node.id) ?? null
  const provider = node.kind === 'agent' ? providers.find(item => item.id === String(node.data.providerId ?? '')) : null

  return (
    <aside className="detail-rail">
      <button className="rail-toggle rail-toggle--inside" onClick={onToggleCollapsed} title="Collapse inspector">Hide</button>
      <section className="detail-card">
        <div className="sidebar__eyebrow">Inspector</div>
        <h2>{node.title}</h2>
        <div className="atlas-meta-row">
          <span className="atlas-pill">{node.kind}</span>
          {provider ? <span className="atlas-pill">{provider.label}</span> : null}
          {session ? <span className={`atlas-pill atlas-pill--${session.status}`}>{session.status}</span> : null}
        </div>
      </section>
      <section className="detail-card">
        <label className="sidebar__label">Title<input className="atlas-input atlas-input--compact" defaultValue={node.title} onBlur={event => onSave(node, { title: event.target.value })} /></label>
        {node.kind === 'task' ? (
          <>
            <label className="sidebar__label">Status<select className="atlas-select" value={String(node.data.status ?? 'todo')} onChange={event => onSave(node, { data: { status: event.target.value } })}><option value="todo">Todo</option><option value="active">Active</option><option value="blocked">Blocked</option><option value="done">Done</option></select></label>
            <label className="sidebar__label">Priority<select className="atlas-select" value={String(node.data.priority ?? 'medium')} onChange={event => onSave(node, { data: { priority: event.target.value } })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
            <label className="sidebar__label">Summary<textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.summary ?? '')} onBlur={event => onSave(node, { data: { summary: event.target.value } })} /></label>
            <label className="sidebar__label">Execution Notes<textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.body ?? '')} onBlur={event => onSave(node, { data: { body: event.target.value } })} /></label>
            <label className="sidebar__label">Outcome<textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.outcome ?? '')} onBlur={event => onSave(node, { data: { outcome: event.target.value } })} /></label>
            <label className="sidebar__label">Acceptance<textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.acceptance ?? '')} onBlur={event => onSave(node, { data: { acceptance: event.target.value } })} /></label>
          </>
        ) : null}
        {node.kind === 'website' ? (
          <>
            <label className="sidebar__label">URL<input className="atlas-input atlas-input--compact" defaultValue={String(node.data.url ?? '')} onBlur={event => onSave(node, { data: { url: normalizeUrl(event.target.value), currentUrl: normalizeUrl(event.target.value) } })} /></label>
            <label className="sidebar__label">Notes<textarea className="atlas-textarea atlas-textarea--compact" defaultValue={String(node.data.notes ?? '')} onBlur={event => onSave(node, { data: { notes: event.target.value } })} /></label>
            {Array.isArray(node.data.history) && node.data.history.length > 0 ? <div className="detail-list">{node.data.history.map(item => <div key={String(item)} className="detail-list__row"><span>{new URL(String(item)).hostname.replace(/^www\./, '')}</span><button className="inline-button inline-button--ghost" onClick={() => onOpenExternal(String(item))}>Open</button></div>)}</div> : null}
            <button className="sidebar__button" onClick={() => onOpenExternal(normalizeUrl(String(node.data.url ?? '')))}>Open Externally</button>
          </>
        ) : null}
        {node.kind === 'document' ? (
          <>
            <label className="sidebar__label">Path<input className="atlas-input atlas-input--compact" value={String(node.data.path ?? '')} readOnly /></label>
            <label className="sidebar__label">Content<textarea className="atlas-textarea atlas-textarea--document" value={draftDocument} onChange={event => setDraftDocument(event.target.value)} /></label>
            <button className="sidebar__button" onClick={() => onSaveDocument(node.id, draftDocument)}>Save Document</button>
          </>
        ) : null}
        {node.kind === 'note' ? <label className="sidebar__label">Body<textarea className="atlas-textarea" defaultValue={String(node.data.body ?? '')} onBlur={event => onSave(node, { data: { body: event.target.value } })} /></label> : null}
        {node.kind === 'agent' ? (
          <div className="detail-list">
            <div className="detail-list__row"><span>Provider</span><strong>{provider?.label ?? String(node.data.providerId ?? '')}</strong></div>
            <div className="detail-list__row"><span>Last Summary</span><strong>{String(node.data.lastSummary ?? 'No summary yet')}</strong></div>
            <div className="detail-list__row"><span>Recoverability</span><strong>{session?.recoverability ?? 'unknown'}</strong></div>
            <div className="detail-list__row"><span>Resume Strategy</span><strong>{session?.resumeStrategy ?? 'fresh-launch'}</strong></div>
          </div>
        ) : null}
        {node.kind === 'terminal' ? <label className="sidebar__label">Session Output<textarea className="atlas-textarea atlas-textarea--document" value={String(node.data.output ?? '')} readOnly /></label> : null}
        {node.kind !== 'space' ? <button className="sidebar__button sidebar__button--secondary" onClick={() => onRemoveNode(node.id)}>Remove Node</button> : null}
      </section>
      <GitDiffPanel diff={gitDiff} loading={gitDiffLoading} selectedPath={selectedGitPath} />
    </aside>
  )
}

function Shell({ snapshot, setSnapshot, extensions }: { snapshot: BootstrapPayload; setSnapshot: React.Dispatch<React.SetStateAction<BootstrapPayload | null>>; extensions: ExtensionSummary[] }): React.JSX.Element {
  const flow = useReactFlow()
  const workspaceId = snapshot.workspace.id
  const activeSpace = snapshot.spaces.find(space => space.id === snapshot.workspace.activeSpaceId) ?? null
  const [prompt, setPrompt] = useState('Summarize the current workspace and propose the next implementation step.')
  const [providerId, setProviderId] = useState<ProviderInfo['id']>('demo')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFilter, setSearchFilter] = useState<CommandFilter>('all')
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null)
  const [launchContextIds, setLaunchContextIds] = useState<string[]>([])
  const [recentCommandIds, setRecentCommandIds] = useState<string[]>([])
  const [sessionInventoryOpen, setSessionInventoryOpen] = useState(false)
  const [selectedGitPath, setSelectedGitPath] = useState<string | null>(snapshot.git?.changedFiles[0]?.path ?? null)
  const [gitDiff, setGitDiff] = useState<GitFileDiff | null>(null)
  const [gitDiffLoading, setGitDiffLoading] = useState(false)
  const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState(snapshot.preferences.leftSidebarCollapsed)
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState(snapshot.preferences.rightSidebarCollapsed)
  const [expandedNodeFrames, setExpandedNodeFrames] = useState<Record<string, { x: number; y: number; width: number; height: number }>>({})
  const autoLayoutSignatureRef = useRef('')
  const expandedNodeId = Object.keys(expandedNodeFrames)[0] ?? null

  useEffect(() => { document.documentElement.dataset.theme = snapshot.preferences.themeId }, [snapshot.preferences.themeId])
  useEffect(() => { setLeftSidebarCollapsed(snapshot.preferences.leftSidebarCollapsed) }, [snapshot.preferences.leftSidebarCollapsed])
  useEffect(() => { setRightSidebarCollapsed(snapshot.preferences.rightSidebarCollapsed) }, [snapshot.preferences.rightSidebarCollapsed])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(value => !value) }
      if (event.key === 'Escape' && expandedNodeId) {
        event.preventDefault()
        void resetExpandedNode()
        return
      }
      if (event.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expandedNodeId])
  useEffect(() => {
    if (!focusedNodeId || snapshot.preferences.layoutMode === 'panel') return
    const node = snapshot.workspace.nodes.find(item => item.id === focusedNodeId)
    if (!node) return
    flow.setCenter(node.x + node.width / 2, node.y + node.height / 2, { duration: 400, zoom: 0.9 })
  }, [flow, focusedNodeId, snapshot.preferences.layoutMode, snapshot.workspace.nodes])
  useEffect(() => {
    const available = snapshot.git?.changedFiles.map(file => file.path) ?? []
    if (available.length === 0) {
      setSelectedGitPath(null)
      setGitDiff(null)
      return
    }
    if (!selectedGitPath || !available.includes(selectedGitPath)) {
      setSelectedGitPath(available[0])
    }
  }, [selectedGitPath, snapshot.git])
  useEffect(() => {
    let cancelled = false
    if (!selectedGitPath) {
      setGitDiff(null)
      return
    }
    setGitDiffLoading(true)
    window.agentAtlas.getGitDiff({ workspaceId, path: selectedGitPath }).then(value => {
      if (!cancelled) setGitDiff(value)
    }).finally(() => {
      if (!cancelled) setGitDiffLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [selectedGitPath, workspaceId])
  useEffect(() => {
    setExpandedNodeFrames(current => {
      const valid = new Set(snapshot.workspace.nodes.map(node => node.id))
      const next = Object.fromEntries(Object.entries(current).filter(([nodeId]) => valid.has(nodeId)))
      return Object.keys(next).length === Object.keys(current).length ? current : next
    })
  }, [snapshot.workspace.nodes])
  useEffect(() => {
    if (!snapshot.preferences.smartLayoutEnabled) {
      autoLayoutSignatureRef.current = ''
      return
    }
    const signature = [
      snapshot.workspace.activeSpaceId ?? 'none',
      snapshot.workspace.nodes
        .filter(node => node.kind !== 'space')
        .map(node => `${node.id}:${node.kind}:${node.spaceId ?? 'none'}`)
        .sort()
        .join('|'),
    ].join('::')
    if (!signature || autoLayoutSignatureRef.current === signature) return
    autoLayoutSignatureRef.current = signature
    void window.agentAtlas.applySmartLayout(workspaceId).then(applySnapshot)
  }, [snapshot.preferences.smartLayoutEnabled, snapshot.workspace.activeSpaceId, snapshot.workspace.nodes, workspaceId])

  const applySnapshot = (next: BootstrapPayload): void => setSnapshot(next)
  const persistContent = async (node: AtlasNode, patch: { title?: string; data?: Record<string, unknown> }): Promise<void> => applySnapshot(await window.agentAtlas.updateNodeContent({ workspaceId, nodeId: node.id, title: patch.title, data: patch.data }))
  const persistDocument = async (nodeId: string, content: string): Promise<void> => applySnapshot(await window.agentAtlas.saveDocument({ workspaceId, nodeId, content }))
  const removeNode = async (nodeId: string): Promise<void> => {
    if (focusedNodeId === nodeId) setFocusedNodeId(null)
    applySnapshot(await window.agentAtlas.removeNode({ workspaceId, nodeId }))
  }
  const beginCanvasInteraction = (): void => setEmbeddedSurfaceInteractionBlocked(true)
  const persistResize = async (node: AtlasNode, params: ResizeParams): Promise<void> => {
    try {
      if (expandedNodeFrames[node.id]) {
        setExpandedNodeFrames(current => {
          const next = { ...current }
          delete next[node.id]
          return next
        })
      }
      applySnapshot(await window.agentAtlas.updateNodeFrame({ workspaceId, nodeId: node.id, x: params.x, y: params.y, width: params.width, height: params.height }))
    } finally {
      setEmbeddedSurfaceInteractionBlocked(false)
    }
  }
  const resetExpandedNode = async (): Promise<void> => {
    const targetNodeId = Object.keys(expandedNodeFrames)[0]
    if (!targetNodeId) return
    const frame = expandedNodeFrames[targetNodeId]
    setExpandedNodeFrames({})
    applySnapshot(await window.agentAtlas.updateNodeFrame({ workspaceId, nodeId: targetNodeId, ...frame }))
  }
  const expandNode = async (node: AtlasNode): Promise<void> => {
    const restore = expandedNodeFrames[node.id]
    if (restore) {
      setExpandedNodeFrames(current => {
        const next = { ...current }
        delete next[node.id]
        return next
      })
      applySnapshot(await window.agentAtlas.updateNodeFrame({ workspaceId, nodeId: node.id, ...restore }))
      return
    }
    const activeExpandedNodeId = Object.keys(expandedNodeFrames)[0]
    if (activeExpandedNodeId) {
      const activeRestore = expandedNodeFrames[activeExpandedNodeId]
      setExpandedNodeFrames({})
      await window.agentAtlas.updateNodeFrame({ workspaceId, nodeId: activeExpandedNodeId, ...activeRestore })
    }
    const leftRail = leftSidebarCollapsed ? 84 : 340
    const rightRail = rightSidebarCollapsed ? 72 : 320
    const padding = 72
    const width = Math.max(560, Math.min(1240, window.innerWidth - leftRail - rightRail - padding))
    const height = Math.max(420, Math.min(860, window.innerHeight - 160))
    const viewport = flow.getViewport()
    const stageWidth = window.innerWidth - leftRail - rightRail
    const x = Math.max(24, (-viewport.x) + Math.max(24, (stageWidth - width) / 2))
    const y = Math.max(24, (-viewport.y) + Math.max(24, (window.innerHeight - height) / 2))
    setExpandedNodeFrames(current => ({
      ...current,
      [node.id]: { x: node.x, y: node.y, width: node.width, height: node.height },
    }))
    applySnapshot(await window.agentAtlas.updateNodeFrame({ workspaceId, nodeId: node.id, x, y, width, height }))
    setFocusedNodeId(node.id)
  }
  const linkTask = async (taskNodeId: string, agentNodeId: string | null): Promise<void> => applySnapshot(await window.agentAtlas.linkTaskToAgent({ workspaceId, taskNodeId, agentNodeId }))
  const attachContext = async (sourceNodeId: string, targetAgentNodeId: string | null): Promise<void> => applySnapshot(await window.agentAtlas.attachContext({ workspaceId, sourceNodeId, targetAgentNodeId }))
  const writeSession = (sessionId: string, input: string): void => {
    void window.agentAtlas.writeSession({ workspaceId, sessionId, input })
  }
  const resizeSession = (sessionId: string, cols: number, rows: number): void => {
    void window.agentAtlas.resizeSession({ workspaceId, sessionId, cols, rows })
  }

  const deferredSearchQuery = useDeferredValue(searchQuery)
  const agentOptions = useMemo(() => snapshot.workspace.nodes.filter(node => node.kind === 'agent').map(node => ({ id: node.id, title: node.title })), [snapshot.workspace.nodes])
  const contextCandidates = useMemo<ContextNodeOption[]>(() => snapshot.workspace.nodes.filter(node => ['task', 'note', 'document', 'website'].includes(node.kind)).map(node => ({ id: node.id, title: node.title, kind: node.kind })), [snapshot.workspace.nodes])
  const sessionStatsByTerminalNodeId = useMemo(() => new Map(snapshot.sessions.map(session => [session.terminalNodeId, {
    outputLineCount: session.checkpoint?.lineCount ?? (session.output ? session.output.split(/\r?\n/).length : 0),
    outputCharCount: session.checkpoint?.outputChars ?? session.output.length,
  }])), [snapshot.sessions])
  const spaceOverlay = useMemo(() => {
    const spaceMap = new Map(snapshot.spaces.map(space => [space.id, space]))
    return snapshot.workspace.nodes.map(node => node.kind !== 'space' ? node : ({ ...node, data: { ...node.data, activeAgentCount: spaceMap.get(node.id)?.activeAgentCount ?? 0, taskCount: spaceMap.get(node.id)?.taskCount ?? 0, warningState: spaceMap.get(node.id)?.warningState ?? 'healthy' } }))
  }, [snapshot.spaces, snapshot.workspace.nodes])

  const nodes = useMemo(() => {
    const startedAt = performance.now()
    const nextNodes = spaceOverlay.map(node => ({
      id: node.id,
      type: node.kind,
      position: { x: node.x, y: node.y },
      selected: node.id === focusedNodeId,
      className: expandedNodeId ? (expandedNodeId === node.id ? 'flow-node--focus' : 'flow-node--muted') : '',
      data: {
        ...node.data,
        ...(node.kind === 'terminal' ? (sessionStatsByTerminalNodeId.get(node.id) ?? {}) : {}),
        atlasNode: node,
        agentOptions,
        isExpanded: Boolean(expandedNodeFrames[node.id]),
        onSave: persistContent,
        onResizeStart: beginCanvasInteraction,
        onResizeEnd: persistResize,
        onExpandNode: expandNode,
        onLinkTask: linkTask,
        onAttachContext: attachContext,
        onSaveDocument: persistDocument,
        onOpenExternal: (url: string) => void window.agentAtlas.openExternal(url),
        onWriteSession: writeSession,
        onResizeSession: resizeSession,
      },
      draggable: node.kind !== 'space',
      selectable: true,
      style: { width: node.width, height: node.height },
    })) as FlowNode[]
    reportSlowPath('react-flow node projection', startedAt)
    return nextNodes
  }, [agentOptions, attachContext, expandNode, expandedNodeFrames, expandedNodeId, focusedNodeId, linkTask, persistContent, persistDocument, resizeSession, sessionStatsByTerminalNodeId, spaceOverlay])

  const edges = useMemo(() => snapshot.links.map(link => ({ id: link.id, source: link.sourceNodeId, target: link.targetNodeId, animated: link.kind === 'task-assignment', className: link.kind === 'task-assignment' ? 'atlas-edge atlas-edge--assignment' : 'atlas-edge atlas-edge--context' } satisfies Edge)), [snapshot.links])
  const handleNodeDragStart = (): void => setEmbeddedSurfaceInteractionBlocked(true)
  const handleNodeDragStop = async (_event: unknown, node: FlowNode): Promise<void> => {
    try {
      applySnapshot(await window.agentAtlas.updateNodeFrame({ workspaceId, nodeId: node.id, x: node.position.x, y: node.position.y, width: Number(node.width ?? node.measured?.width ?? 320), height: Number(node.height ?? node.measured?.height ?? 240) }))
    } finally {
      setEmbeddedSurfaceInteractionBlocked(false)
    }
  }

  const activeSessions = snapshot.sessions.filter(session => ['queued', 'running', 'interrupted'].includes(session.status))
  const workspaceAgentCount = useMemo(() => snapshot.workspace.nodes.filter(node => node.kind === 'agent').length, [snapshot.workspace.nodes])
  const workspaceTaskCount = useMemo(() => snapshot.workspace.nodes.filter(node => node.kind === 'task').length, [snapshot.workspace.nodes])
  const commandResults = useMemo<CommandResult[]>(() => {
    const startedAt = performance.now()
    const query = deferredSearchQuery.trim().toLowerCase()
    const rank = <T extends CommandResult>(result: T, ...values: string[]): ScoredCommandResult | null => {
      const base = scoreTextMatch(query, ...values)
      if (base < 0) return null
      const recentBonus = recentCommandIds.includes(result.id) ? 40 : 0
      return { ...result, score: base + recentBonus }
    }
    const nodeResults = snapshot.workspace.nodes
      .map(node => rank({ id: `node:${node.id}`, label: node.title, meta: `${node.kind} node`, group: 'nodes', action: 'focus-node', nodeId: node.id }, node.title, node.kind))
      .filter(isScoredResult)
    const sessionResults = snapshot.sessions.flatMap(session =>
      [
        rank({ id: `resume:${session.id}`, label: `Resume ${session.providerId}`, meta: `${session.status} session`, group: 'sessions', action: 'resume-session', sessionId: session.id }, session.providerId, session.prompt, session.lastSummary, session.status),
        ...(session.status === 'running'
          ? [rank({ id: `stop:${session.id}`, label: `Stop ${session.providerId}`, meta: session.lastSummary || session.status, group: 'sessions', action: 'stop-session', sessionId: session.id }, session.providerId, session.lastSummary, session.status)]
          : []),
      ].filter(isScoredResult),
    )
    const spaceResults = snapshot.spaces
      .map(space => rank({ id: `space:${space.id}`, label: space.title, meta: `${space.activeAgentCount} agents · ${space.taskCount} tasks`, group: 'spaces', action: 'activate-space', spaceId: space.id }, space.title, space.rootPath))
      .filter(isScoredResult)
    const alertResults = snapshot.health.attention
      .map(item => rank({ id: `alert:${item.id}`, label: item.title, meta: item.detail, group: 'alerts', action: 'focus-alert', sessionId: item.sessionId, spaceId: item.spaceId }, item.title, item.detail, item.severity))
      .filter(isScoredResult)
    const remoteResults = snapshot.remoteHosts
      .map(host => rank({ id: `remote:${host.id}`, label: host.label, meta: host.user ? `${host.user}@${host.host}` : host.host, group: 'remote', action: 'copy-remote-host', host: host.user ? `${host.user}@${host.host}` : host.host }, host.label, host.host, host.user ?? ''))
      .filter(isScoredResult)
    const templateResults = snapshot.templates
      .map(template => rank({ id: `template:${template.id}`, label: `Apply ${template.name}`, meta: `Saved template from ${new Date(template.createdAt).toLocaleString()}`, group: 'actions', action: 'apply-template', templateId: template.id }, template.name, template.createdAt))
      .filter(isScoredResult)
    const archiveResults = snapshot.archives
      .map(archive => rank({ id: `archive:${archive.id}`, label: `Restore ${archive.name}`, meta: `Archive from ${new Date(archive.createdAt).toLocaleString()}`, group: 'actions', action: 'restore-archive', archiveId: archive.id }, archive.name, archive.createdAt))
      .filter(isScoredResult)
    const actionResults = [
      { id: 'action:create-note', label: 'Create Note', meta: 'Canvas action', group: 'actions', action: 'create-note' },
      { id: 'action:create-task', label: 'Create Task', meta: 'Canvas action', group: 'actions', action: 'create-task' },
      { id: 'action:create-terminal', label: 'Create Terminal', meta: 'Canvas action', group: 'actions', action: 'create-terminal' },
      { id: 'action:create-browser', label: 'Create Browser Node', meta: 'Canvas action', group: 'actions', action: 'create-browser' },
      { id: 'action:open-document', label: 'Open Document', meta: 'Canvas action', group: 'actions', action: 'open-document' },
      { id: 'action:layout-canvas', label: 'Switch To Canvas Layout', meta: 'UI action', group: 'actions', action: 'set-layout', layoutMode: 'canvas' },
      { id: 'action:layout-panel', label: 'Switch To Panel Layout', meta: 'UI action', group: 'actions', action: 'set-layout', layoutMode: 'panel' },
      { id: 'action:preset-solo', label: 'Apply Solo Agent Layout', meta: 'Workspace preset', group: 'actions', action: 'apply-layout-preset', presetId: 'solo-agent' },
      { id: 'action:preset-parallel', label: 'Apply Parallel Agent Layout', meta: 'Workspace preset', group: 'actions', action: 'apply-layout-preset', presetId: 'parallel-agents' },
      { id: 'action:preset-review', label: 'Apply Review Board Layout', meta: 'Workspace preset', group: 'actions', action: 'apply-layout-preset', presetId: 'review-board' },
      { id: 'action:preset-stacked', label: 'Apply Stacked Board Layout', meta: 'Workspace preset', group: 'actions', action: 'apply-layout-preset', presetId: 'stacked-board' },
      { id: 'action:smart-layout', label: 'Apply Smart Layout', meta: 'Workspace automation', group: 'actions', action: 'apply-smart-layout' },
      { id: 'action:toggle-smart-layout', label: snapshot.preferences.smartLayoutEnabled ? 'Disable Auto Layout' : 'Enable Auto Layout', meta: 'Workspace automation', group: 'actions', action: 'toggle-smart-layout' },
      ...(focusedNodeId ? [{ id: `action:remove-node:${focusedNodeId}`, label: 'Remove Focused Node', meta: 'Canvas action', group: 'actions', action: 'remove-node', nodeId: focusedNodeId }] : []),
      { id: 'action:archive', label: 'Archive Workspace', meta: 'Workspace action', group: 'actions', action: 'archive-workspace' },
    ]
      .map(result => rank(result as CommandResult, result.label, result.meta))
      .filter(isScoredResult)
    const combined = [...actionResults, ...spaceResults, ...nodeResults, ...sessionResults, ...alertResults, ...remoteResults, ...templateResults, ...archiveResults]
      .sort((left, right) => right.score - left.score || left.label.localeCompare(right.label))
      .map(({ score: _score, ...result }) => result)
    const filtered = (searchFilter === 'all' ? combined : combined.filter(result => result.group === searchFilter)).slice(0, 28)
    reportSlowPath('command indexing', startedAt)
    return filtered
  }, [deferredSearchQuery, focusedNodeId, recentCommandIds, searchFilter, snapshot.preferences.smartLayoutEnabled, snapshot.sessions, snapshot.spaces, snapshot.workspace.nodes])

  const recordRecent = (id: string): void => setRecentCommandIds(value => [id, ...value.filter(item => item !== id)].slice(0, 8))
  const handleCommandPick = async (result: CommandResult): Promise<void> => {
    recordRecent(result.id)
    if (result.action === 'focus-node' && result.nodeId) { setFocusedNodeId(result.nodeId); setSearchOpen(false); return }
    if (result.action === 'activate-space' && result.spaceId) { applySnapshot(await window.agentAtlas.activateSpace({ workspaceId, spaceId: result.spaceId })); setFocusedNodeId(result.spaceId); setSearchOpen(false); return }
    if (result.action === 'resume-session' && result.sessionId) { applySnapshot(await window.agentAtlas.resumeSession({ workspaceId, sessionId: result.sessionId })); setSearchOpen(false); return }
    if (result.action === 'stop-session' && result.sessionId) { applySnapshot(await window.agentAtlas.stopSession({ workspaceId, sessionId: result.sessionId })); setSearchOpen(false); return }
    if (result.action === 'create-note') { applySnapshot(await window.agentAtlas.createNode({ workspaceId, spaceId: activeSpace?.id ?? null, kind: 'note' })); setSearchOpen(false); return }
    if (result.action === 'create-task') { applySnapshot(await window.agentAtlas.createNode({ workspaceId, spaceId: activeSpace?.id ?? null, kind: 'task' })); setSearchOpen(false); return }
    if (result.action === 'create-terminal') { applySnapshot(await window.agentAtlas.launchTerminal({ workspaceId, spaceId: activeSpace?.id ?? null })); setSearchOpen(false); return }
    if (result.action === 'create-browser') { applySnapshot(await window.agentAtlas.createNode({ workspaceId, spaceId: activeSpace?.id ?? null, kind: 'website' })); setSearchOpen(false); return }
    if (result.action === 'open-document') { applySnapshot(await window.agentAtlas.openDocument({ workspaceId, spaceId: activeSpace?.id ?? null })); setSearchOpen(false); return }
    if (result.action === 'set-layout' && result.layoutMode) { applySnapshot(await window.agentAtlas.setPreferences({ layoutMode: result.layoutMode })); setSearchOpen(false); return }
    if (result.action === 'apply-layout-preset' && result.presetId) { applySnapshot(await window.agentAtlas.applyLayoutPreset({ workspaceId, presetId: result.presetId })); setSearchOpen(false); return }
    if (result.action === 'apply-smart-layout') { applySnapshot(await window.agentAtlas.applySmartLayout(workspaceId)); setSearchOpen(false); return }
    if (result.action === 'toggle-smart-layout') { applySnapshot(await window.agentAtlas.setPreferences({ smartLayoutEnabled: !snapshot.preferences.smartLayoutEnabled })); setSearchOpen(false); return }
    if (result.action === 'apply-template' && result.templateId) { applySnapshot(await window.agentAtlas.applyWorkspaceTemplate({ workspaceId, templateId: result.templateId })); setSearchOpen(false); return }
    if (result.action === 'restore-archive' && result.archiveId) { applySnapshot(await window.agentAtlas.restoreArchive({ workspaceId, archiveId: result.archiveId })); setSearchOpen(false); return }
    if (result.action === 'remove-node' && result.nodeId) { await removeNode(result.nodeId); setSearchOpen(false); return }
    if (result.action === 'focus-alert') {
      if (result.spaceId) {
        applySnapshot(await window.agentAtlas.activateSpace({ workspaceId, spaceId: result.spaceId }))
      }
      if (result.sessionId) {
        const related = snapshot.sessions.find(session => session.id === result.sessionId)
        if (related) setFocusedNodeId(related.agentNodeId ?? related.terminalNodeId)
      }
      setSearchOpen(false)
      return
    }
    if (result.action === 'copy-remote-host' && result.host) {
      await navigator.clipboard.writeText(result.host)
      setSearchOpen(false)
      return
    }
    applySnapshot(await window.agentAtlas.archiveWorkspace({ workspaceId }))
    setSearchOpen(false)
  }

  const activeSpaceId = activeSpace?.id ?? null
  const launchableContext = launchContextIds.filter(id => contextCandidates.some(candidate => candidate.id === id))
  const focusedNode = snapshot.workspace.nodes.find(node => node.id === focusedNodeId) ?? null
  const runningSessions = snapshot.sessionInventory.filter(session => session.status === 'running').length

  return (
    <div className={`app-shell app-shell--with-inspector${leftSidebarCollapsed ? ' app-shell--left-collapsed' : ''}${rightSidebarCollapsed ? ' app-shell--right-collapsed' : ''}`}>
      <CommandCenter open={searchOpen} query={searchQuery} filter={searchFilter} recentIds={recentCommandIds} setQuery={setSearchQuery} setFilter={setSearchFilter} results={commandResults} onClose={() => setSearchOpen(false)} onPick={result => void handleCommandPick(result)} />
      <SessionInventoryModal open={sessionInventoryOpen} sessions={snapshot.sessionInventory} onClose={() => setSessionInventoryOpen(false)} onResume={sessionId => void window.agentAtlas.resumeSession({ workspaceId, sessionId }).then(applySnapshot)} onStop={sessionId => void window.agentAtlas.stopSession({ workspaceId, sessionId }).then(applySnapshot)} onRemove={sessionId => void window.agentAtlas.removeSession({ workspaceId, sessionId }).then(applySnapshot)} onRemoveFinished={() => void window.agentAtlas.removeSessions({ workspaceId, sessionIds: snapshot.sessionInventory.filter(session => ['completed', 'failed', 'stopped', 'interrupted'].includes(session.status)).map(session => session.id) }).then(applySnapshot)} />
      <aside className={`sidebar${leftSidebarCollapsed ? ' sidebar--collapsed' : ''}`}>
        <button className="rail-toggle rail-toggle--inside" onClick={() => void window.agentAtlas.setPreferences({ leftSidebarCollapsed: !leftSidebarCollapsed }).then(applySnapshot)} title={leftSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {leftSidebarCollapsed ? 'Show' : 'Hide'}
        </button>
        {leftSidebarCollapsed ? (
          <div className="sidebar-collapsed-actions">
            <button className="sidebar__button sidebar__button--secondary" onClick={() => void window.agentAtlas.setPreferences({ leftSidebarCollapsed: false }).then(applySnapshot)}>Menu</button>
            <button className="sidebar__button sidebar__button--secondary" onClick={() => void window.agentAtlas.createNode({ workspaceId, spaceId: activeSpaceId, kind: 'task' }).then(applySnapshot)}>Task</button>
            <button className="sidebar__button sidebar__button--secondary" onClick={() => void window.agentAtlas.createNode({ workspaceId, spaceId: activeSpaceId, kind: 'note' }).then(applySnapshot)}>Note</button>
            <button className="sidebar__button sidebar__button--secondary" onClick={() => void window.agentAtlas.launchTerminal({ workspaceId, spaceId: activeSpaceId }).then(applySnapshot)}>Term</button>
          </div>
        ) : (
          <>
        <BrandSection workspaceName={snapshot.workspace.name} rootPath={snapshot.workspace.rootPath} onOpenCommandCenter={() => setSearchOpen(true)} onOpenSessions={() => setSessionInventoryOpen(true)} />
        <CanvasActionsSection onCreateTask={() => void window.agentAtlas.createNode({ workspaceId, spaceId: activeSpaceId, kind: 'task' }).then(applySnapshot)} onCreateNote={() => void window.agentAtlas.createNode({ workspaceId, spaceId: activeSpaceId, kind: 'note' }).then(applySnapshot)} onCreateTerminal={() => void window.agentAtlas.launchTerminal({ workspaceId, spaceId: activeSpaceId }).then(applySnapshot)} onCreateBrowser={() => void window.agentAtlas.createNode({ workspaceId, spaceId: activeSpaceId, kind: 'website' }).then(applySnapshot)} onOpenDocument={() => void window.agentAtlas.openDocument({ workspaceId, spaceId: activeSpaceId }).then(applySnapshot)} onSolo={() => void window.agentAtlas.applyLayoutPreset({ workspaceId, presetId: 'solo-agent' }).then(applySnapshot)} onParallel={() => void window.agentAtlas.applyLayoutPreset({ workspaceId, presetId: 'parallel-agents' }).then(applySnapshot)} onReview={() => void window.agentAtlas.applyLayoutPreset({ workspaceId, presetId: 'review-board' }).then(applySnapshot)} onStacked={() => void window.agentAtlas.applyLayoutPreset({ workspaceId, presetId: 'stacked-board' }).then(applySnapshot)} smartLayoutEnabled={snapshot.preferences.smartLayoutEnabled} onToggleSmartLayout={() => void window.agentAtlas.setPreferences({ smartLayoutEnabled: !snapshot.preferences.smartLayoutEnabled }).then(applySnapshot)} onSmartLayout={() => void window.agentAtlas.applySmartLayout(workspaceId).then(applySnapshot)} />
        <OperationsSection snapshot={snapshot} selectedGitPath={selectedGitPath} onSelectGitFile={setSelectedGitPath} />
        <AppearanceSection preferences={snapshot.preferences} onSetTheme={themeId => void window.agentAtlas.setPreferences({ themeId }).then(applySnapshot)} onSetLayout={layoutMode => void window.agentAtlas.setPreferences({ layoutMode }).then(applySnapshot)} />
        <WorkspaceSection workspaceId={workspaceId} workspaces={snapshot.workspaces} onCreate={() => void window.agentAtlas.createWorkspace({ name: 'New Workspace' }).then(applySnapshot)} onArchive={() => void window.agentAtlas.archiveWorkspace({ workspaceId }).then(applySnapshot)} onSwitch={nextWorkspaceId => void window.agentAtlas.switchWorkspace({ workspaceId: nextWorkspaceId }).then(applySnapshot)} />
        <SpaceSection activeSpaceId={activeSpaceId} spaces={snapshot.spaces} health={snapshot.health} onCreate={() => void window.agentAtlas.createSpace({ workspaceId }).then(applySnapshot)} onActivate={spaceId => void window.agentAtlas.activateSpace({ workspaceId, spaceId }).then(applySnapshot)} />
        <LaunchSection providers={snapshot.providers} providerId={providerId} setProviderId={setProviderId} prompt={prompt} setPrompt={setPrompt} contextCandidates={contextCandidates} launchContextIds={launchContextIds} setLaunchContextIds={setLaunchContextIds} onLaunch={() => void window.agentAtlas.launchSession({ workspaceId, providerId, prompt, spaceId: activeSpaceId, contextNodeIds: launchableContext }).then(applySnapshot)} />
        <TemplateSection workspaceId={workspaceId} templates={snapshot.templates} onSaveTemplate={name => void window.agentAtlas.saveWorkspaceTemplate({ workspaceId, name }).then(applySnapshot)} onApplyTemplate={templateId => void window.agentAtlas.applyWorkspaceTemplate({ workspaceId, templateId }).then(applySnapshot)} onDeleteTemplate={templateId => void window.agentAtlas.deleteWorkspaceTemplate({ workspaceId, templateId }).then(applySnapshot)} />
        <SessionControlSection sessionInventoryCount={snapshot.sessionInventory.length} runningSessions={runningSessions} activeSessions={activeSessions} onResume={sessionId => void window.agentAtlas.resumeSession({ workspaceId, sessionId }).then(applySnapshot)} onStop={sessionId => void window.agentAtlas.stopSession({ workspaceId, sessionId }).then(applySnapshot)} />
        <ArchivesSection archives={snapshot.archives} onRestore={archiveId => void window.agentAtlas.restoreArchive({ workspaceId, archiveId }).then(applySnapshot)} onDelete={archiveId => void window.agentAtlas.deleteArchive({ workspaceId, archiveId }).then(applySnapshot)} />
        <ExtensionSection extensions={extensions} onToggleEnabled={(extensionId, enabled) => void window.agentAtlas.setExtensionState({ extensionId, enabled }).then(applySnapshot)} onToggleApproved={(extensionId, approved) => void window.agentAtlas.setExtensionState({ extensionId, approved }).then(applySnapshot)} onCreateNode={(extensionId, nodeType) => void window.agentAtlas.createExtensionNode({ workspaceId, extensionId, nodeType }).then(applySnapshot)} />
          </>
        )}
      </aside>
      <main className="canvas-stage">
        <div className="transport-banner"><strong>Remote</strong><span>{snapshot.transport ? snapshot.transport.browserUrl : 'disabled'}</span></div>
        {!snapshot.preferences.onboardingDismissed ? <OnboardingCard onDismiss={() => void window.agentAtlas.setPreferences({ onboardingDismissed: true }).then(applySnapshot)} onCreateTerminal={() => void window.agentAtlas.launchTerminal({ workspaceId, spaceId: activeSpaceId }).then(applySnapshot)} onCreateNote={() => void window.agentAtlas.createNode({ workspaceId, spaceId: activeSpaceId, kind: 'note' }).then(applySnapshot)} /> : null}
        {snapshot.preferences.layoutMode === 'panel' ? <PanelLayout nodes={snapshot.workspace.nodes.filter(node => node.kind !== 'space')} sessions={snapshot.sessions} /> : <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeDragStart={handleNodeDragStart} onNodeDragStop={handleNodeDragStop} onNodeClick={(_event, node) => setFocusedNodeId(node.id)} fitView minZoom={0.2} maxZoom={1.8} deleteKeyCode={null} onlyRenderVisibleElements><Panel position="top-left" className="atlas-panel"><strong>Mission Control</strong><span>{activeSpace ? `${activeSpace.title} · ${activeSpace.activeAgentCount} active agents · ${activeSpace.taskCount} tasks` : 'Select a space to begin.'}</span></Panel><Panel position="top-right" className="atlas-panel atlas-panel--stats"><strong>Workspace HUD</strong><span>{workspaceAgentCount} agents · {workspaceTaskCount} tasks · {activeSessions.length} live sessions</span></Panel><Background gap={24} size={1} color="rgba(130,160,255,0.08)" /><MiniMap pannable zoomable /><Controls showInteractive={false} /></ReactFlow>}
      </main>
      <Inspector node={focusedNode} sessions={snapshot.sessions} providers={snapshot.providers} onSave={persistContent} onSaveDocument={persistDocument} onOpenExternal={url => void window.agentAtlas.openExternal(url)} onRemoveNode={nodeId => void removeNode(nodeId)} gitDiff={gitDiff} gitDiffLoading={gitDiffLoading} selectedGitPath={selectedGitPath} collapsed={rightSidebarCollapsed} onToggleCollapsed={() => void window.agentAtlas.setPreferences({ rightSidebarCollapsed: !rightSidebarCollapsed }).then(applySnapshot)} />
    </div>
  )
}

export function App(): React.JSX.Element {
  const [snapshot, setSnapshot] = useBootstrap()
  const extensions = useExtensions(snapshot)
  if (!snapshot) return <div className="loading-screen">Booting AgentAtlas…</div>
  return <ReactFlowProvider><Shell snapshot={snapshot} setSnapshot={setSnapshot} extensions={extensions} /></ReactFlowProvider>
}
