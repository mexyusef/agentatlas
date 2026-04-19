import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import { join } from 'node:path'
import { ControlSurface } from './controlSurface/controlSurface'
import { AtlasStore } from '../../platform/persistence/sqlite/store'
import { SessionRuntime } from './runtime/sessionRuntime'
import { registerHandlers } from './controlSurface/registerHandlers'
import { ExtensionRegistry } from './services/extensionRegistry'
import { RemoteControlServer } from './services/remoteControlServer'
import { UsageService } from './services/usageService'
import { GitWorkspaceService } from './services/gitWorkspaceService'
import { HealthService } from './services/healthService'
import { RemoteHostService } from './services/remoteHostService'
import { DiagnosticsService } from './services/diagnosticsService'
import type { ControlSurfaceRequest } from '../../shared/contracts/controlSurface'
import type { RuntimeEventMessage } from '../../shared/types/app'

let mainWindow: BrowserWindow | null = null
const configuredWebsitePartitions = new Set<string>()
let diagnostics: DiagnosticsService | null = null

function isSafeHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

function configureWebviewPreferences(rawPreferences: string): string {
  const flags = new Set(
    rawPreferences
      .split(',')
      .map(value => value.trim())
      .filter(Boolean),
  )
  flags.delete('nodeIntegration')
  flags.delete('nodeIntegrationInSubFrames')
  flags.delete('enableRemoteModule')
  flags.add('contextIsolation=yes')
  flags.add('sandbox=yes')
  flags.add('javascript=yes')
  return [...flags].join(', ')
}

async function createMainWindow(): Promise<void> {
  diagnostics ??= new DiagnosticsService()
  diagnostics.installProcessHooks()
  diagnostics.write('main', 'Creating main window')

  const store = new AtlasStore()
  const controlSurface = new ControlSurface()
  const runtime = new SessionRuntime(store)
  const extensions = new ExtensionRegistry(process.cwd(), store)
  const usageService = new UsageService()
  const gitWorkspaceService = new GitWorkspaceService()
  const healthService = new HealthService()
  const remoteHostService = new RemoteHostService()
  const getSnapshot = await registerHandlers(controlSurface, store, runtime, extensions, usageService, gitWorkspaceService, healthService, remoteHostService)
  const remoteControl = new RemoteControlServer(controlSurface)
  const transportStatus = await remoteControl.start()
  store.setTransportStatus(transportStatus)
  diagnostics.write('transport', 'Remote control started', transportStatus)

  mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0f1218',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: false,
      nodeIntegration: false,
      webviewTag: true,
    },
  })
  diagnostics.attachWindow(mainWindow)

  mainWindow.webContents.setWindowOpenHandler(details => {
    if (isSafeHttpUrl(details.url)) {
      void shell.openExternal(details.url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-attach-webview', (_event, webPreferences, params) => {
    const partition = typeof params.partition === 'string' && params.partition.trim() ? params.partition.trim() : 'persist:agentatlas-website-default'
    params.partition = partition
    params.allowpopups = 'false'
    params.preload = ''
    webPreferences.nodeIntegration = false
    webPreferences.nodeIntegrationInSubFrames = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true
    webPreferences.enableBlinkFeatures = ''
    webPreferences.disableBlinkFeatures = ''
    webPreferences.webviewTag = false
    webPreferences.allowRunningInsecureContent = false
    webPreferences.experimentalFeatures = false
    if (typeof params.webpreferences === 'string') {
      params.webpreferences = configureWebviewPreferences(params.webpreferences)
    }

    const isolatedSession = session.fromPartition(partition)
    if (!configuredWebsitePartitions.has(partition)) {
      configuredWebsitePartitions.add(partition)
      isolatedSession.setPermissionRequestHandler((_contents, _permission, callback) => {
        callback(false)
      })
    }
  })

  mainWindow.webContents.on('did-attach-webview', (_event, contents) => {
    contents.setWindowOpenHandler(details => {
      if (isSafeHttpUrl(details.url)) {
        void shell.openExternal(details.url)
      }
      return { action: 'deny' }
    })

    contents.on('will-navigate', (event, url) => {
      if (isSafeHttpUrl(url)) return
      event.preventDefault()
      void shell.openExternal(url)
    })

    if (typeof contents.setVisualZoomLevelLimits === 'function') {
      void contents.setVisualZoomLevelLimits(1, 1).catch(() => undefined)
    }
  })

  runtime.events.on('changed', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    try {
      mainWindow.webContents.send('runtime:event', {
        type: 'workspace.updated',
        payload: await getSnapshot(),
      } satisfies RuntimeEventMessage)
    } catch (error) {
      diagnostics?.write('runtime', 'Failed to deliver workspace snapshot', error)
    }
  })

  runtime.events.on('sessionChanged', sessionId => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const workspace = store.listWorkspaces().find(item => store.getSession(item.id, sessionId))
    if (!workspace) return
    const session = store.getSession(workspace.id, sessionId)
    if (!session) return
    try {
      mainWindow.webContents.send('runtime:event', {
        type: 'session.updated',
        payload: {
          workspaceId: workspace.id,
          session,
          sessionInventoryEntry: store.getSessionInventoryEntry(workspace.id, sessionId),
          terminalNode: store.getNode(workspace.id, session.terminalNodeId),
          agentNode: session.agentNodeId ? store.getNode(workspace.id, session.agentNodeId) : null,
        },
      } satisfies RuntimeEventMessage)
    } catch (error) {
      diagnostics?.write('runtime', `Failed to deliver session delta for ${sessionId}`, error)
    }
  })

  ipcMain.handle('control-surface:invoke', async (_event, request: ControlSurfaceRequest) => {
    return controlSurface.invoke(request)
  })
  ipcMain.handle('app:openExternal', async (_event, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url)
    }
    return true
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    await mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
  diagnostics.write('main', 'Main window loaded')
}

app.whenReady().then(async () => {
  await createMainWindow()

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  diagnostics?.write('main', 'Application quitting')
})
