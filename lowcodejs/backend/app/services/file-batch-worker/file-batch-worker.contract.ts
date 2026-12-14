export abstract class FileBatchWorkerContract {
  abstract start(): void
  abstract stop(): Promise<void>
}
