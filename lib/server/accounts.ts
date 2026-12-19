import { z } from 'zod'
import type { Identity } from './auth'
import { expect, insert, type State } from './db'
import { blank, date } from './example'

const accountIdentifier = z.uuid()

// Only a server-verified provider identity may populate accountId. A malformed
// account identity must never fall through to the legacy studio-owner scope.
export function accountId(user: Identity) {
  if (user.accountId === undefined) return undefined
  const id = accountIdentifier.safeParse(user.accountId)
  expect(id.success && user.role === 'owner' && !user.scope, 'Invalid account identity.', 401)
  return id.data.toLowerCase()
}

export function canAccessWorkspace(user: Identity, workspace: State) {
  const id = accountId(user)
  if (user.scope) return workspace.id === user.scope
  return id === undefined ? workspace.accountId === undefined : workspace.accountId === id
}

export function requireWorkspaceAccess(
  user: Identity,
  workspace: State | undefined,
): asserts workspace is State {
  expect(workspace && canAccessWorkspace(user, workspace), 'No access to this workspace.', 403)
}

export async function initializeAccount(user: Identity) {
  const id = accountId(user)
  expect(id, 'Account identity required.', 401)
  const workspace = blank('account-' + id, {
    name: 'My research',
    country: '',
    question: '',
    due: date(7),
    options: '',
    competitors: [],
  })
  workspace.accountId = id
  workspace.setupRequired = true
  // insert is idempotent in SQL and uses an ETag-checked mutation in Blob mode.
  // Concurrent first requests cannot duplicate a workspace or overwrite setup.
  await insert(workspace)
  return workspace.id
}
