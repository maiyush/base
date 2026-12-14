import { MASTER_EMAIL, MASTER_PASSWORD, PASSWORD } from './env'
import { FreshState } from './fresh-state'

/**
 * The suite actors (docs/USER-FLOWS.md section 1.1). MASTER is born in SETUP-02; the others
 * are created by `seedActors()`. `anon` has no file: context without storageState.
 */
export type ActorKey =
  | 'master'
  | 'admin'
  | 'manager'
  | 'registered'
  | 'custom'
  | 't-owner'
  | 't-admin'
  | 't-editor'
  | 't-contrib'
  | 't-viewer'
  | 'outsider'

export type Actor = {
  key: ActorKey
  email: string
  password: string
  name: string
}

export const ACTORS: Array<Actor> = [
  {
    key: 'master',
    email: MASTER_EMAIL,
    password: MASTER_PASSWORD,
    name: 'Master E2E',
  },
  {
    key: 'admin',
    email: 'admin@e2e.local',
    password: PASSWORD,
    name: 'Admin E2E',
  },
  {
    key: 'manager',
    email: 'manager@e2e.local',
    password: PASSWORD,
    name: 'Manager E2E',
  },
  {
    key: 'registered',
    email: 'registered@e2e.local',
    password: PASSWORD,
    name: 'Registered E2E',
  },
  {
    key: 'custom',
    email: 'custom@e2e.local',
    password: PASSWORD,
    name: 'Custom E2E',
  },
  {
    key: 't-owner',
    email: 't-owner@e2e.local',
    password: PASSWORD,
    name: 'Dono Tabela',
  },
  {
    key: 't-admin',
    email: 't-admin@e2e.local',
    password: PASSWORD,
    name: 'Admin Tabela',
  },
  {
    key: 't-editor',
    email: 't-editor@e2e.local',
    password: PASSWORD,
    name: 'Editor Tabela',
  },
  {
    key: 't-contrib',
    email: 't-contrib@e2e.local',
    password: PASSWORD,
    name: 'Colaborador Tabela',
  },
  {
    key: 't-viewer',
    email: 't-viewer@e2e.local',
    password: PASSWORD,
    name: 'Visualizador Tabela',
  },
  {
    key: 'outsider',
    email: 'outsider@e2e.local',
    password: PASSWORD,
    name: 'Outsider E2E',
  },
]

export const actor = (key: ActorKey): Actor => {
  const a = ACTORS.find((x) => x.key === key)
  if (!a) throw new Error(`ator ${key} nao existe`)
  return a
}

/**
 * Actor storageState (session + activeWorkspaceSlug cookie), written by auth.setup.ts.
 * Renewed here when its access token is about to expire, so a context born from it never
 * presents a refresh token another context already spent (TASKS 20.44, `FreshState`).
 */
export function statePath(key: ActorKey): string {
  const path = `e2e/.auth/${key}.json`
  const a = ACTORS.find((x) => x.key === key)
  if (a) FreshState.ensure(path, a)
  return path
}

/** Empty storageState: use in `test.use({ storageState: ANON })`. */
export const ANON = { cookies: [], origins: [] }

/** The actor storageState, or the empty one for anonymous. */
export function stateOf(key: ActorKey | 'anon'): string | typeof ANON {
  if (key === 'anon') return ANON
  return statePath(key)
}
