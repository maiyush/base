import { Service } from 'fastify-decorators'

import { CsvImportQueueContract } from '#services/csv-import-queue/csv-import-queue.contract'
import { JobResultContract } from '#services/job-result/job-result.contract'
import {
  JobRoomNamespaceBase,
  type JobRoomPayload,
} from '#services/job-room-namespace/job-room-namespace.service'
import {
  SocketAuthContract,
  type SocketAuthOptions,
} from '#services/socket-auth/socket-auth.contract'

import {
  CSV_IMPORT_NAMESPACE,
  CsvImportSocketContract,
  type CsvImportCompletedEvent,
} from './csv-import-socket.contract'

@Service()
export default class CsvImportSocketService
  extends JobRoomNamespaceBase<CsvImportCompletedEvent>
  implements CsvImportSocketContract
{
  protected readonly namespaceName = CSV_IMPORT_NAMESPACE
  protected readonly logTag = 'CsvImportSocket'

  constructor(
    auth: SocketAuthContract,
    private readonly queue: CsvImportQueueContract,
    jobResults: JobResultContract,
  ) {
    super(auth, jobResults)
  }

  // Restricted to MASTER/ADMINISTRATOR through the group closure, unlike the
  // siblings `/row-file-batch` and `/table-file-import`.
  protected override protectOptions(): SocketAuthOptions {
    return { requirePrivileged: true }
  }

  protected findPayload(jobId: string): Promise<JobRoomPayload | null> {
    return this.queue.findPayload(jobId)
  }
}
