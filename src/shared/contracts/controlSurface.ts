export type ControlSurfaceKind = 'command' | 'query'

export interface ControlSurfaceRequest<TPayload = unknown> {
  id: string
  kind: ControlSurfaceKind
  payload: TPayload
}

export interface ControlSurfaceSuccess<TResult> {
  ok: true
  value: TResult
}

export interface ControlSurfaceFailure {
  ok: false
  error: {
    code: string
    message: string
  }
}

export type ControlSurfaceResult<TResult> = ControlSurfaceSuccess<TResult> | ControlSurfaceFailure

