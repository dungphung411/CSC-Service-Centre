export type Role = 'service' | 'customer'
export interface WorkspaceUser { email: string; role: Role; tenant: string | null }

export class WorkspaceError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function workspaceApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  // Let same-turn effect cleanup cancel obsolete reads before dispatch.
  if (options.signal && (options.method ?? 'GET') === 'GET') {
    await Promise.resolve()
    options.signal.throwIfAborted()
  }
  const response = await fetch('/api/v1/workspace' + path, {
    ...options, credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-CSC-Request': 'workspace' },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new WorkspaceError(response.status, typeof result?.detail === 'string' ? result.detail : 'Workspace API request failed.')
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

export function workspaceError(error: unknown) {
  return error instanceof WorkspaceError ? error.message : 'Could not reach the workspace API.'
}
