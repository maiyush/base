import { PutObjectCommand } from '@aws-sdk/client-s3'
import { describe, expect, it } from 'vitest'

import { s3TestClient } from '#tests/upload-fixtures'

// `backend.md` §5.4: the bucket credential has the minimum scope. The app user
// that `infra/minio/minio-setup.sh` creates reaches its own bucket only.
describe('E2E S3 test storage credential scope', () => {
  it('refuses the app user a write in another bucket', async () => {
    const write = s3TestClient().send(
      new PutObjectCommand({
        Bucket: 'lowcodejs-other',
        Key: 'probe.txt',
        Body: 'x',
      }),
    )

    await expect(write).rejects.toMatchObject({
      $metadata: { httpStatusCode: 403 },
    })
  })
})
