import { dialog } from 'electron'
import type {
  AttachContextInput,
  ApplyLayoutPresetInput,
  DeleteArchiveInput,
  DeleteWorkspaceTemplateInput,
  GitDiffInput,
  LaunchTerminalInput,
  ApplyWorkspaceTemplateInput,
  BootstrapPayload,
  CreateArchiveInput,
  CreateNodeInput,
  CreateWorkspaceInput,
  CreateSpaceInput,
  LaunchSessionInput,
  LinkTaskInput,
  OpenDocumentInput,
  RemoveNodeInput,
  RemoveSessionInput,
  RemoveSessionsInput,
  RestoreArchiveInput,
  SaveDocumentInput,
  SaveWorkspaceTemplateInput,
  SetExtensionStateInput,
  SetPreferencesInput,
  SessionControlInput,
  SessionResizeInput,
  SessionWriteInput,
  SetActiveSpaceInput,
  SwitchWorkspaceInput,
  UpdateNodeContentInput,
  UpdateNodeFrameInput,
} from '../../../shared/types/app'
import { AtlasStore } from '../../../platform/persistence/sqlite/store'
import { ControlSurface } from './controlSurface'
import { SessionRuntime } from '../runtime/sessionRuntime'
import { buildLaunchSpec, listProviders } from '../services/providerService'
import { ExtensionRegistry } from '../services/extensionRegistry'
import { UsageService } from '../services/usageService'
import { GitWorkspaceService } from '../services/gitWorkspaceService'
import { HealthService } from '../services/healthService'
import { RemoteHostService } from '../services/remoteHostService'

export async function registerHandlers(
  controlSurface: ControlSurface,
  store: AtlasStore,
  runtime: SessionRuntime,
  extensions: ExtensionRegistry,
  usageService: UsageService,
  gitWorkspaceService: GitWorkspaceService,
  healthService: HealthService,
  remoteHostService: RemoteHostService,
): Promise<() => Promise<BootstrapPayload>> {
  let providers = await listProviders()
  const allSessions = () => store.listWorkspaces().flatMap(workspace => store.getSessions(workspace.id))
  const snapshot = async (): Promise<BootstrapPayload> => {
    const base = store.getBootstrap(providers)
    const usage = usageService.buildSnapshot(base.sessions, providers)
    const git = await gitWorkspaceService.getStatus(base.workspace.rootPath)
    const health = healthService.build(base.spaces, base.sessions, base.workspace.nodes)
    const remoteHosts = remoteHostService.listHosts()
    return {
      ...base,
      sessionInventory: store.getSessionInventory(),
      usage,
      git,
      health,
      remoteHosts,
    }
  }

  controlSurface.register<undefined, BootstrapPayload>('workspace.bootstrap', {
    kind: 'query',
    handle: async () => snapshot(),
  })

  controlSurface.register<{ workspaceId?: string } | undefined, ReturnType<AtlasStore['getSessionInventory']>>('session.inventory', {
    kind: 'query',
    handle: async payload => store.getSessionInventory(payload?.workspaceId),
  })

  controlSurface.register<{ workspaceId?: string } | undefined, Awaited<ReturnType<GitWorkspaceService['getStatus']>>>('git.status', {
    kind: 'query',
    handle: async payload => gitWorkspaceService.getStatus(payload?.workspaceId ? store.getWorkspaceRoot(payload.workspaceId) : store.getWorkspace().rootPath),
  })

  controlSurface.register<GitDiffInput, Awaited<ReturnType<GitWorkspaceService['getDiff']>>>('git.diff', {
    kind: 'query',
    handle: async payload =>
      gitWorkspaceService.getDiff(payload.workspaceId ? store.getWorkspaceRoot(payload.workspaceId) : store.getWorkspace().rootPath, payload.path),
  })

  controlSurface.register<undefined, ReturnType<UsageService['buildSnapshot']>>('usage.current', {
    kind: 'query',
    handle: async () => usageService.buildSnapshot(allSessions(), providers),
  })

  controlSurface.register<{ workspaceId?: string } | undefined, ReturnType<HealthService['build']>>('workspace.health', {
    kind: 'query',
    handle: async payload => {
      const workspace = store.getWorkspace(payload?.workspaceId)
      return healthService.build(store.getSpaces(workspace.id), store.getSessions(workspace.id), workspace.nodes)
    },
  })

  controlSurface.register<undefined, ReturnType<RemoteHostService['listHosts']>>('remoteHosts.list', {
    kind: 'query',
    handle: async () => remoteHostService.listHosts(),
  })

  controlSurface.register<CreateWorkspaceInput, BootstrapPayload>('workspace.create', {
    kind: 'command',
    handle: async payload => {
      store.createWorkspace(payload)
      return snapshot()
    },
  })

  controlSurface.register<SwitchWorkspaceInput, BootstrapPayload>('workspace.switch', {
    kind: 'command',
    handle: async payload => {
      store.switchWorkspace(payload.workspaceId)
      return snapshot()
    },
  })

  controlSurface.register<CreateArchiveInput, BootstrapPayload>('workspace.archive', {
    kind: 'command',
    handle: async payload => {
      store.createArchive(payload)
      return snapshot()
    },
  })

  controlSurface.register<RestoreArchiveInput, BootstrapPayload>('workspace.restoreArchive', {
    kind: 'command',
    handle: async payload => {
      store.restoreArchive(payload)
      return snapshot()
    },
  })

  controlSurface.register<DeleteArchiveInput, BootstrapPayload>('workspace.deleteArchive', {
    kind: 'command',
    handle: async payload => {
      store.deleteArchive(payload)
      return snapshot()
    },
  })

  controlSurface.register<SaveWorkspaceTemplateInput, BootstrapPayload>('workspace.saveTemplate', {
    kind: 'command',
    handle: async payload => {
      store.saveWorkspaceTemplate(payload)
      return snapshot()
    },
  })

  controlSurface.register<ApplyWorkspaceTemplateInput, BootstrapPayload>('workspace.applyTemplate', {
    kind: 'command',
    handle: async payload => {
      store.applyWorkspaceTemplate(payload)
      return snapshot()
    },
  })

  controlSurface.register<DeleteWorkspaceTemplateInput, BootstrapPayload>('workspace.deleteTemplate', {
    kind: 'command',
    handle: async payload => {
      store.deleteWorkspaceTemplate(payload)
      return snapshot()
    },
  })

  controlSurface.register<CreateSpaceInput, BootstrapPayload>('space.create', {
    kind: 'command',
    handle: async payload => {
      store.createSpace(payload)
      return snapshot()
    },
  })

  controlSurface.register<SetActiveSpaceInput, BootstrapPayload>('space.activate', {
    kind: 'command',
    handle: async payload => {
      store.setActiveSpace(payload.workspaceId, payload.spaceId)
      return snapshot()
    },
  })

  controlSurface.register<CreateNodeInput, BootstrapPayload>('node.create', {
    kind: 'command',
    handle: async payload => {
      store.createNode(payload)
      return snapshot()
    },
  })

  controlSurface.register<OpenDocumentInput, BootstrapPayload>('document.open', {
    kind: 'command',
    handle: async payload => {
      let targetPath = payload.absolutePath?.trim() || ''
      if (!targetPath) {
        const selected = await dialog.showOpenDialog({
          properties: ['openFile'],
          defaultPath: store.getWorkspaceRoot(payload.workspaceId),
          filters: [{ name: 'Text Files', extensions: ['md', 'txt', 'ts', 'tsx', 'js', 'jsx', 'json', 'css', 'html'] }],
        })
        if (selected.canceled || selected.filePaths.length === 0) return snapshot()
        ;[targetPath] = selected.filePaths
      }

      const spaceId = payload.spaceId === undefined ? store.getWorkspace(payload.workspaceId).activeSpaceId : payload.spaceId
      store.openDocument(payload.workspaceId, spaceId, targetPath)
      return snapshot()
    },
  })

  controlSurface.register<SaveDocumentInput, BootstrapPayload>('document.save', {
    kind: 'command',
    handle: async payload => {
      store.saveDocument(payload.workspaceId, payload.nodeId, payload.content)
      return snapshot()
    },
  })

  controlSurface.register<UpdateNodeFrameInput, BootstrapPayload>('node.updateFrame', {
    kind: 'command',
    handle: async payload => {
      store.updateNodeFrame(payload.workspaceId, payload.nodeId, payload.x, payload.y, payload.width, payload.height)
      return snapshot()
    },
  })

  controlSurface.register<UpdateNodeContentInput, BootstrapPayload>('node.updateContent', {
    kind: 'command',
    handle: async payload => {
      store.updateNodeContent(payload.workspaceId, payload.nodeId, payload.title, payload.data)
      return snapshot()
    },
  })

  controlSurface.register<RemoveNodeInput, BootstrapPayload>('node.remove', {
    kind: 'command',
    handle: async payload => {
      store.removeNode(payload.workspaceId, payload.nodeId)
      return snapshot()
    },
  })

  controlSurface.register<LinkTaskInput, BootstrapPayload>('task.linkAgent', {
    kind: 'command',
    handle: async payload => {
      store.linkTaskToAgent(payload.workspaceId, payload.taskNodeId, payload.agentNodeId)
      return snapshot()
    },
  })

  controlSurface.register<AttachContextInput, BootstrapPayload>('context.attach', {
    kind: 'command',
    handle: async payload => {
      store.attachContextToAgent(payload.workspaceId, payload.sourceNodeId, payload.targetAgentNodeId)
      return snapshot()
    },
  })

  controlSurface.register<LaunchSessionInput, BootstrapPayload>('session.launch', {
    kind: 'command',
    handle: async payload => {
      const requestedPrompt = payload.prompt.trim() || 'Describe the next coding task.'
      const contextNodeIds = payload.contextNodeIds ?? []
      const contextBlock = store.getNodeContextBlock(payload.workspaceId, contextNodeIds)
      const prompt = contextBlock ? `${requestedPrompt}\n\nContext Set:\n${contextBlock}` : requestedPrompt
      const launch = buildLaunchSpec(payload.providerId, prompt)
      const session = store.createSessionSeed(
        payload.workspaceId,
        payload.providerId,
        prompt,
        launch.command,
        launch.args,
        payload.spaceId === undefined ? store.getWorkspace(payload.workspaceId).activeSpaceId : payload.spaceId ?? null,
        contextNodeIds,
        requestedPrompt,
      )
      runtime.launch(session, store.getWorkspaceRoot(payload.workspaceId))
      return snapshot()
    },
  })

  controlSurface.register<LaunchTerminalInput, BootstrapPayload>('terminal.launch', {
    kind: 'command',
    handle: async payload => {
      const session = store.createStandaloneTerminalSessionSeed(
        payload.workspaceId,
        payload.spaceId === undefined ? store.getWorkspace(payload.workspaceId).activeSpaceId : payload.spaceId ?? null,
        payload.cwd,
      )
      runtime.launch(session, payload.cwd?.trim() || store.getWorkspaceRoot(payload.workspaceId))
      return snapshot()
    },
  })

  controlSurface.register<SessionControlInput, BootstrapPayload>('session.resume', {
    kind: 'command',
    handle: async payload => {
      const session = store.createResumeSessionSeed(payload.workspaceId, payload.sessionId)
      runtime.launch(session, store.getWorkspaceRoot(payload.workspaceId))
      return snapshot()
    },
  })

  controlSurface.register<SessionControlInput, BootstrapPayload>('session.stop', {
    kind: 'command',
    handle: async payload => {
      runtime.stop(payload.sessionId)
      return snapshot()
    },
  })

  controlSurface.register<RemoveSessionInput, BootstrapPayload>('session.remove', {
    kind: 'command',
    handle: async payload => {
      store.removeSession(payload.workspaceId, payload.sessionId)
      return snapshot()
    },
  })

  controlSurface.register<RemoveSessionsInput, BootstrapPayload>('session.removeMany', {
    kind: 'command',
    handle: async payload => {
      store.removeSessions(payload.workspaceId, payload.sessionIds)
      return snapshot()
    },
  })

  controlSurface.register<SessionWriteInput, undefined>('session.write', {
    kind: 'command',
    handle: async payload => {
      runtime.write(payload.sessionId, payload.input)
      return undefined
    },
  })

  controlSurface.register<SessionResizeInput, undefined>('session.resize', {
    kind: 'command',
    handle: async payload => {
      runtime.resize(payload.sessionId, payload.cols, payload.rows)
      return undefined
    },
  })

  controlSurface.register<undefined, BootstrapPayload>('provider.refresh', {
    kind: 'query',
    handle: async () => {
      providers = await listProviders()
      return snapshot()
    },
  })

  controlSurface.register<undefined, ReturnType<ExtensionRegistry['list']>>('extension.list', {
    kind: 'query',
    handle: async () => extensions.list(),
  })

  controlSurface.register<SetExtensionStateInput, BootstrapPayload>('extension.setState', {
    kind: 'command',
    handle: async payload => {
      extensions.setState(payload.extensionId, { enabled: payload.enabled, approved: payload.approved })
      return snapshot()
    },
  })

  controlSurface.register<{ workspaceId: string; extensionId: string; nodeType: string }, BootstrapPayload>('extension.createNode', {
    kind: 'command',
    handle: async payload => {
      const manifest = extensions.getManifest(payload.extensionId)
      const contribution = manifest?.contributes?.nodes?.find(node => node.type === payload.nodeType)
      if (!manifest || !contribution) {
        throw new Error(`Extension node contribution not found: ${payload.extensionId}:${payload.nodeType}`)
      }

      store.createNode({
        workspaceId: payload.workspaceId,
        kind: 'extension',
        title: contribution.title,
        data: {
          extensionId: manifest.id,
          tier: manifest.tier,
          nodeType: contribution.type,
          description: contribution.description ?? '',
          body: JSON.stringify(contribution.defaultData ?? {}, null, 2),
          width: contribution.defaultSize?.width ?? 320,
          height: contribution.defaultSize?.height ?? 220,
        },
      })
      return snapshot()
    },
  })

  controlSurface.register<
    { workspaceId: string; extensionId: string; commandId: string; payload: Record<string, unknown> },
    BootstrapPayload
  >('extension.runCommand', {
    kind: 'command',
    handle: async payload => {
      const result = await extensions.runPowerCommand(payload.extensionId, payload.commandId, payload.payload)
      if (result.kind === 'note') {
        store.createNode({
          workspaceId: payload.workspaceId,
          kind: 'note',
          title: typeof result.title === 'string' ? result.title : 'Extension Note',
          data: { body: typeof result.body === 'string' ? result.body : '' },
        })
      }
      return snapshot()
    },
  })

  controlSurface.register<SetPreferencesInput, BootstrapPayload>('ui.setPreferences', {
    kind: 'command',
    handle: async payload => {
      store.setPreferences(payload)
      return snapshot()
    },
  })

  controlSurface.register<ApplyLayoutPresetInput, BootstrapPayload>('workspace.applyLayoutPreset', {
    kind: 'command',
    handle: async payload => {
      store.applyLayoutPreset(payload)
      return snapshot()
    },
  })

  controlSurface.register<{ workspaceId: string }, BootstrapPayload>('workspace.applySmartLayout', {
    kind: 'command',
    handle: async payload => {
      store.applySmartLayout(payload.workspaceId)
      return snapshot()
    },
  })

  return async () => snapshot()
}
