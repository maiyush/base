import { StorageDriverContract } from '#services/storage/storage.contract'

/**
 * S3-compatible driver. Extends the **driver** contract, not the facade one:
 * `receiveUploadPart` is not its operation, and while it was, the method existed
 * here only to `throw`.
 */
export abstract class S3StorageContract extends StorageDriverContract {}
