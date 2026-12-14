#!/bin/sh
# Prepara o MinIO de teste: bucket privado e um usuario de escopo minimo para a
# aplicacao (o root so existe para este setup). A limpeza de multipart abandonado
# e por ENV no servico (`MINIO_API_STALE_UPLOADS_*`), nao por `mc ilm`.
# _standards/tooling.md §8.4.
# Um bucket por worker da suite e2e (`$S3_BUCKET-w<id>`, `tests/upload-fixtures.ts`):
# os workers gravam lado a lado sem dividir bucket (_standards/tooling.md §10.6).
set -eu
mc alias set local "${MINIO_URL:-http://minio:9000}" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD"
bucket="$S3_BUCKET"
worker=0
while [ "$worker" -le "${S3_WORKER_BUCKETS:-16}" ]; do
  mc mb --ignore-existing "local/$bucket"
  mc anonymous set none "local/$bucket"
  worker=$((worker + 1))
  bucket="$S3_BUCKET-w$worker"
done
cat > /tmp/app-policy.json <<JSON
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": ["s3:ListBucket"],
    "Resource": ["arn:aws:s3:::$S3_BUCKET", "arn:aws:s3:::$S3_BUCKET-w*"] },
  { "Effect": "Allow",
    "Action": ["s3:GetObject","s3:PutObject","s3:DeleteObject","s3:AbortMultipartUpload","s3:ListMultipartUploadParts"],
    "Resource": ["arn:aws:s3:::$S3_BUCKET/*", "arn:aws:s3:::$S3_BUCKET-w*/*"] }] }
JSON
# `ListBucket` on the bucket itself is what `HeadBucket` needs: the driver
# checks the bucket before the first upload.
mc admin policy create local app-rw /tmp/app-policy.json || true
mc admin user add local "$S3_ACCESS_KEY" "$S3_SECRET_KEY"
mc admin policy attach local app-rw --user "$S3_ACCESS_KEY" || true
