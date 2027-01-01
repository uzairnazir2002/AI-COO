#!/usr/bin/env bash
set -euo pipefail

mkdir -p backups
ts="$(date +%Y%m%d-%H%M%S)"
out="backups/minio-${ts}.tar.gz"

docker run --rm --volumes-from "$(docker compose ps -q minio)" alpine:3 tar -C / -czf - data > "${out}"
echo "minio backup created: ${out}"
