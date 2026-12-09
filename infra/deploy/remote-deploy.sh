#!/usr/bin/env bash
# Выкладка на сервер. Запускается GitHub Actions по SSH под пользователем
# deploy (см. .github/workflows/deploy.yml), вручную - так же:
#   echo "$GHCR_TOKEN" | ssh primediva 'bash /srv/primediva/_deploy/deploy/remote-deploy.sh staging ghcr.io/...:sha-abc USER'
#
# Аргументы: ОКРУЖЕНИЕ (staging|production) ОБРАЗ [ПОЛЬЗОВАТЕЛЬ_GHCR]
# Первая строка stdin - токен для чтения образа из GHCR (не сохраняется).
# Если образ уже загружен на сервер (docker load, выкладка вручную),
# токен не нужен.
#
# Что делает: обновляет Caddy, скачивает образ, перезапускает приложение,
# ждёт /healthz (миграции применяются при старте), чистит старые образы.

set -Eeuo pipefail

ENV_NAME=${1:?окружение: staging или production}
IMAGE=${2:?образ}
GHCR_USER=${3:-}
BASE=/srv/primediva
DEPLOY_DIR=$BASE/_deploy

case $ENV_NAME in staging | production) ;; *) echo "неизвестное окружение: $ENV_NAME" >&2; exit 1 ;; esac

log() { printf '\n==> %s\n' "$*"; }

# Токен читаем первым делом: команды docker ниже тоже читают stdin.
read -r GHCR_TOKEN || GHCR_TOKEN=''

[[ -f $BASE/$ENV_NAME/.env ]] || { echo "нет $BASE/$ENV_NAME/.env - см. infra/README.md" >&2; exit 1; }
[[ -f $BASE/caddy/.env ]] || { echo "нет $BASE/caddy/.env - см. infra/README.md" >&2; exit 1; }

log "Сеть web"
docker network inspect web >/dev/null 2>&1 || docker network create web >/dev/null

log "Caddy"
install -d -m 755 "$BASE/caddy/conf"
install -m 644 "$DEPLOY_DIR/caddy/compose.yml" "$BASE/caddy/compose.yml"
install -m 644 "$DEPLOY_DIR/caddy/Caddyfile" "$BASE/caddy/conf/Caddyfile"
cd "$BASE/caddy"
docker compose up -d --quiet-pull
# новый Caddyfile подхватывается без перерыва в работе (после старта
# контейнера Caddy нужно пару секунд, чтобы принять команду)
for i in $(seq 1 10); do
  if docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile 2>/dev/null; then
    break
  fi
  [[ $i -eq 10 ]] && { echo "Caddy не принял настройки:" >&2; docker compose logs --tail 40 caddy >&2; exit 1; }
  sleep 2
done

log "Образ $IMAGE"
if docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "    образ уже на сервере"
else
  [[ -n $GHCR_TOKEN && -n $GHCR_USER ]] || { echo "образа нет на сервере, а токена GHCR нет" >&2; exit 1; }
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin >/dev/null
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
  docker pull --quiet "$IMAGE"
  docker logout ghcr.io >/dev/null
fi

log "Приложение: $ENV_NAME"
cd "$BASE/$ENV_NAME"
compose() { docker compose -p "primediva-$ENV_NAME" --env-file .env --env-file release.env -f compose.yml "$@"; }

# Копия базы перед обновлением: новая версия может применить миграции.
# Хранятся 5 последних копий в $BASE/$ENV_NAME/backups (база маленькая).
if [[ -f release.env ]] && compose ps --status running --services 2>/dev/null | grep -qx postgres; then
  log "Копия базы перед обновлением"
  install -d -m 700 backups
  backup="backups/predeploy-$(date -u +%Y%m%d-%H%M%S).sql.gz"
  # переменные раскрываются внутри контейнера базы, а не здесь
  # shellcheck disable=SC2016
  compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' | gzip >"$backup.tmp"
  mv "$backup.tmp" "$backup"
  chmod 600 "$backup"
  echo "    $backup ($(du -h "$backup" | cut -f1))"
  # имена с датой: по алфавиту = по времени; оставляем 5 новых
  mapfile -t old_backups < <(printf '%s\n' backups/predeploy-*.sql.gz | sort -r | tail -n +6)
  if ((${#old_backups[@]})); then rm -f -- "${old_backups[@]}"; fi
fi

install -m 644 "$DEPLOY_DIR/compose/app.yml" compose.yml
printf 'IMAGE=%s\nENV_NAME=%s\n' "$IMAGE" "$ENV_NAME" >release.env
compose up -d --remove-orphans

log "Жду, пока приложение ответит (миграции применяются при запуске)"
for i in $(seq 1 60); do
  if compose exec -T app wget -qO- http://127.0.0.1:3000/healthz >/dev/null 2>&1; then
    echo "    готово за ~$((i * 3)) с"
    break
  fi
  if [[ $i -eq 60 ]]; then
    echo "приложение не ответило за 3 минуты, последние логи:" >&2
    compose logs --tail 80 app >&2
    exit 1
  fi
  sleep 3
done

log "Очистка старых образов (диск 30 ГБ)"
docker image prune -af >/dev/null
docker builder prune -af >/dev/null 2>&1 || true
df -h / | tail -1
