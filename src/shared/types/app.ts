export type NodeKind =
  | 'space'
  | 'agent'
  | 'terminal'
  | 'task'
  | 'note'
  | 'document'
  | 'website'
  | 'extension'

export type SessionStatus = 'queued' | 'running' | 'completed' | 'failed' | 'stopped' | 'interrupted'
export type SessionResumeStrategy = 'fresh-launch' | 'resume-fork' | 'recover-interrupted'
export type SessionRecoverability = 'live' | 'recoverable' | 'relaunchable' | 'terminal'
export type LinkKind = 'task-assignment' | 'context'
export type ThemeId = 'azure-glass' | 'midnight-ops' | 'paper-grid' | 'warm-console' | 'field-notebook'
export type LayoutMode = 'canvas' | 'panel'
export type LayoutPresetId = 'solo-agent' | 'parallel-agents' | 'review-board' | 'stacked-board'
export type ExtensionPermission = 'workspace.read' | 'workspace.write' | 'control.invoke'
export type ExtensionCapability = 'canvas-node' | 'power-command' | 'workspace-read' | 'workspace-write' | 'control-invoke'
export type AttentionSeverity = 'info' | 'warning' | 'critical'
export type RemoteHostStatus = 'online' | 'offline' | 'unknown'

export interface ProviderInfo {
  id: 'demo' | 'claude-code' | 'codex' | 'opencode' | 'shell'
  label: string
  command: string | null
  available: boolean
  launchSupport: 'native' | 'demo-only'
}

export interface AtlasNode {
  id: string
  workspaceId: string
  spaceId: string | null
  kind: NodeKind
  title: string
  x: number
  y: number
  width: number
  height: number
  data: Record<string, unknown>
}

export interface AtlasWorkspace {
  id: string
  name: string
  rootPath: string
  activeSpaceId: string | null
  nodes: AtlasNode[]
}

export interface WorkspaceSummary {
  id: string
  name: string
  rootPath: string
  activeSpaceId: string | null
}

export interface SpaceSummary {
  id: string
  workspaceId: string
  title: string
  rootPath: string
  x: number
  y: number
  width: number
  height: number
  nodeCount: number
  activeAgentCount: number
  taskCount: number
  warningState: 'healthy' | 'warning'
}

export interface NodeLink {
  id: string
  workspaceId: string
  sourceNodeId: string
  targetNodeId: string
  kind: LinkKind
  label: string | null
}

export interface WorkspaceArchive {
  id: string
  workspaceId: string
  name: string
  createdAt: string
}

export interface WorkspaceTemplate {
  id: string
  workspaceId: string
  name: string
  createdAt: string
}

export interface UiPreferences {
  themeId: ThemeId
  layoutMode: LayoutMode
  smartLayoutEnabled: boolean
  leftSidebarCollapsed: boolean
  rightSidebarCollapsed: boolean
  onboardingDismissed: boolean
}

export interface TransportStatus {
  url: string
  browserUrl: string
  token: string
}

export interface SessionRecord {
  id: string
  workspaceId: string
  spaceId: string | null
  agentNodeId: string | null
  terminalNodeId: string
  providerId: ProviderInfo['id']
  command: string
  args: string[]
  prompt: string
  status: SessionStatus
  output: string
  startedAt: string
  updatedAt: string
  endedAt: string | null
  pid: number | null
  lastSummary: string
  resumeCount: number
  contextNodeIds: string[]
  parentSessionId: string | null
  originSessionId: string
  resumeStrategy: SessionResumeStrategy
  recoverability: SessionRecoverability
  recoveryNotes: string[]
  checkpoint: SessionCheckpointSummary | null
}

export interface SessionInventoryEntry {
  id: string
  workspaceId: string
  providerId: ProviderInfo['id']
  prompt: string
  status: SessionStatus
  startedAt: string
  updatedAt: string
  endedAt: string | null
  lastSummary: string
  resumeCount: number
  agentNodeId: string | null
  terminalNodeId: string
  spaceId: string | null
  parentSessionId: string | null
  originSessionId: string
  resumeStrategy: SessionResumeStrategy
  recoverability: SessionRecoverability
  recoveryNotes: string[]
  checkpoint: SessionCheckpointSummary | null
  canResume: boolean
}

export interface SessionCheckpointSummary {
  outputChars: number
  lineCount: number
  lastSummary: string
  updatedAt: string
}

export interface ProviderUsage {
  providerId: ProviderInfo['id']
  sessionCount: number
  runningCount: number
  completedCount: number
  interruptedCount: number
  outputChars: number
}

export interface UsageSnapshot {
  refreshedAt: string
  totalSessions: number
  runningSessions: number
  outputChars: number
  providers: ProviderUsage[]
}

export interface GitFileChange {
  path: string
  status: string
  insertions: number
  deletions: number
}

export interface GitWorkspaceStatus {
  rootPath: string | null
  branch: string | null
  aheadBy: number
  behindBy: number
  changedFiles: GitFileChange[]
  refreshedAt: string
}

export interface GitDiffLine {
  type: 'context' | 'add' | 'delete'
  oldNumber: number | null
  newNumber: number | null
  text: string
}

export interface GitDiffHunk {
  header: string
  lines: GitDiffLine[]
}

export interface GitFileDiff {
  path: string
  oldPath: string | null
  status: string
  hunks: GitDiffHunk[]
  truncated: boolean
  generatedAt: string
}

export interface AttentionItem {
  id: string
  scope: 'workspace' | 'space' | 'session'
  severity: AttentionSeverity
  title: string
  detail: string
  sessionId?: string
  spaceId?: string
}

export interface SpaceHealthSummary {
  spaceId: string
  attentionCount: number
  highestSeverity: AttentionSeverity | null
}

export interface WorkspaceHealthSummary {
  attention: AttentionItem[]
  spaces: SpaceHealthSummary[]
}

export interface RemoteHost {
  id: string
  label: string
  host: string
  user: string | null
  source: 'ssh-config'
  status: RemoteHostStatus
}

export interface BootstrapPayload {
  workspaces: WorkspaceSummary[]
  workspace: AtlasWorkspace
  spaces: SpaceSummary[]
  links: NodeLink[]
  providers: ProviderInfo[]
  sessions: SessionRecord[]
  sessionInventory: SessionInventoryEntry[]
  archives: WorkspaceArchive[]
  templates: WorkspaceTemplate[]
  preferences: UiPreferences
  transport: TransportStatus | null
  usage: UsageSnapshot
  git: GitWorkspaceStatus | null
  health: WorkspaceHealthSummary
  remoteHosts: RemoteHost[]
}

export interface LaunchSessionInput {
  workspaceId: string
  providerId: ProviderInfo['id']
  prompt: string
  spaceId?: string | null
  contextNodeIds?: string[]
}

export interface CreateWorkspaceInput {
  name?: string
  rootPath?: string
}

export interface SwitchWorkspaceInput {
  workspaceId: string
}

export interface CreateSpaceInput {
  workspaceId: string
  title?: string
  rootPath?: string
}

export interface SetActiveSpaceInput {
  workspaceId: string
  spaceId: string | null
}

export interface CreateArchiveInput {
  workspaceId: string
  name?: string
}

export interface RestoreArchiveInput {
  workspaceId: string
  archiveId: string
}

export interface DeleteArchiveInput {
  workspaceId: string
  archiveId: string
}

export interface SaveWorkspaceTemplateInput {
  workspaceId: string
  name?: string
}

export interface ApplyWorkspaceTemplateInput {
  workspaceId: string
  templateId: string
}

export interface DeleteWorkspaceTemplateInput {
  workspaceId: string
  templateId: string
}

export interface CreateNodeInput {
  workspaceId: string
  spaceId?: string | null
  kind: Extract<NodeKind, 'task' | 'note' | 'website' | 'extension'>
  title?: string
  data?: Record<string, unknown>
}

export interface UpdateNodeFrameInput {
  workspaceId: string
  nodeId: string
  x: number
  y: number
  width: number
  height: number
}

export interface UpdateNodeContentInput {
  workspaceId: string
  nodeId: string
  title?: string
  data?: Record<string, unknown>
}

export interface RemoveNodeInput {
  workspaceId: string
  nodeId: string
}

export interface RuntimeEvent {
  type: 'workspace.updated'
  payload: BootstrapPayload
}

export interface SessionDeltaPayload {
  workspaceId: string
  session: SessionRecord
  sessionInventoryEntry: SessionInventoryEntry | null
  terminalNode: AtlasNode | null
  agentNode: AtlasNode | null
}

export interface SessionDeltaEvent {
  type: 'session.updated'
  payload: SessionDeltaPayload
}

export type RuntimeEventMessage = RuntimeEvent | SessionDeltaEvent

export interface OpenDocumentInput {
  workspaceId: string
  spaceId?: string | null
  absolutePath?: string
}

export interface SaveDocumentInput {
  workspaceId: string
  nodeId: string
  content: string
}

export interface LinkTaskInput {
  workspaceId: string
  taskNodeId: string
  agentNodeId: string | null
}

export interface AttachContextInput {
  workspaceId: string
  sourceNodeId: string
  targetAgentNodeId: string | null
}

export interface SessionControlInput {
  workspaceId: string
  sessionId: string
}

export interface RemoveSessionInput {
  workspaceId: string
  sessionId: string
}

export interface RemoveSessionsInput {
  workspaceId: string
  sessionIds: string[]
}

export interface SessionWriteInput {
  workspaceId: string
  sessionId: string
  input: string
}

export interface SessionResizeInput {
  workspaceId: string
  sessionId: string
  cols: number
  rows: number
}

export interface LaunchTerminalInput {
  workspaceId: string
  spaceId?: string | null
  cwd?: string
}

export interface ExtensionManifest {
  id: string
  name: string
  version: string
  sdkVersion?: number
  tier: 'safe' | 'trusted' | 'power'
  description?: string
  enabled?: boolean
  main?: string
  permissions?: ExtensionPermission[]
  contributes?: {
    nodes?: Array<{
      type: string
      title: string
      description?: string
      defaultSize?: { width: number; height: number }
      defaultData?: Record<string, unknown>
    }>
    actions?: Array<{
      id: string
      title: string
      promptTemplate?: string
    }>
  }
}

export interface ExtensionSummary {
  id: string
  name: string
  version: string
  sdkVersion: number
  tier: ExtensionManifest['tier']
  description?: string
  enabled: boolean
  approved: boolean
  permissions: ExtensionPermission[]
  capabilities: ExtensionCapability[]
  status: 'ready' | 'approval-required' | 'disabled' | 'blocked'
  valid: boolean
  invalidReason?: string
  errors: string[]
  contributedNodes: Array<{
    type: string
    title: string
    description?: string
  }>
}

export interface SetExtensionStateInput {
  extensionId: string
  enabled?: boolean
  approved?: boolean
}

export interface SetPreferencesInput {
  themeId?: ThemeId
  layoutMode?: LayoutMode
  smartLayoutEnabled?: boolean
  leftSidebarCollapsed?: boolean
  rightSidebarCollapsed?: boolean
  onboardingDismissed?: boolean
}

export interface ApplyLayoutPresetInput {
  workspaceId: string
  presetId: LayoutPresetId
}

export interface GitDiffInput {
  workspaceId?: string
  path: string
}
