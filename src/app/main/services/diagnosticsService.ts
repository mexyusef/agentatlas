import { app, type BrowserWindow } from 'electron'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

function formatError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? `${error.name}: ${error.message}`
  return String(error)
}

export class DiagnosticsService {
  private readonly logPath: string
  private hooksInstalled = false

  constructor() {
    const logDir = app.getPath('logs')
    mkdirSync(logDir, { recursive: true })
    this.logPath = join(logDir, 'agentatlas.log')
  }

  write(scope: string, message: string, details?: unknown): void {
    const suffix = details === undefined ? '' : `\n${typeof details === 'string' ? details : formatError(details)}`
    appendFileSync(this.logPath, `[${new Date().toISOString()}] [${scope}] ${message}${suffix}\n`, 'utf8')
  }

  installProcessHooks(): void {
    if (this.hooksInstalled) return
    this.hooksInstalled = true
    process.on('uncaughtException', error => {
      this.write('main', 'Uncaught exception', error)
    })
    process.on('unhandledRejection', reason => {
      this.write('main', 'Unhandled rejection', reason)
    })
  }

  attachWindow(window: BrowserWindow): void {
    window.webContents.on('render-process-gone', (_event, details) => {
      this.write('renderer', `Render process gone: ${details.reason}`, JSON.stringify(details))
    })
    window.webContents.on('unresponsive', () => {
      this.write('renderer', 'Window became unresponsive')
    })
    window.webContents.on('responsive', () => {
      this.write('renderer', 'Window recovered responsiveness')
    })
  }
}
