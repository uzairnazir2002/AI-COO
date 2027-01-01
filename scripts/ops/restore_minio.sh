#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <minio_backup_tar_gz>"
  exit 1
fi

archive="$1"
minio_id="$(docker compose ps -q minio)"
docker run --rm --volumes-from "${minio_id}" alpine:3 sh -c "rm -rf /data/* /data/.minio.sys"
cat "${archive}" | docker run --rm -i --volumes-from "${minio_id}" alpine:3 tar -C / -xzf -
docker compose restart minio
echo "minio restore completed from: ${archive}"
