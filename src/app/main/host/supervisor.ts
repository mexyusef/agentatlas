import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import type { IPty } from 'node-pty'

type PtyModule = typeof import('node-pty')

type HostLaunchMessage = {
  type: 'launch'
  sessionId: string
  command: string
  args: string[]
  cwd: string
  providerId: string
}

type HostWriteMessage = {
  type: 'write'
  sessionId: string
  input: string
}

type HostStopMessage = {
  type: 'stop'
  sessionId: string
}

type HostResizeMessage = {
  type: 'resize'
  sessionId: string
  cols: number
  rows: number
}

type HostMessage = HostLaunchMessage | HostWriteMessage | HostStopMessage | HostResizeMessage

type ChildHandle = { kind: 'child'; process: ChildProcessWithoutNullStreams }
type PtyHandle = { kind: 'pty'; process: IPty }
type Handle = ChildHandle | PtyHandle

const handles = new Map<string, Handle>()
const intentionalStops = new Set<string>()

function send(payload: Record<string, unknown>): void {
  if (process.send) {
    process.send(payload)
  }
}

function quoteForCmd(value: string): string {
  if (!value) return '""'
  return `"${value.replace(/"/g, '\\"')}"`
}

function loadPty(): PtyModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('node-pty') as PtyModule
  } catch {
    return null
  }
}

function launchWithPty(message: HostLaunchMessage): boolean {
  const pty = loadPty()
  if (!pty) return false

  const directInteractiveShell = message.providerId === 'shell'
  const shell = directInteractiveShell ? message.command : process.platform === 'win32' ? 'cmd.exe' : '/bin/sh'
  const shellArgs = directInteractiveShell
    ? message.args
    : process.platform === 'win32'
      ? ['/d', '/s', '/c', [message.command, ...message.args.map(quoteForCmd)].join(' ')]
      : ['-lc', [quoteForCmd(message.command), ...message.args.map(quoteForCmd)].join(' ')]

  try {
    const proc = pty.spawn(shell, shellArgs, {
      cwd: message.cwd,
      cols: 120,
      rows: 36,
      env: process.env as Record<string, string>,
      name: 'xterm-color',
    })
    handles.set(message.sessionId, { kind: 'pty', process: proc })
    send({ type: 'started', sessionId: message.sessionId, pid: proc.pid, mode: 'pty' })
    proc.onData(chunk => {
      send({ type: 'data', sessionId: message.sessionId, chunk })
    })
    proc.onExit(({ exitCode }) => {
      handles.delete(message.sessionId)
      const stopped = intentionalStops.has(message.sessionId)
      intentionalStops.delete(message.sessionId)
      send({ type: 'exit', sessionId: message.sessionId, code: exitCode, stopped })
    })
    return true
  } catch (error) {
    send({
      type: 'data',
      sessionId: message.sessionId,
      chunk: `PTY launch failed, falling back to stdio: ${error instanceof Error ? error.message : 'unknown error'}\n`,
    })
    return false
  }
}

function launchWithChild(message: HostLaunchMessage): void {
  const child = spawn(message.command, message.args, {
    cwd: message.cwd,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    shell: process.platform === 'win32' && message.providerId !== 'demo' && message.providerId !== 'shell',
  })

  handles.set(message.sessionId, { kind: 'child', process: child })
  send({ type: 'started', sessionId: message.sessionId, pid: child.pid ?? null, mode: 'child' })
  child.stdout.on('data', chunk => send({ type: 'data', sessionId: message.sessionId, chunk: String(chunk) }))
  child.stderr.on('data', chunk => send({ type: 'data', sessionId: message.sessionId, chunk: String(chunk) }))
  child.on('exit', code => {
    handles.delete(message.sessionId)
    const stopped = intentionalStops.has(message.sessionId)
    intentionalStops.delete(message.sessionId)
    send({ type: 'exit', sessionId: message.sessionId, code, stopped })
  })
  child.on('error', error => {
    handles.delete(message.sessionId)
    intentionalStops.delete(message.sessionId)
    send({ type: 'error', sessionId: message.sessionId, message: error.message })
  })
}

function handleLaunch(message: HostLaunchMessage): void {
  if (launchWithPty(message)) return
  launchWithChild(message)
}

function handleWrite(message: HostWriteMessage): void {
  const handle = handles.get(message.sessionId)
  if (!handle) return
  if (handle.kind === 'pty') {
    handle.process.write(message.input)
  } else {
    handle.process.stdin.write(message.input)
  }
}

function handleStop(message: HostStopMessage): void {
  const handle = handles.get(message.sessionId)
  if (!handle) return
  intentionalStops.add(message.sessionId)
  if (handle.kind === 'pty') {
    handle.process.kill()
  } else {
    handle.process.kill()
  }
}

function handleResize(message: HostResizeMessage): void {
  const handle = handles.get(message.sessionId)
  if (!handle || handle.kind !== 'pty') return
  try {
    handle.process.resize(Math.max(20, Math.floor(message.cols)), Math.max(6, Math.floor(message.rows)))
  } catch {
    // ignore runtime resize errors
  }
}

process.on('message', raw => {
  const message = raw as HostMessage | undefined
  if (!message) return
  if (message.type === 'launch') handleLaunch(message)
  if (message.type === 'write') handleWrite(message)
  if (message.type === 'stop') handleStop(message)
  if (message.type === 'resize') handleResize(message)
})

process.on('disconnect', () => {
  for (const [sessionId, handle] of handles.entries()) {
    intentionalStops.add(sessionId)
    if (handle.kind === 'pty') handle.process.kill()
    else handle.process.kill()
  }
  handles.clear()
  process.exit(0)
})
