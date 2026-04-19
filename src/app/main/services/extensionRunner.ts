import { fork } from 'node:child_process'
import { join } from 'node:path'
import type { ExtensionPermission } from '../../../shared/types/app'

export interface ExtensionCommandRequest {
  extensionId: string
  sourcePath: string
  commandId: string
  payload: Record<string, unknown>
  permissions: ExtensionPermission[]
}

export interface ExtensionRunner {
  readonly mode: 'vm-process' | 'os-sandbox'
  run(request: ExtensionCommandRequest): Promise<Record<string, unknown>>
}

export class VmExtensionRunner implements ExtensionRunner {
  readonly mode = 'vm-process' as const

  run(request: ExtensionCommandRequest): Promise<Record<string, unknown>> {
    return new Promise((resolvePromise, reject) => {
      const child = fork(join(__dirname, '../extensionSandbox.js'), {
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      })

      const timer = setTimeout(() => {
        child.kill()
        reject(new Error(`Extension command timed out: ${request.extensionId}:${request.commandId}`))
      }, 5000)

      child.once('message', raw => {
        const result = raw as { ok?: boolean; value?: unknown; message?: string }
        clearTimeout(timer)
        child.kill()
        if (result?.ok) {
          resolvePromise((result.value ?? {}) as Record<string, unknown>)
          return
        }
        reject(new Error(result?.message ?? `Extension command failed: ${request.extensionId}:${request.commandId}`))
      })

      child.once('error', error => {
        clearTimeout(timer)
        child.kill()
        reject(error)
      })

      child.send({
        type: 'execute',
        sourcePath: request.sourcePath,
        commandId: request.commandId,
        payload: request.payload,
        permissions: request.permissions,
      })
    })
  }
}
