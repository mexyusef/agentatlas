/// <reference types="vite/client" />

export {}

declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string
        partition?: string
        allowpopups?: boolean
        webpreferences?: string
      } & Record<string, unknown>
    }
  }

  interface Window {
    agentAtlas: {
      bootstrap: () => Promise<import('../../shared/types/app').BootstrapPayload>
      listSessionInventory: (workspaceId?: string) => Promise<import('../../shared/types/app').SessionInventoryEntry[]>
      getUsageSnapshot: () => Promise<import('../../shared/types/app').UsageSnapshot>
      getGitStatus: (workspaceId?: string) => Promise<import('../../shared/types/app').GitWorkspaceStatus | null>
      getGitDiff: (input: import('../../shared/types/app').GitDiffInput) => Promise<import('../../shared/types/app').GitFileDiff | null>
      getWorkspaceHealth: (workspaceId?: string) => Promise<import('../../shared/types/app').WorkspaceHealthSummary>
      listRemoteHosts: () => Promise<import('../../shared/types/app').RemoteHost[]>
      refreshProviders: () => Promise<import('../../shared/types/app').BootstrapPayload>
      createWorkspace: (input: import('../../shared/types/app').CreateWorkspaceInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      switchWorkspace: (input: import('../../shared/types/app').SwitchWorkspaceInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      archiveWorkspace: (input: import('../../shared/types/app').CreateArchiveInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      restoreArchive: (input: import('../../shared/types/app').RestoreArchiveInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      deleteArchive: (input: import('../../shared/types/app').DeleteArchiveInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      saveWorkspaceTemplate: (input: import('../../shared/types/app').SaveWorkspaceTemplateInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      applyWorkspaceTemplate: (input: import('../../shared/types/app').ApplyWorkspaceTemplateInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      deleteWorkspaceTemplate: (input: import('../../shared/types/app').DeleteWorkspaceTemplateInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      createSpace: (input: import('../../shared/types/app').CreateSpaceInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      activateSpace: (input: import('../../shared/types/app').SetActiveSpaceInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      createNode: (input: import('../../shared/types/app').CreateNodeInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      openDocument: (input: import('../../shared/types/app').OpenDocumentInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      saveDocument: (input: import('../../shared/types/app').SaveDocumentInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      updateNodeFrame: (input: import('../../shared/types/app').UpdateNodeFrameInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      updateNodeContent: (input: import('../../shared/types/app').UpdateNodeContentInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      removeNode: (input: import('../../shared/types/app').RemoveNodeInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      linkTaskToAgent: (input: import('../../shared/types/app').LinkTaskInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      attachContext: (input: import('../../shared/types/app').AttachContextInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      launchSession: (input: import('../../shared/types/app').LaunchSessionInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      launchTerminal: (input: import('../../shared/types/app').LaunchTerminalInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      resumeSession: (input: import('../../shared/types/app').SessionControlInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      stopSession: (input: import('../../shared/types/app').SessionControlInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      removeSession: (input: import('../../shared/types/app').RemoveSessionInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      removeSessions: (input: import('../../shared/types/app').RemoveSessionsInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      writeSession: (input: import('../../shared/types/app').SessionWriteInput) => Promise<void>
      resizeSession: (input: import('../../shared/types/app').SessionResizeInput) => Promise<void>
      listExtensions: () => Promise<import('../../shared/types/app').ExtensionSummary[]>
      setExtensionState: (input: import('../../shared/types/app').SetExtensionStateInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      setPreferences: (input: import('../../shared/types/app').SetPreferencesInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      applyLayoutPreset: (input: import('../../shared/types/app').ApplyLayoutPresetInput) => Promise<import('../../shared/types/app').BootstrapPayload>
      applySmartLayout: (workspaceId: string) => Promise<import('../../shared/types/app').BootstrapPayload>
      createExtensionNode: (input: { workspaceId: string; extensionId: string; nodeType: string }) => Promise<import('../../shared/types/app').BootstrapPayload>
      runExtensionCommand: (input: {
        workspaceId: string
        extensionId: string
        commandId: string
        payload: Record<string, unknown>
      }) => Promise<import('../../shared/types/app').BootstrapPayload>
      openExternal: (url: string) => Promise<boolean>
      onRuntimeEvent: (handler: (event: import('../../shared/types/app').RuntimeEventMessage) => void) => (() => void)
    }
  }
}
