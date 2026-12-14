import { Service } from 'fastify-decorators'

import { FileImportQueueContract } from '#services/file-import-queue/file-import-queue.contract'
import { JobResultContract } from '#services/job-result/job-result.contract'
import {
  JobRoomNamespaceBase,
  type JobRoomPayload,
} from '#services/job-room-namespace/job-room-namespace.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'

import {
  FILE_IMPORT_NAMESPACE,
  FileImportSocketContract,
  type FileImportCompletedEvent,
} from './file-import-socket.contract'

/**
 * Without `requirePrivileged`, unlike `/csv-import`: whoever imports is whoever
 * has the `CREATE_TABLE` capability, which belongs to a group and not to a role. Requiring
 * MASTER/ADMINISTRATOR here would lock the screen out precisely for the profile
 * the route authorizes. What restricts is the job ownership proof.
 */
@Service()
export default class FileImportSocketService
  extends JobRoomNamespaceBase<FileImportCompletedEvent>
  implements FileImportSocketContract
{
  protected readonly namespaceName = FILE_IMPORT_NAMESPACE
  protected readonly logTag = 'FileImportSocket'

  constructor(
    auth: SocketAuthContract,
    private readonly queue: FileImportQueueContract,
    jobResults: JobResultContract,
  ) {
    super(auth, jobResults)
  }

  protected findPayload(jobId: string): Promise<JobRoomPayload | null> {
    return this.queue.findPayload(jobId)
  }
}
