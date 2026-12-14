import type { SettingPatch } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { configureServiceTest } from 'fastify-decorators/testing'
import { ObjectId } from 'mongodb'

import type { WorkspaceProps } from '#domain/workspace/workspace.entity'
import { Workspace } from '#domain/workspace/workspace.entity'
import type { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { TableRepository } from '#repositories/table/table.repository'
import type { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import SecretCryptoService from '#services/secret-crypto/secret-crypto.service'
import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'

/** The instant every setting unit spec runs at. */
export const SETTING_NOW = new Date('2026-10-16T12:00:00Z')

/** The id of the default workspace a spec may declare. */
export const DEFAULT_WORKSPACE_ID = new ObjectId().toHexString()

/**
 * The installation's default workspace as stored, for a spec to start a
 * `WorkspaceMemoryRepository` with.
 */
export function defaultWorkspaceRow(): WorkspaceProps {
  return Workspace.create({
    id: DEFAULT_WORKSPACE_ID,
    name: 'Padrão',
    slug: 'padrao',
    description: null,
    owner: new ObjectId().toHexString(),
    isDefault: true,
    installationDatabase: 'data_default',
  }).snapshot()
}

/** The cipher of the installation, as the application seals the secrets. */
export function settingCrypto(): SecretCryptoContract {
  return getInstanceByToken<SecretCryptoContract>(SecretCryptoService)
}

/**
 * The real `SettingService` over the memory repositories and the real cipher.
 * No clone table is loaded (the unit specs keep `MODEL_CLONE_TABLES` empty)
 * and the default workspace exists only when `workspaces` holds it.
 */
export function settingServiceFor(
  settings: SettingMemoryRepository,
  workspaces: WorkspaceMemoryRepository,
): SettingService {
  return configureServiceTest({
    service: SettingService,
    mocks: [
      provide(SettingRepository, settings),
      provide(WorkspaceRepository, workspaces),
      // No clone table to load: the ids stay as they are.
      provide(TableRepository, {
        loadInto: async (): Promise<void> => undefined,
      }),
      provide(SecretCryptoContract, settingCrypto()),
      provide(DateContract, new DateFake(SETTING_NOW)),
    ],
  })
}

/** Writes the installation document as stored, with no rule over it. */
export async function seedInstance(
  settings: SettingMemoryRepository,
  stored: SettingPatch,
): Promise<void> {
  await settings.updateFor(null, stored)
}
