#!/usr/bin/env bash
# Start local Docker services from the repo root.
# Usage:
#   ./scripts/docker.sh              # postgres, redis, phoenix (for local pnpm/nest)
#   ./scripts/docker.sh up --all     # also build and start api, runtime, web
#   ./scripts/docker.sh up --ollama  # include Ollama (optional profile)
#   ./scripts/docker.sh down
#   ./scripts/docker.sh logs [service]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

COMPOSE=(docker compose -f compose.yaml --env-file .env)
DEPS=(postgres redis phoenix)

usage() {
  cat <<'EOF'
Usage: scripts/docker.sh [up|down|logs] [--all] [--ollama] [service]

  up          Start postgres, redis, and phoenix (default)
  up --all    Build and start the full stack (api, runtime, web + deps)
  up --ollama Also start Ollama and pull the configured model
  down        Stop and remove compose containers
  logs        Follow logs (optional service name)

Examples:
  ./scripts/docker.sh
  pnpm docker:up
  pnpm docker:up:all
  pnpm docker:down
EOF
}

ensure_env() {
  if [[ ! -f .env ]]; then
    if [[ -f .env.example ]]; then
      cp .env.example .env
      echo "Created .env from .env.example"
    else
      echo "Missing .env and .env.example" >&2
      exit 1
    fi
  fi
}

require_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "Docker is not installed or not on PATH." >&2
    exit 1
  fi
  if ! docker compose version >/dev/null 2>&1; then
    echo "Docker Compose plugin is not available." >&2
    exit 1
  fi
  if ! docker info >/dev/null 2>&1; then
    echo "Docker daemon is not running. Start Docker Desktop and retry." >&2
    exit 1
  fi
}

print_urls() {
  echo
  echo "Services:"
  echo "  Postgres  postgresql://aios:aios@localhost:5432/aios"
  echo "  Redis     redis://localhost:${REDIS_PORT:-6380}"
  echo "  Phoenix   http://localhost:6006"
  if [[ "${ALL:-0}" == "1" ]]; then
    echo "  API       http://localhost:${AIOS_API_HOST_PORT:-3001}"
    echo "  Web       http://localhost:${AIOS_WEB_HOST_PORT:-3000}"
    echo "  Runtime   http://localhost:8000"
  fi
  if [[ "${WITH_OLLAMA:-0}" == "1" ]]; then
    echo "  Ollama    http://localhost:11434"
  fi
}

cmd="${1:-up}"
if [[ "${cmd}" == "-h" || "${cmd}" == "--help" ]]; then
  usage
  exit 0
fi
shift || true

ALL=0
WITH_OLLAMA=0
EXTRA_ARGS=()
for arg in "$@"; do
  case "${arg}" in
    --all) ALL=1 ;;
    --ollama) WITH_OLLAMA=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    *) EXTRA_ARGS+=("${arg}") ;;
  esac
done

require_docker
ensure_env
set -a
# shellcheck disable=SC1091
source .env
set +a

case "${cmd}" in
  up)
    profile_args=()
    if [[ "${WITH_OLLAMA}" == "1" ]]; then
      profile_args+=(--profile ollama)
    fi
    if [[ "${ALL}" == "1" ]]; then
      "${COMPOSE[@]}" ${profile_args[@]+"${profile_args[@]}"} up -d --build --wait
    else
      "${COMPOSE[@]}" ${profile_args[@]+"${profile_args[@]}"} up -d --wait "${DEPS[@]}"
    fi
    print_urls
    ;;
  down)
    "${COMPOSE[@]}" --profile ollama down
    ;;
  logs)
    if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
      "${COMPOSE[@]}" logs -f "${EXTRA_ARGS[@]}"
    else
      "${COMPOSE[@]}" logs -f
    fi
    ;;
  *)
    usage >&2
    exit 1
    ;;
esac
