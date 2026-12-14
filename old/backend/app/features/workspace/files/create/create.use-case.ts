import {
  left,
  right,
  AREA_CAPABILITY,
  STORAGE_OPTIMIZATION,
} from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  TStorageOptimization,
  WorkspaceFileCreatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { Storage } from '#domain/storage/storage.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  storageDeclaredSizeException,
  storageExtensionException,
} from '#features/workspace/files/_shared.file-refusal'
import {
  FilePresenter,
  type FileOpenedUploadView,
} from '#features/workspace/files/files.presenter'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import {
  DEFAULT_PART_SIZE,
  StorageContract,
  UPLOAD_URL_TTL_SECONDS,
} from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Payload = Readonly<Merge<WorkspaceFileCreatePayload, WithActor>>
type Response = Either<HTTPException, FileOpenedUploadView>

/**
 * Receives only the metadata; the binary goes in parts straight to the destination through the returned
 * URLs. A POST with the whole file bumps into the payload limit of the
 * server, the load balancer and the gateway, loads everything into the process memory
 * and does not resume when the connection drops.
 */
@Service()
export default class WorkspaceFileCreateUseCase {
  constructor(
    private readonly storage: StorageContract,
    private readonly config: StorageConfigContract,
    private readonly setting: SettingService,
    private readonly storages: StorageRepository,
    private readonly users: UserRepository,
    private readonly authority: UserGroupAuthorityService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The brand fixed name (logo, login background) overwrites a public asset
   * of the installation, served without a signature: it is a configuration edit.
   */
  private async canWriteStaticName(ownerId: string): Promise<boolean> {
    const actor = await this.users.findActiveView(ownerId)
    if (await this.authority.isMaster(actor)) return true
    const capabilities = await this.authority.resolveCapabilities(actor)
    return capabilities.has(AREA_CAPABILITY.MANAGE_SETTINGS)
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      if (
        payload.staticName &&
        !(await this.canWriteStaticName(payload.actor.id))
      ) {
        return left(
          HTTPException.Forbidden(
            t('storage.static_name_forbidden'),
            'STATIC_NAME_FORBIDDEN',
          ),
        )
      }

      const extension = Storage.admitExtension(
        this.config.safeExtension(payload.fileName),
        await this.acceptedExtensions(),
      )
      if (extension.isLeft())
        return left(storageExtensionException(t, extension.value))

      const size = Storage.admitSize(
        payload.size,
        await this.config.maxUploadSize(),
      )
      if (size.isLeft())
        return left(storageDeclaredSizeException(t, size.value))

      const filename = this.config.buildKey({
        originalName: payload.fileName,
        mimetype: payload.mimeType,
        staticName: payload.staticName,
      })

      const partCount = this.storage.partCount(payload.size, DEFAULT_PART_SIZE)

      const location = await this.config.driver()
      const { uploadId } = await this.storage.initiateMultipartUpload({
        filename,
        mimetype: payload.mimeType,
        partCount,
      })

      let optimization: TStorageOptimization = STORAGE_OPTIMIZATION.SKIPPED
      if (this.config.isOptimizableImage(payload.mimeType)) {
        optimization = STORAGE_OPTIMIZATION.PENDING
      }

      // The document is born before the binary: it is what gives the client an `_id`
      // to resume the upload after a reload, and the server a record of the
      // open multipart to abort if the upload is abandoned.
      const storage = Storage.openUpload({
        id: this.storages.nextId(),
        filename,
        mimetype: payload.mimeType,
        originalName: payload.fileName,
        // Size declared by the client. `complete` rewrites it with what the
        // destination reported, which is the number one can trust.
        size: payload.size,
        location,
        uploadId,
        partSize: DEFAULT_PART_SIZE,
        optimization,
        owner: payload.actor.id,
      })
      await this.storages.create(storage)
      const file = await this.storages.detail(storage.id)
      // Just written: missing is a defect, answered as the failed start.
      if (!file) return left(this.initFailed(t))

      const parts = await this.storage.generatePresignedUploadUrls({
        filename,
        mimetype: payload.mimeType,
        uploadId,
        parts: this.storage.partPlan(
          payload.size,
          DEFAULT_PART_SIZE,
          Array.from({ length: partCount }, (_, i) => i + 1),
        ),
        expiresIn: UPLOAD_URL_TTL_SECONDS,
      })

      return right(
        FilePresenter.openedUpload(file, {
          uploadId,
          partSize: DEFAULT_PART_SIZE,
          partCount,
          parts,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/files > create][error]')
      return left(this.initFailed(t))
    }
  }

  private initFailed(t: Translate): HTTPException {
    return HTTPException.InternalServerError(
      t('storage.file_upload_init_error'),
      'WORKSPACE_FILE_CREATE_ERROR',
    )
  }

  /**
   * `FILE_UPLOAD_ACCEPTED` is a `;`-separated list (`jpg;jpeg;png;pdf`).
   * Empty means "no restriction": it is what already happened before this guard, and
   * an operator who cleared the field cannot end up unable to upload anything.
   *
   * The check uses the extension of the **sent name**, and not the key's: an optimizable
   * image is born `.webp`, so checking the key would refuse every PNG on an
   * installation that accepts PNG.
   */
  private async acceptedExtensions(): Promise<Set<string>> {
    const setting = await this.setting.current()

    return new Set(
      (setting.FILE_UPLOAD_ACCEPTED ?? '')
        .split(';')
        .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
        .filter((item) => item.length > 0),
    )
  }
}
