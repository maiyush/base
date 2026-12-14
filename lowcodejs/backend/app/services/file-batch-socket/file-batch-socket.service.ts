import { Service } from 'fastify-decorators'

import { FileBatchQueueContract } from '#services/file-batch-queue/file-batch-queue.contract'
import { JobResultContract } from '#services/job-result/job-result.contract'
import {
  JobRoomNamespaceBase,
  type JobRoomPayload,
} from '#services/job-room-namespace/job-room-namespace.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'

import {
  FileBatchSocketContract,
  ROW_FILE_BATCH_NAMESPACE,
  type RowFileBatchCompletedEvent,
} from './file-batch-socket.contract'

/**
 * Without `requirePrivileged`, unlike `/csv-import`: whoever sends files
 * in batch is whoever has `CREATE_ROW` on the table, which is a binding and not a role. Requiring
 * MASTER/ADMINISTRATOR would lock the screen out precisely for the profile the
 * route authorizes. What restricts is the job ownership proof.
 */
@Service()
export default class FileBatchSocketService
  extends JobRoomNamespaceBase<RowFileBatchCompletedEvent>
  implements FileBatchSocketContract
{
  protected readonly namespaceName = ROW_FILE_BATCH_NAMESPACE
  protected readonly logTag = 'FileBatchSocket'

  constructor(
    auth: SocketAuthContract,
    private readonly queue: FileBatchQueueContract,
    jobResults: JobResultContract,
  ) {
    super(auth, jobResults)
  }

  protected findPayload(jobId: string): Promise<JobRoomPayload | null> {
    return this.queue.findPayload(jobId)
  }
}
