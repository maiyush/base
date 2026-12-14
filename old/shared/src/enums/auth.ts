export const ROLE = {
  MASTER: 'MASTER',
  ADMINISTRATOR: 'ADMINISTRATOR',
  MANAGER: 'MANAGER',
  REGISTERED: 'REGISTERED',
} as const

export type Role = (typeof ROLE)[keyof typeof ROLE]

export const ROLES: ReadonlyArray<Role> = Object.values(ROLE)

export const TOKEN_STATUS = {
  REQUESTED: 'REQUESTED',
  EXPIRED: 'EXPIRED',
  VALIDATED: 'VALIDATED',
} as const

export type TokenStatus = (typeof TOKEN_STATUS)[keyof typeof TOKEN_STATUS]

export const TOKEN_STATUSES: ReadonlyArray<TokenStatus> =
  Object.values(TOKEN_STATUS)

export const JWT_TYPE = {
  ACCESS: 'ACCESS',
  REFRESH: 'REFRESH',
} as const

export type JwtType = (typeof JWT_TYPE)[keyof typeof JWT_TYPE]

export const JWT_TYPES: ReadonlyArray<JwtType> = Object.values(JWT_TYPE)

export const USER_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const

export type UserStatus = (typeof USER_STATUS)[keyof typeof USER_STATUS]

export const USER_STATUSES: ReadonlyArray<UserStatus> =
  Object.values(USER_STATUS)

// System area capabilities. They used to be gated by a fixed role
// (RoleMiddleware); now they become permissions assignable to any group, as
// the spec asks (columns Usuarios, Menu, Grupos, Configuracoes,
// Ferramentas, Plugins). The table actions (View/Create/Edit/Remove Tables)
// stay in TABLE_PERMISSION. Persisted as Permission (same slug).
export const AREA_CAPABILITY = {
  MANAGE_USERS: 'MANAGE_USERS',
  MANAGE_MENU: 'MANAGE_MENU',
  MANAGE_USER_GROUPS: 'MANAGE_USER_GROUPS',
  MANAGE_SETTINGS: 'MANAGE_SETTINGS',
  MANAGE_TOOLS: 'MANAGE_TOOLS',
  MANAGE_PLUGINS: 'MANAGE_PLUGINS',
  MANAGE_CHAT: 'MANAGE_CHAT',
  // Administering one's own workspace: inviting/removing a member, renaming,
  // deleting. It is the highest authority inside a workspace; that is why it is an
  // area capability like the others, and not a new role competing with the
  // groups mechanism.
  MANAGE_WORKSPACE: 'MANAGE_WORKSPACE',

  // One capability per tool, because `MANAGE_TOOLS` was effectively root: the
  // **same** capability exported the whole table ignoring the row
  // guard, imported a script executed on the server, cloned someone else's data,
  // connected to an arbitrary Mongo and turned off the row guard. Granting
  // "use tools" to someone granted all five things at once.
  //
  // `MANAGE_TOOLS` still exists, and now means only what its name says:
  // administering the extension registry (list, enable, disable).
  /** `POST /tools/clone-table` — copies the structure and, optionally, the rows. */
  USE_CLONE_TABLE: 'USE_CLONE_TABLE',
  /** `POST /tools/{export,import}-table` — reads the whole table, or writes one from JSON. */
  USE_TABLE_IMPORT_EXPORT: 'USE_TABLE_IMPORT_EXPORT',
  /** `POST /tools/generate-test-data` — inserts up to 1 M rows. */
  USE_TEST_DATA_GENERATOR: 'USE_TEST_DATA_GENERATOR',
  /** `/tools/installation-import/**` — connects to an external Mongo and reads from it. */
  USE_INSTALLATION_IMPORT: 'USE_INSTALLATION_IMPORT',

  /**
   * `/e/apps/senhas/**` — the password vault.
   *
   * The module's 8 routes had only `AuthenticationMiddleware`: a just
   * registered account listed channels, took an id and read the secrets. It is not
   * "use tools" nor "administer extensions" -- it is the right to open the
   * vault, and that is why it is a capability of its own.
   */
  USE_PASSWORD_VAULT: 'USE_PASSWORD_VAULT',
  /**
   * `/tools/bpm-modeler/**` — models BPMN processes and, in the mapping, creates
   * tables and writes code into their methods (executed on the server).
   */
  USE_BPM_MODELER: 'USE_BPM_MODELER',
} as const

export type AreaCapability =
  (typeof AREA_CAPABILITY)[keyof typeof AREA_CAPABILITY]

export const AREA_CAPABILITIES: ReadonlyArray<AreaCapability> =
  Object.values(AREA_CAPABILITY)

// Target of a table action permission: a specific group, everyone (Public,
// includes visitors) or nobody (Nobody).
export const PERMISSION_TARGET = {
  PUBLIC: 'PUBLIC',
  NOBODY: 'NOBODY',
  GROUP: 'GROUP',
} as const

export type PermissionTarget =
  (typeof PERMISSION_TARGET)[keyof typeof PERMISSION_TARGET]

export const PERMISSION_TARGETS: ReadonlyArray<PermissionTarget> =
  Object.values(PERMISSION_TARGET)
