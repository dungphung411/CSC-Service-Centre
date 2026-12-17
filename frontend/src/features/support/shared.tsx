import { WorkspaceError, workspaceError } from '../../workspace-api.ts'
import { type Option } from './types.ts'

export function failure(error: unknown, expired: () => void) {
  if (error instanceof WorkspaceError && error.status === 401) expired()
  return workspaceError(error)
}

export function options(rows: Option[]) {
  return rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)
}
