import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

/** As rotas do transcritor. */
export const DOC_CONFIG = '/tools/doc-transcription/config'
export const DOC_TRANSCRIBE = '/tools/doc-transcription/transcribe'

/** The `rg` type with one answer field: the minimum the config accepts. */
export const RG_TYPE = {
  id: 'rg',
  name: 'RG',
  responseFields: [{ key: 'nome', label: 'Nome', type: 'string' }],
}

/** The first bytes of a PNG: passes the type allowlist. */
export const PNG_HEADER = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010806000000',
  'hex',
)

/** Accounts, groups and transcriber configs deleted in every plane. */
export async function resetDocTranscription(): Promise<void> {
  await stores.users.collection().deleteMany({})
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.userGroups.collection().deleteMany({})
    await stores.docTranscriptionConfigs.collection().deleteMany({})
  })
}
