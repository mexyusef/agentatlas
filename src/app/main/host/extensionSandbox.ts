import { readFileSync } from 'node:fs'
import vm from 'node:vm'

type SandboxRequest = {
  type: 'execute'
  sourcePath: string
  commandId: string
  payload: Record<string, unknown>
  permissions: string[]
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object') return value
  Object.freeze(value)
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key])
  }
  return value
}

function respond(payload: Record<string, unknown>): void {
  if (process.send) process.send(payload)
}

process.on('message', async raw => {
  const message = raw as SandboxRequest | undefined
  if (!message || message.type !== 'execute') return

  try {
    const source = readFileSync(message.sourcePath, 'utf8')
    const payload = deepFreeze(JSON.parse(JSON.stringify(message.payload ?? {})))
    const permissions = deepFreeze([...(message.permissions ?? [])])

    const module = { exports: {} as Record<string, unknown> }
    const sandbox = {
      module,
      exports: module.exports,
      console: Object.freeze({
        log: () => undefined,
        error: () => undefined,
      }),
      agentAtlas: Object.freeze({
        permissions,
        can(permission: string) {
          return permissions.includes(permission)
        },
        input: payload,
      }),
      setTimeout: undefined,
      setInterval: undefined,
      clearTimeout: undefined,
      clearInterval: undefined,
    }

    const context = vm.createContext(sandbox)
    const script = new vm.Script(source, { filename: message.sourcePath })
    script.runInContext(context, { timeout: 1000 })

    const command = (module.exports as { commands?: Record<string, (payload: Record<string, unknown>) => unknown> }).commands?.[message.commandId]
    if (typeof command !== 'function') {
      throw new Error(`Extension command not found: ${message.commandId}`)
    }

    const result = await Promise.resolve(command(payload))
    respond({ ok: true, value: JSON.parse(JSON.stringify(result ?? {})) })
  } catch (error) {
    respond({ ok: false, message: error instanceof Error ? error.message : String(error) })
  }
})
