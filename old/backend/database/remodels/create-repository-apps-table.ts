/**
 * One-off remodel (MANUAL, outside the boot): creates the `apps` table of the apps
 * catalog in the **default workspace**, with the right fields and public read.
 *
 * It only makes sense on the **central** installation, the one that publishes the catalog. That is why
 * it is not a boot migration: the migration loop runs on every customer
 * installation, and creating a public `apps` table on each of them would be creating
 * garbage — at best — on an installation that will never publish anything.
 *
 * Why in the **default workspace** and not in the installation plane: whoever serves the
 * catalog is `GET /e/core/repository/catalog`
 * (`repository-publish.use-case.ts`), which enters the default workspace on its
 * own — the consumer does not need to send `x-workspace`, and the central does not
 * need to expose the table. In the workspace the table is also **editable through the UI**:
 * the interface always sends the tab's active workspace, and a table in the installation
 * plane returned 404 on `/tables/apps` from inside any workspace.
 *
 * And there is a mechanical reason only the workspace solves: `Storage` is a scoped
 * model. With the read happening inside the workspace, the populate of the
 * `arquivo` field reaches the package; from the installation plane a package uploaded in the
 * workspace was invisible and the consumer silently dropped the app, for lack
 * of `arquivoUrl`. See `repository-publish.use-case.ts`.
 *
 * The workspace is the **default** one (`isDefault`), and not a configurable one, because it is the
 * only one whose `dataDatabase` is the installation's `DB_DATA_DATABASE` and whose
 * `storagePrefix` is empty — the key of each published file gets no prefix.
 *
 * **Uses the real use-cases**, and not `insertOne` on Mongo. A low-code table
 * is not a document: the create builds the native fields, the `_schema` read at
 * runtime, the `fieldOrder*` and the owner as a member. Writing that by hand produces
 * a table that exists in the database and breaks on the first read.
 *
 * What it does:
 *  1. resolves the owner (`--owner=<email>`, or the installation's first MASTER);
 *  2. creates the `Apps` table (slug `apps`) — skips if it already exists;
 *  3. creates the catalog fields, skipping those that already exist;
 *  4. marks `VIEW_TABLE` and `VIEW_ROW` as `PUBLIC`.
 *
 * Step 4 **is no longer a requirement** of the catalog: whoever publishes is the dedicated
 * endpoint, which does not go through `TableAccessMiddleware`. It is still done because
 * a public catalog table is legitimately public for reading, and because
 * the binding is what allows checking the data straight through the row route during
 * setup. Getting it wrong no longer hides the catalog.
 *
 * The payloads go through the **route validators** before reaching the
 * use-case: they are the ones that apply the field defaults, and reproducing them here by
 * hand would be a second source of truth bound to diverge.
 *
 * Idempotent: running again skips the table and fields that already exist and only
 * reasserts the bindings. No marker (a human decision per installation).
 *
 * Dry-run by default; `--apply` writes and requires `--i-have-backup`.
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/remodels/create-repository-apps-table.ts
 *   node --import @swc-node/register/esm-register database/remodels/create-repository-apps-table.ts --apply --i-have-backup
 *   node --import @swc-node/register/esm-register database/remodels/create-repository-apps-table.ts --owner=eu@exemplo.com --apply --i-have-backup
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name
 *   DB_DATA_DATABASE - Data database name (dynamic collection of the rows)
 */

import 'reflect-metadata'

import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Actor } from '@lowcodejs/shared'
import {
  ActorValidator,
  WorkspaceFieldCreateValidator,
  WorkspaceTableCreateValidator,
  FIELD_TYPE,
  PERMISSION_TARGET,
  ROLE,
  TABLE_PERMISSION,
  UserRoles,
} from '@lowcodejs/shared'
import { config } from 'dotenv'
import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'
import { BASE_LOCALE } from '#core/i18n'
import { TenantScope } from '#core/tenant-scope'
import WorkspaceFieldCreateUseCase from '#features/workspace/fields/create/create.use-case'
import WorkspaceTableCreateUseCase from '#features/workspace/tables/create/create.use-case'
import { Database } from '#repositories/shared/database'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import UserMongoRepository from '#repositories/user/user.mongo.repository'
import type { UserRepository } from '#repositories/user/user.repository'
import UserGroupMongoRepository from '#repositories/user-group/user-group.mongo.repository'
import type { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'

import { RemodelRunner } from '../runners/remodel-runner'
import { TaskLogger } from '../runners/task-logger'

/**
 * This script depends on the `cwd` in two places, and both fail in a
 * confusing way when it is called from inside its own folder:
 *
 *  - `registerDependencies()` builds the scanner roots with
 *    `join(process.cwd(), 'app/services')` (`core/di-registry.ts`).
 *    From the wrong `cwd` it registers **zero** dependencies, and the error that shows up is
 *    `Invalid argument provided in WorkspaceTableCreateUseCase's constructor`, which looks like
 *    a decorator problem and not a path problem.
 *  - `config({ path: '.env' })` also reads relative to the `cwd`.
 *
 * So the script pins the `cwd` to the backend root on its own: the file
 * lives in `<root>/database/remodels/`, there and back is `../..`. So
 * `node database/remodels/create-repository-apps-table.js` and
 * `cd database/remodels && node create-repository-apps-table.js` do the same
 * thing. Applies before `config()`, which already uses the corrected path.
 */
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'))

config({ path: join(process.cwd(), '.env'), quiet: true })

const TITLE = 'Criar a tabela do catalogo de apps'

const TABLE_NAME = 'Apps'
const TABLE_SLUG = 'apps'

type Args = {
  readonly apply: boolean
  readonly haveBackup: boolean
  readonly owner: string | null
}

/**
 * The fields the catalog reads (`repository-catalog.use-case.ts`). The `slug` is a
 * contract, not decoration: it is how normalization finds each value.
 *
 * **There is no `Status` field here**, and it is not an oversight. `status` is the slug of a
 * **native** field (`FIELD_TYPE.STATUS`, values `draft`/`published`), created in every
 * table — declaring a DROPDOWN with the same name creates no field at all, the native one
 * already takes the slug. The previous version declared one, with ids
 * `pendente`/`aprovado`/`rejeitado`, and the effect was: the field never existed, the published
 * row came out with `status: ["published"]`, and the catalog filter (which
 * looked for `aprovado`) dropped **all** the apps — empty catalog, zero errors.
 * The publication gate is the row's native status.
 */
const FIELDS = [
  { name: 'Nome', slug: 'nome', type: FIELD_TYPE.TEXT_SHORT },
  { name: 'Descrição', slug: 'descricao', type: FIELD_TYPE.TEXT_LONG },
  { name: 'Categoria', slug: 'categoria', type: FIELD_TYPE.TEXT_SHORT },
  { name: 'Versão', slug: 'versao', type: FIELD_TYPE.TEXT_SHORT },
  { name: 'Tabelas', slug: 'tabelas', type: FIELD_TYPE.TEXT_LONG },
  { name: 'Arquivo', slug: 'arquivo', type: FIELD_TYPE.FILE },
  { name: 'Autor', slug: 'autor', type: FIELD_TYPE.USER },
] as const

class CreateRepositoryAppsTable {
  /**
   * Rejects an unknown argument instead of ignoring it.
   *
   * `owner=x` (without the two dashes) did not match `--owner=`, was silently dropped, and
   * the script went down the MASTER path — failing with "Nenhum usuário MASTER
   * na instalação", which points to the wrong place. Getting the flag name wrong is common; the
   * message must say so.
   */
  static parseArgs(argv: readonly string[]): Args {
    let owner: string | null = null
    const unknown: string[] = []

    for (const arg of argv) {
      if (arg === '--apply') continue
      if (arg === '--i-have-backup') continue
      if (arg.startsWith('--owner=')) {
        owner = arg.slice('--owner='.length)
        continue
      }
      unknown.push(arg)
    }

    if (unknown.length > 0) {
      new TaskLogger(TITLE).failed(
        `Argumento não reconhecido: ${unknown.join(', ')}. ` +
          'Aceito: --apply, --i-have-backup, --owner=<email> (com os dois traços).',
      )
      process.exit(1)
    }

    return { ...RemodelRunner.remodelFlags(argv), owner }
  }

  /**
   * The table owner. Without `--owner`, the first MASTER **of the installation**.
   *
   * **Runs in the installation plane, not in the workspace one.** `UserGroup` is a scoped
   * model and migration 38 copied the groups into the default workspace: matching
   * `slug: MASTER` from inside the workspace picks the **copy**, and no user points
   * to it — the users point to the installation group. The result was
   * "Nenhum usuário MASTER na instalação" even when there was one.
   *
   * `User` is not scoped, so the `--owner=<email>` path works in
   * any plane. Only the lookup by group depends on this.
   */
  static async resolveOwner(email: string | null): Promise<Actor> {
    const users = getInstanceByToken<UserRepository>(UserMongoRepository)
    const id = await CreateRepositoryAppsTable.resolveOwnerId(email)
    const user = await users.findActiveView(id)
    if (!user) throw new Error(`Usuário ${id} não está ativo.`)

    // The owner acts as the `actor` of a request (`backend.md` §4.3): the same
    // schema the authentication middleware applies to the claims.
    return ActorValidator.parse({
      id,
      email: user.email,
      roles: [UserRoles.resolve(user)],
      locale: BASE_LOCALE,
    })
  }

  private static async resolveOwnerId(email: string | null): Promise<string> {
    const users = getInstanceByToken<UserRepository>(UserMongoRepository)
    const groups = getInstanceByToken<UserGroupRepository>(
      UserGroupMongoRepository,
    )

    if (email) {
      const user = await users.findActiveIdByEmail(email)
      if (!user) throw new Error(`Nenhum usuário com e-mail ${email}.`)
      return user
    }

    const master = await groups.findActiveIdBySlug(ROLE.MASTER)
    if (!master) throw new Error('Nenhum grupo MASTER na instalação.')

    const user = await users.findActiveIdInGroup(master)
    if (!user)
      throw new Error(
        'Nenhum usuário MASTER na instalação. Use --owner=<email> para escolher o dono.',
      )

    return user
  }

  static async remodel(): Promise<void> {
    const logger = new TaskLogger(TITLE)
    const args = CreateRepositoryAppsTable.parseArgs(process.argv.slice(2))

    RemodelRunner.assertBackup(
      args,
      logger,
      'cria tabela e campos; faça backup do MongoDB antes',
    )

    await Database.openStandaloneClientFromEnv()
    await DiRegistry.registerDependencies()

    const tableCreate = getInstanceByToken<WorkspaceTableCreateUseCase>(
      WorkspaceTableCreateUseCase,
    )
    const fieldCreate = getInstanceByToken<WorkspaceFieldCreateUseCase>(
      WorkspaceFieldCreateUseCase,
    )

    try {
      logger.running()

      // `Workspace` is not a scoped model (a workspace does not belong to another), so
      // this `findOne` runs outside any plane — and it must, because it is the one that
      // defines the plane everything else will run in.
      const workspaces = getInstanceByToken<WorkspaceRepository>(
        WorkspaceMongoRepository,
      )
      const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
      const defaultWorkspace = await workspaces.findActiveDefault()

      if (!defaultWorkspace) {
        logger.failed(
          'Esta instalação não tem ambiente padrão (`isDefault: true`). ' +
            'Rode as migrations 36-39 (ou o seeder do ambiente padrão) antes.',
        )
        process.exit(1)
      }

      logger.item(`ambiente: "${defaultWorkspace.slug}" (padrão)`)

      // The owner comes from the **installation** plane — see `resolveOwner`. It must be
      // resolved before entering the workspace, otherwise the MASTER group that shows up is the
      // copy migration 38 made, which no user points to.
      const owner = await TenantScope.runInInstallationScope(() =>
        CreateRepositoryAppsTable.resolveOwner(args.owner),
      )
      logger.item(`dono: ${owner.id}`)

      // The creation runs inside the default workspace: it is what stamps `workspace`
      // on the new documents, which is the whole point of this script.
      await TenantScope.runWithWorkspaceScope(
        defaultWorkspace.plane(),
        async () => {
          const existing = await tables.slugInUse(TABLE_SLUG)

          if (existing) {
            logger.item(`tabela "${TABLE_SLUG}": já existe, reaproveitando`)
          }

          if (!existing && !args.apply) {
            logger.item(`tabela "${TABLE_SLUG}": seria criada`)
          }

          if (!existing && args.apply) {
            const payload = WorkspaceTableCreateValidator.parse({
              name: TABLE_NAME,
              slug: TABLE_SLUG,
            })
            const created = await tableCreate.execute({
              ...payload,
              actor: owner,
            })

            if (created.isLeft()) throw created.value
            logger.item(`tabela "${TABLE_SLUG}": criada`)
          }

          // Without --apply the table does not exist yet, so there is nothing to check
          // field by field: the report stops here.
          if (!args.apply) {
            logger.item(`campos: ${FIELDS.length} seriam criados`)
            logger.item(
              'permissões: VIEW_TABLE e VIEW_ROW seriam marcadas PUBLIC',
            )
            logger.done(
              'Dry-run: nada foi escrito. Rode de novo com --apply --i-have-backup.',
            )
            return
          }

          const table = await tables.detailBySlug(TABLE_SLUG)
          if (!table) {
            throw new Error(
              `Tabela "${TABLE_SLUG}" não encontrada após a criação.`,
            )
          }

          let created = 0
          let skipped = 0

          // `Field` **has no** `table`: the `table` of the field schema lives inside
          // the `relationship` sub-document and points to the target table of a
          // relationship, not to the field's owner. The link is the other side,
          // `table.fields[]`, and the repository's `detailBySlug()` already hydrates it — so
          // here `table.fields` are documents, and the slug can be compared directly.
          //
          // The previous version asked `FieldModel.findOne({ table: table._id })`,
          // which always matches zero documents. `skipped` never left 0, the script
          // called create for every field and the use-case returned
          // `FIELD_ALREADY_EXIST` on the first one that already existed — `throw` and the run
          // aborted, before reasserting the bindings. The idempotency this
          // file announces did not exist for fields.
          const existingSlugs = new Set<string>()
          for (const existing of table.fields ?? []) {
            if (existing.trashed) continue
            existingSlugs.add(existing.slug)
          }

          for (const field of FIELDS) {
            if (existingSlugs.has(field.slug)) {
              skipped += 1
              continue
            }

            // The route validator is what applies the defaults of the ~30 configuration
            // fields; reproducing them here would be a second source of truth.
            const { body: payload } = WorkspaceFieldCreateValidator.parse({
              params: { slug: TABLE_SLUG },
              body: field,
            })
            const result = await fieldCreate.execute({
              ...payload,
              tableSlug: TABLE_SLUG,
              actor: owner,
            })

            if (result.isLeft()) throw result.value
            created += 1
          }

          logger.item(`campos: ${created} criado(s), ${skipped} já existia(m)`)

          // Public read: the PUBLIC binding is what makes the route answer a
          // visitor, and these are the two actions the proxy goes through.
          const publicBinding = { kind: PERMISSION_TARGET.PUBLIC, group: null }

          const fresh = await tables.findBySlug(TABLE_SLUG)
          if (!fresh) throw new Error(`Tabela "${TABLE_SLUG}" desapareceu.`)

          fresh.bind({
            [TABLE_PERMISSION.VIEW_TABLE]: publicBinding,
            [TABLE_PERMISSION.VIEW_ROW]: publicBinding,
          })
          await tables.save(fresh)

          logger.item('permissões: VIEW_TABLE e VIEW_ROW marcadas PUBLIC')

          logger.done(
            `"${TABLE_SLUG}" pronta no ambiente "${defaultWorkspace.slug}". Confira com: ` +
              `curl -s "<URL_DA_API>/e/core/repository/catalog"`,
          )
        },
      )
    } finally {
      await Database.closeStandaloneClient()
    }
  }
}

try {
  await CreateRepositoryAppsTable.remodel()
} catch (error) {
  new TaskLogger(TITLE).failed(error)
  process.exit(1)
}
