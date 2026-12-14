import type {
  StoragePart,
  StorageReceivePartInput,
} from '#services/storage/storage.contract'
import { StorageDriverContract } from '#services/storage/storage.contract'

/**
 * Local filesystem driver (`_storage/`). It has its own contract so that the
 * DI scanner registers it; before, only the `StorageService` facade was
 * registered, and the drivers reached it through the concrete type.
 */
export abstract class LocalStorageContract extends StorageDriverContract {
  /**
   * Writes a part that arrived at the application itself. It belongs to local, and only to it:
   * with S3 the signed URL points to the bucket and the part never goes through here.
   */
  abstract receiveUploadPart(
    input: StorageReceivePartInput,
  ): Promise<StoragePart>
}
