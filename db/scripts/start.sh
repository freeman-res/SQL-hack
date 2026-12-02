#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f .env ]]; then
  echo 'Create .env from .env.example and set POSTGRES_PASSWORD first.' >&2
  exit 1
fi
docker compose up --build -d
