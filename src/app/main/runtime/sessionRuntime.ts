import { fork, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import type { SessionRecord } from '../../../shared/types/app'
import { AtlasStore } from '../../../platform/persistence/sqlite/store'
import type { IPty } from 'node-pty'

type RuntimeEvents = {
  changed: []
  sessionChanged: [string]
}

type HostEvent =
  | { type: 'started'; sessionId: string; pid: number | null; mode: 'pty' | 'child' }
  | { type: 'data'; sessionId: string; chunk: string }
  | { type: 'exit'; sessionId: string; code: number | null; stopped: boolean }
  | { type: 'error'; sessionId: string; message: string }

type PtyModule = typeof import('node-pty')

export class SessionRuntime {
  readonly events = new EventEmitter<RuntimeEvents>()
  private readonly hostSessions = new Set<string>()
  private readonly localShells = new Map<string, IPty>()
  private host: ChildProcess
  private hostAvailable = true

  constructor(private readonly store: AtlasStore) {
    this.host = this.spawnHost()
  }

  private spawnHost(): ChildProcess {
    const child = fork(join(__dirname, '../host.js'), {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
    })
    this.hostAvailable = true

    child.on('message', raw => {
      const event = raw as HostEvent | undefined
      if (!event) return
      if (event.type === 'started') {
        this.hostSessions.add(event.sessionId)
        this.store.setSessionRunning(event.sessionId, event.pid)
        this.events.emit('sessionChanged', event.sessionId)
        return
      }
      if (event.type === 'data') {
        this.store.appendSessionOutput(event.sessionId, event.chunk)
        this.events.emit('sessionChanged', event.sessionId)
        return
      }
      if (event.type === 'exit') {
        this.hostSessions.delete(event.sessionId)
        this.store.completeSession(event.sessionId, event.stopped ? 'stopped' : event.code === 0 ? 'completed' : 'failed')
        this.events.emit('sessionChanged', event.sessionId)
        return
      }
      if (event.type === 'error') {
        this.hostSessions.delete(event.sessionId)
        this.store.appendSessionOutput(event.sessionId, `Process failed to start: ${event.message}\n`)
        this.store.completeSession(event.sessionId, 'failed')
        this.events.emit('sessionChanged', event.sessionId)
      }
    })

    child.on('exit', () => {
      this.hostAvailable = false
      for (const sessionId of this.hostSessions) {
        this.store.completeSession(sessionId, 'interrupted')
      }
      this.hostSessions.clear()
      this.events.emit('changed')
    })

    child.on('disconnect', () => {
      this.hostAvailable = false
    })

    return child
  }

  private ensureHost(): void {
    if (this.hostAvailable && this.host.connected && !this.host.killed) return
    this.host = this.spawnHost()
  }

  private sendToHost(message: Record<string, unknown>, options?: { respawn?: boolean }): boolean {
    if (options?.respawn) this.ensureHost()
    if (!this.hostAvailable || !this.host.connected || this.host.killed) return false
    try {
      this.host.send(message)
      return true
    } catch {
      this.hostAvailable = false
      return false
    }
  }

  private loadPty(): PtyModule | null {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('node-pty') as PtyModule
    } catch {
      return null
    }
  }

  private launchLocalShell(session: SessionRecord, cwd: string): boolean {
    const pty = this.loadPty()
    if (!pty) {
      this.store.appendSessionOutput(session.id, 'Interactive terminal backend is unavailable.\n')
      this.store.completeSession(session.id, 'failed')
      this.events.emit('sessionChanged', session.id)
      return false
    }

    try {
      const proc = pty.spawn(session.command, session.args, {
        cwd,
        cols: 120,
        rows: 36,
        env: process.env as Record<string, string>,
        name: 'xterm-color',
      })
      this.localShells.set(session.id, proc)
      this.store.setSessionRunning(session.id, proc.pid)
      this.events.emit('sessionChanged', session.id)
      proc.onData(chunk => {
        this.store.appendSessionOutput(session.id, chunk)
        this.events.emit('sessionChanged', session.id)
      })
      proc.onExit(({ exitCode }) => {
        this.localShells.delete(session.id)
        this.store.completeSession(session.id, exitCode === 0 ? 'completed' : 'stopped')
        this.events.emit('sessionChanged', session.id)
      })
      return true
    } catch (error) {
      this.store.appendSessionOutput(
        session.id,
        `Interactive terminal failed to start: ${error instanceof Error ? error.message : 'unknown error'}\n`,
      )
      this.store.completeSession(session.id, 'failed')
      this.events.emit('sessionChanged', session.id)
      return false
    }
  }

  launch(session: SessionRecord, cwd: string): void {
    this.store.appendSessionOutput(
      session.id,
      `$ ${session.command} ${session.args.map(arg => JSON.stringify(arg)).join(' ')}\n\n`,
    )
    if (session.providerId === 'shell') {
      this.launchLocalShell(session, cwd)
      return
    }
    this.sendToHost({
      type: 'launch',
      sessionId: session.id,
      command: session.command,
      args: session.args,
      cwd,
      providerId: session.providerId,
    }, { respawn: true })
  }

  write(sessionId: string, input: string): void {
    const localShell = this.localShells.get(sessionId)
    if (localShell) {
      localShell.write(input)
      return
    }
    if (!this.hostSessions.has(sessionId)) return
    this.sendToHost({ type: 'write', sessionId, input })
    this.events.emit('changed')
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const localShell = this.localShells.get(sessionId)
    if (localShell) {
      try {
        localShell.resize(Math.max(20, Math.floor(cols)), Math.max(6, Math.floor(rows)))
      } catch {
        // ignore runtime resize errors
      }
      return
    }
    if (!this.hostSessions.has(sessionId)) return
    this.sendToHost({ type: 'resize', sessionId, cols, rows })
  }

  stop(sessionId: string): void {
    const localShell = this.localShells.get(sessionId)
    if (localShell) {
      localShell.kill()
      return
    }
    if (!this.hostSessions.has(sessionId)) {
      this.store.completeSession(sessionId, 'stopped')
      return
    }
    this.sendToHost({ type: 'stop', sessionId })
  }

  hasRunningProcess(sessionId: string): boolean {
    return this.localShells.has(sessionId) || this.hostSessions.has(sessionId)
  }
}
