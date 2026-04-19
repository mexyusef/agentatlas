import type {
  ControlSurfaceRequest,
  ControlSurfaceResult,
} from '../../../shared/contracts/controlSurface'

type Handler<TPayload = unknown, TResult = unknown> = {
  kind: 'command' | 'query'
  handle: (payload: TPayload) => Promise<TResult> | TResult
}

export class ControlSurface {
  private readonly handlers = new Map<string, Handler>()

  register<TPayload, TResult>(id: string, handler: Handler<TPayload, TResult>): void {
    if (this.handlers.has(id)) {
      throw new Error(`Duplicate control surface handler: ${id}`)
    }

    this.handlers.set(id, handler as Handler)
  }

  async invoke<TResult>(request: ControlSurfaceRequest): Promise<ControlSurfaceResult<TResult>> {
    const handler = this.handlers.get(request.id)
    if (!handler || handler.kind !== request.kind) {
      return {
        ok: false,
        error: {
          code: 'common.unknown_command',
          message: `Unknown control surface ${request.kind}: ${request.id}`,
        },
      }
    }

    try {
      const value = await handler.handle(request.payload)
      return { ok: true, value: value as TResult }
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'common.unexpected',
          message: error instanceof Error ? error.message : 'Unexpected error',
        },
      }
    }
  }
}
