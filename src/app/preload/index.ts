import { contextBridge, ipcRenderer } from 'electron'
import type { ControlSurfaceRequest } from '../../shared/contracts/controlSurface'
import type {
  AttachContextInput,
  ApplyLayoutPresetInput,
  DeleteArchiveInput,
  DeleteWorkspaceTemplateInput,
  ApplyWorkspaceTemplateInput,
  BootstrapPayload,
  CreateArchiveInput,
  CreateNodeInput,
  CreateSpaceInput,
  CreateWorkspaceInput,
  ExtensionSummary,
  GitDiffInput,
  GitFileDiff,
  GitWorkspaceStatus,
  LaunchTerminalInput,
  RemoteHost,
  SessionInventoryEntry,
  LaunchSessionInput,
  LinkTaskInput,
  OpenDocumentInput,
  RemoveNodeInput,
  RemoveSessionInput,
  RemoveSessionsInput,
  RestoreArchiveInput,
  RuntimeEventMessage,
  SaveDocumentInput,
  SaveWorkspaceTemplateInput,
  SetExtensionStateInput,
  SetPreferencesInput,
  SessionControlInput,
  SessionResizeInput,
  SessionWriteInput,
  SetActiveSpaceInput,
  SwitchWorkspaceInput,
  UsageSnapshot,
  WorkspaceHealthSummary,
  UpdateNodeContentInput,
  UpdateNodeFrameInput,
} from '../../shared/types/app'

async function invoke<TPayload, TResult>(id: string, kind: 'command' | 'query', payload: TPayload): Promise<TResult> {
  const result = await ipcRenderer.invoke('control-surface:invoke', {
    id,
    kind,
    payload,
  } satisfies ControlSurfaceRequest)

  if (!result.ok) {
    throw new Error(result.error.message)
  }

  return result.value as TResult
}

const api = {
  bootstrap: (): Promise<BootstrapPayload> => invoke('workspace.bootstrap', 'query', undefined),
  listSessionInventory: (workspaceId?: string): Promise<SessionInventoryEntry[]> => invoke('session.inventory', 'query', workspaceId ? { workspaceId } : undefined),
  getUsageSnapshot: (): Promise<UsageSnapshot> => invoke('usage.current', 'query', undefined),
  getGitStatus: (workspaceId?: string): Promise<GitWorkspaceStatus | null> => invoke('git.status', 'query', workspaceId ? { workspaceId } : undefined),
  getGitDiff: (input: GitDiffInput): Promise<GitFileDiff | null> => invoke('git.diff', 'query', input),
  getWorkspaceHealth: (workspaceId?: string): Promise<WorkspaceHealthSummary> => invoke('workspace.health', 'query', workspaceId ? { workspaceId } : undefined),
  listRemoteHosts: (): Promise<RemoteHost[]> => invoke('remoteHosts.list', 'query', undefined),
  refreshProviders: (): Promise<BootstrapPayload> => invoke('provider.refresh', 'query', undefined),
  createWorkspace: (input: CreateWorkspaceInput): Promise<BootstrapPayload> => invoke('workspace.create', 'command', input),
  switchWorkspace: (input: SwitchWorkspaceInput): Promise<BootstrapPayload> => invoke('workspace.switch', 'command', input),
  archiveWorkspace: (input: CreateArchiveInput): Promise<BootstrapPayload> => invoke('workspace.archive', 'command', input),
  restoreArchive: (input: RestoreArchiveInput): Promise<BootstrapPayload> => invoke('workspace.restoreArchive', 'command', input),
  deleteArchive: (input: DeleteArchiveInput): Promise<BootstrapPayload> => invoke('workspace.deleteArchive', 'command', input),
  saveWorkspaceTemplate: (input: SaveWorkspaceTemplateInput): Promise<BootstrapPayload> => invoke('workspace.saveTemplate', 'command', input),
  applyWorkspaceTemplate: (input: ApplyWorkspaceTemplateInput): Promise<BootstrapPayload> => invoke('workspace.applyTemplate', 'command', input),
  deleteWorkspaceTemplate: (input: DeleteWorkspaceTemplateInput): Promise<BootstrapPayload> => invoke('workspace.deleteTemplate', 'command', input),
  createSpace: (input: CreateSpaceInput): Promise<BootstrapPayload> => invoke('space.create', 'command', input),
  activateSpace: (input: SetActiveSpaceInput): Promise<BootstrapPayload> => invoke('space.activate', 'command', input),
  createNode: (input: CreateNodeInput): Promise<BootstrapPayload> => invoke('node.create', 'command', input),
  openDocument: (input: OpenDocumentInput): Promise<BootstrapPayload> => invoke('document.open', 'command', input),
  saveDocument: (input: SaveDocumentInput): Promise<BootstrapPayload> => invoke('document.save', 'command', input),
  updateNodeFrame: (input: UpdateNodeFrameInput): Promise<BootstrapPayload> => invoke('node.updateFrame', 'command', input),
  updateNodeContent: (input: UpdateNodeContentInput): Promise<BootstrapPayload> => invoke('node.updateContent', 'command', input),
  removeNode: (input: RemoveNodeInput): Promise<BootstrapPayload> => invoke('node.remove', 'command', input),
  linkTaskToAgent: (input: LinkTaskInput): Promise<BootstrapPayload> => invoke('task.linkAgent', 'command', input),
  attachContext: (input: AttachContextInput): Promise<BootstrapPayload> => invoke('context.attach', 'command', input),
  launchSession: (input: LaunchSessionInput): Promise<BootstrapPayload> => invoke('session.launch', 'command', input),
  launchTerminal: (input: LaunchTerminalInput): Promise<BootstrapPayload> => invoke('terminal.launch', 'command', input),
  resumeSession: (input: SessionControlInput): Promise<BootstrapPayload> => invoke('session.resume', 'command', input),
  stopSession: (input: SessionControlInput): Promise<BootstrapPayload> => invoke('session.stop', 'command', input),
  removeSession: (input: RemoveSessionInput): Promise<BootstrapPayload> => invoke('session.remove', 'command', input),
  removeSessions: (input: RemoveSessionsInput): Promise<BootstrapPayload> => invoke('session.removeMany', 'command', input),
  writeSession: (input: SessionWriteInput): Promise<void> => invoke('session.write', 'command', input),
  resizeSession: (input: SessionResizeInput): Promise<void> => invoke('session.resize', 'command', input),
  listExtensions: (): Promise<ExtensionSummary[]> => invoke('extension.list', 'query', undefined),
  setExtensionState: (input: SetExtensionStateInput): Promise<BootstrapPayload> => invoke('extension.setState', 'command', input),
  setPreferences: (input: SetPreferencesInput): Promise<BootstrapPayload> => invoke('ui.setPreferences', 'command', input),
  applyLayoutPreset: (input: ApplyLayoutPresetInput): Promise<BootstrapPayload> => invoke('workspace.applyLayoutPreset', 'command', input),
  applySmartLayout: (workspaceId: string): Promise<BootstrapPayload> => invoke('workspace.applySmartLayout', 'command', { workspaceId }),
  createExtensionNode: (input: { workspaceId: string; extensionId: string; nodeType: string }): Promise<BootstrapPayload> =>
    invoke('extension.createNode', 'command', input),
  runExtensionCommand: (input: {
    workspaceId: string
    extensionId: string
    commandId: string
    payload: Record<string, unknown>
  }): Promise<BootstrapPayload> => invoke('extension.runCommand', 'command', input),
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke('app:openExternal', url),
  onRuntimeEvent: (handler: (event: RuntimeEventMessage) => void): (() => void) => {
    const listener = (_event: unknown, payload: RuntimeEventMessage) => handler(payload)
    ipcRenderer.on('runtime:event', listener)
    return () => ipcRenderer.removeListener('runtime:event', listener)
  },
}

contextBridge.exposeInMainWorld('agentAtlas', api)

declare global {
  interface Window {
    agentAtlas: typeof api
  }
}
