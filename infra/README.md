# Сервер PRIME DIVA

Здесь описано всё, что настроено на сервере, и как поднять такой же сервер
с нуля. Сервер правится только через этот репозиторий: на сервере код
и настройки руками не меняют (см. `CLAUDE.md`).

Главный файл - [`bootstrap.sh`](bootstrap.sh). Он сам делает всё, что описано
ниже, и его можно запускать повторно: уже сделанное не ломается и не дублируется.

## Что настроено

| Что | Как | Файл на сервере |
|---|---|---|
| Система | Ubuntu 26.04 LTS, VPS reg.ru: 2 vCPU, 4 ГБ RAM, 30 ГБ диска. Часовой пояс UTC | - |
| Вход по SSH | Только по ключу и только под пользователем `deploy`. Root по SSH не пускают, пароли не принимаются ни у кого | `/etc/ssh/sshd_config.d/00-primediva.conf` |
| Пользователь `deploy` | Пароля нет, вход по ключу. Группы `docker` (запуск контейнеров) и `sudo` (обслуживание сервера; без пароля, потому что пароля нет) | `/home/deploy/.ssh/authorized_keys`, `/etc/sudoers.d/90-deploy` |
| Брандмауэр ufw | Снаружи открыты только 22 (SSH), 80 (HTTP), 443 (HTTPS) | `ufw status` |
| fail2ban | 5 неудачных попыток входа по SSH за 10 минут - бан адреса на 1 час; повторно - дольше, до недели | `/etc/fail2ban/jail.d/90-primediva.local` |
| Автообновления | Обновления безопасности Ubuntu ставятся сами каждый день. Если для них нужна перезагрузка - сервер перезагружается в 04:30 по Москве (01:30 UTC), сайт недоступен около минуты | `/etc/apt/apt.conf.d/52primediva-auto-upgrades` |
| Swap | Файл 2 ГБ, используется только при нехватке памяти (`vm.swappiness = 10`): 4 ГБ памяти делят production и staging | `/swapfile`, `/etc/sysctl.d/90-primediva.conf` |
| Журнал systemd | Не больше 200 МБ (диск маленький) | `/etc/systemd/journald.conf.d/90-primediva.conf` |
| Docker | Docker Engine и `docker compose` из официального репозитория Docker. Логи контейнеров: не больше 3 файлов по 10 МБ на контейнер. `live-restore`: контейнеры продолжают работать, пока обновляется сам Docker | `/etc/docker/daemon.json` |

Чего здесь пока нет: регулярные бэкапы базы и медиа, хранилище фото в S3 (следующие шаги).
Есть только копия базы перед каждой выкладкой (см. «Как идёт деплой»).

## Выкладка сайта

Сайт работает в Docker на этом же сервере. Образ собирается в GitHub Actions
(на сервере ничего не собирается - диск маленький) и хранится в GitHub
Container Registry: `ghcr.io/precedenta/primediva:sha-<коммит>`.

| Что | Где | Файлы в репозитории |
|---|---|---|
| Caddy: HTTPS (сертификаты Let's Encrypt сам получает и продлевает), `www` → основной адрес, пароль на staging, заглушка «Скоро открытие», пока production не запущен | `/srv/primediva/caddy` | `infra/caddy/` |
| production: `primediva.ru` | `/srv/primediva/production` | `infra/compose/app.yml` |
| staging: `staging.primediva.ru` - закрыт паролем и от поисковиков, демо-данные заливаются сами в пустую базу | `/srv/primediva/staging` | `infra/compose/app.yml` |

В каждой папке окружения: `.env` (секреты, права 600, только на сервере),
`compose.yml` и `release.env` (какой образ сейчас запущен) - их кладёт скрипт
деплоя. Контейнеры: приложение и PostgreSQL 17; Caddy общий, связан
с приложениями через docker-сеть `web`. Наружу открыты только 80 и 443 у Caddy.

**Переменные в `.env`** (значения - только на сервере):

- `caddy/.env`: `PROD_HOSTS`, `WWW_HOSTS`, `PROD_REDIRECT_TO`, `STAGING_HOSTS`,
  `STAGING_USER`, `STAGING_PASSWORD_HASH` (пароль staging хранится только
  как хеш; сменить: `docker run --rm caddy:2-alpine caddy hash-password`).
- `production/.env`, `staging/.env`: `SERVER_URL`, `PAYLOAD_SECRET`,
  `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URI`,
  `APP_MEM_LIMIT`, `DB_MEM_LIMIT`, `SITE_NOINDEX=true` (закрыт от поисковиков;
  на production - до наполнения сайта, см. «Поисковики»); только на staging -
  `SEED_ON_START=true` (демо-материалы в пустую базу).

**Лимиты памяти**: приложение production 768 МБ, staging 640 МБ;
PostgreSQL 256 МБ (staging 192 МБ); Caddy 128 МБ.

### Поисковики

Пока сайт наполняется, production закрыт от поисковиков так же, как staging:
при `SITE_NOINDEX=true` на каждой странице стоит
`<meta name="robots" content="noindex, nofollow">`, а `/robots.txt`
запрещает обход всего сайта (`Disallow: /`). Staging дополнительно закрыт
паролем и заголовком `X-Robots-Tag` в Caddy.

**Перед открытием**: удалить в админке демо-материалы (номер «Декабрь 2026»,
шесть материалов, персоны, бренд, страницу «О журнале» с демо-текстом);
подключить карту сайта и Яндекс Метрику.

**Как открыть production роботам** (по решению владельца):

```bash
ssh primediva "sed -i '/SITE_NOINDEX/d' /srv/primediva/production/.env"
ssh primediva 'cd /srv/primediva/production && docker compose -p primediva-production --env-file .env --env-file release.env -f compose.yml up -d --force-recreate app'
curl -s https://primediva.ru/robots.txt   # не должно быть «Disallow: /»
```

Записать это в «Журнал изменений» ниже.

### Как идёт деплой

1. Push в `main` - production, push в ветку `staging` - staging
   (`.github/workflows/deploy.yml`).
2. GitHub Actions собирает образ и по SSH (ключ `github-actions-deploy`
   у пользователя `deploy`) запускает `infra/deploy/remote-deploy.sh`.
3. Скрипт обновляет Caddy, скачивает образ, **делает копию базы**
   (`/srv/primediva/<окружение>/backups/predeploy-*.sql.gz`, хранятся 5 последних,
   права 600), перезапускает контейнеры, ждёт ответа `/healthz` (миграции базы
   применяются при запуске приложения) и удаляет неиспользуемые образы.
   Если копия не получилась, выкладка останавливается до перезапуска.

Вернуть базу из копии (только с согласия владельца, приложение остановить):

```bash
cd /srv/primediva/production
docker compose -p primediva-production --env-file .env --env-file release.env -f compose.yml stop app
gunzip -c backups/predeploy-<дата>.sql.gz | docker compose -p primediva-production --env-file .env \
  --env-file release.env -f compose.yml exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

(перед этим базу нужно очистить или пересоздать - восстановление поверх существующих таблиц даст ошибки).

Для этого в настройках репозитория (Settings → Secrets and variables →
Actions) нужны секреты `DEPLOY_SSH_KEY` (закрытый ключ), `DEPLOY_HOST`
(`195.209.188.219`) и `DEPLOY_KNOWN_HOSTS` (`ssh-keyscan 195.209.188.219`).
**Пока секретов нет**, CI собирает образ и сохраняет его как артефакт `image`
у запуска, а выкладка делается вручную:

```bash
gh run download <номер запуска deploy> -n image -D /tmp/primediva-image
tar -czf - -C infra compose caddy deploy | ssh primediva \
  'rm -rf /srv/primediva/_deploy && mkdir -p /srv/primediva/_deploy && tar -xzf - -C /srv/primediva/_deploy'
ssh primediva 'gunzip -c | docker load' < /tmp/primediva-image/image.tar.gz
ssh primediva 'bash /srv/primediva/_deploy/deploy/remote-deploy.sh staging ghcr.io/precedenta/primediva:sha-<коммит> </dev/null'
```

### Полезные команды

```bash
ssh primediva 'docker ps'                                  # что запущено
ssh primediva 'docker logs --tail 100 primediva-staging-app-1'
ssh primediva 'docker stats --no-stream'                   # память
```

## Как поднять сервер с нуля

Нужно: новый VPS с Ubuntu 26.04 (подойдёт и 24.04), при создании в панели
reg.ru выбран SSH-ключ - тогда root пускает по этому ключу.

1. На ноутбуке добавить запись в `~/.ssh/config` (вместо `IP` - адрес сервера
   из панели reg.ru):

   ```
   Host primediva
       HostName IP
       User deploy
       IdentityFile ~/.ssh/id_ed25519_primediva
       IdentitiesOnly yes
   ```

2. Из папки репозитория запустить скрипт под root (5-10 минут):

   ```bash
   ssh -i ~/.ssh/id_ed25519_primediva root@IP 'bash -s' < infra/bootstrap.sh
   ```

   Скрипт создаст `deploy` и даст ему тот же ключ, что у root. Другой ключ
   можно передать явно: `ssh root@IP "DEPLOY_SSH_KEYS='ssh-ed25519 AAAA...' bash -s" < infra/bootstrap.sh`.

3. **Проверить вход под `deploy`** - без этого не идти дальше:

   ```bash
   ssh primediva 'whoami && sudo -n true && docker ps && echo OK'
   ```

   Должно напечатать `deploy`, пустой список контейнеров и `OK`.

4. Только после успешного шага 3 закрыть SSH (root и пароли):

   ```bash
   ssh primediva 'sudo bash -s -- --lock-ssh' < infra/bootstrap.sh
   ```

5. Если скрипт в конце написал «Нужна перезагрузка» - перезагрузить:
   `ssh primediva 'sudo reboot'`, через минуту проверить `ssh primediva`.

## Как менять настройку сервера

1. Изменить `infra/bootstrap.sh` (и этот файл) через pull request.
2. После слияния применить на сервере:

   ```bash
   ssh primediva 'sudo bash -s' < infra/bootstrap.sh
   ```

3. Записать запуск в «Журнал изменений» ниже.

Повторный запуск обновляет все пакеты системы, включая Docker. Работающие
контейнеры при этом не останавливаются (`live-restore`).

**Добавить ключ для `deploy`** (например, для деплоя из GitHub Actions на шаге 5).
Ключи только добавляются, существующие не удаляются:

```bash
ssh primediva "sudo DEPLOY_SSH_KEYS='ssh-ed25519 AAAA... github-actions' bash -s" < infra/bootstrap.sh
```

## Важно знать

- **Docker обходит ufw.** Порт, опубликованный в docker compose (`ports:`),
  открыт в интернет, даже если ufw его не разрешает. Публиковать наружу только
  80 и 443 у Caddy. У PostgreSQL `ports:` не должно быть (или только
  `127.0.0.1:...`).
- **Почему SSH настроен именно так.** В образе reg.ru было два файла, включавших
  вход по паролю: `50-cloud-init.conf` (для всех) и `99-qemu.conf` (блок
  `Match User root` - root по паролю; поэтому `sshd -T` без параметров
  показывал `prohibit-password`, а пароль на деле принимался). Скрипт выключает
  их переименованием в `*.disabled-by-primediva` и кладёт свой
  `00-primediva.conf`, который читается первым и поэтому главнее (sshd берёт
  первое встреченное значение). В нём есть и блок `Match all` - он перекрывает
  чужие блоки `Match`, даже если провайдер вернёт свой файл. cloud-init
  не включит пароли снова: `/etc/cloud/cloud.cfg.d/99_primediva.cfg`.
- **Проверять настройки SSH** нужно с указанием пользователя, иначе блоки
  `Match` не учитываются:
  `sudo sshd -T -C user=root,host=x,addr=192.0.2.1 | grep -E 'permitrootlogin|passwordauth'`.
- **Если ключ потерян** - вход только через консоль в панели reg.ru (там
  работает пароль root; по SSH он не работает). Пароль root можно сбросить
  в той же панели.
- **Если fail2ban забанил ваш адрес** (5 ошибок входа подряд) - подождать час
  или из консоли reg.ru: `fail2ban-client set sshd unbanip ВАШ_IP`.
- `sudo` в Ubuntu 26.04 - это sudo-rs (новая реализация). Правило в
  `/etc/sudoers.d/90-deploy` он читает как обычно.
- **Память.** 4 ГБ RAM на production и staging вместе: у каждого контейнера
  лимит памяти (см. «Выкладка сайта»).

## Журнал изменений сервера

| Дата | Что сделано | Кто |
|---|---|---|
| 09.12.2026 | Первичная настройка: `bootstrap.sh` под root, повторный запуск через `sudo` под `deploy` (проверка повторного запуска), вход под `deploy` проверен, затем `--lock-ssh`. Выключены файлы образа `50-cloud-init.conf` и `99-qemu.conf`. Перезагрузка для нового ядра 7.0.0-48, после неё всё поднялось само | Claude Code (шаг 2 по поручению владельца) |
| 09.12.2026 | Подготовка к выкладке: ключ `github-actions-deploy` добавлен пользователю `deploy`; созданы папки `/srv/primediva/{caddy,production,staging}` и файлы `.env` со сгенерированными секретами (права 600); создана docker-сеть `web` | Claude Code (шаг 5 по поручению владельца) |
| 09.12.2026 | Первая выкладка staging вручную (секретов для автодеплоя ещё нет): образ из артефакта CI загружен через `docker load`, запущен `remote-deploy.sh staging`. Поднялись Caddy (HTTPS для `primediva.ru`, `www`, `staging`), приложение и PostgreSQL staging, демо-данные залиты. Production пока не запущен - на `primediva.ru` заглушка | Claude Code (по поручению владельца) |
| 09.12.2026 | Staging: по просьбе владельца создан первый администратор `admin@primediva.ru` (форма первого пользователя Payload, запрос через сайт - не команда на сервере) | Claude Code |
| 09.12.2026 | Запуск production по решению владельца, в том же виде, что staging. В `production/.env` добавлены `SITE_NOINDEX=true` (закрыт от поисковиков до наполнения) и на один запуск `SEED_ON_START=true` (демо-материалы); копия прежнего файла - `production/.env.bak-202612090740`. Образ `sha-f86ff9d3918b` из main загружен вручную, запущен `remote-deploy.sh production`; миграции и демо-материалы применились. Сразу после этого `SEED_ON_START` убран из `.env`, чтобы демо не вернулось после удаления. Администратора production владелец создаёт сам на `/admin` | Claude Code |
| 09.12.2026 | Выкладка коннектора для чатов (PR #6), образ `sha-ceb8463d0031` загружен вручную: сначала staging, затем production. `remote-deploy.sh` теперь сам делает копию базы перед обновлением - сделаны `staging/backups/predeploy-20261209-125138.sql.gz` и `production/backups/predeploy-20261209-125336.sql.gz`. Миграция `20261209_092603_connector` (только новые таблицы и столбцы) применилась на обоих. Проверено снаружи: страницы 200, `/mcp` без ключа - 401 с адресом описания. На staging чаты подключиться не могут: общий пароль staging занимает тот же заголовок `Authorization`, что и ключ чата | Claude Code (по поручению владельца) |
| 20.12.2026 | Выкладка PR #8-#13 (коннектор: фото из чата, проверка черновика и ссылка на 24 часа, версии и расписание, своя вёрстка; ChatGPT - `offline_access`) по поручению владельца. Секретов автовыкладки в GitHub по-прежнему нет, поэтому образы загружены вручную по разделу «Выкладка вручную»: сначала staging - образ `sha-68c3d7039218` (то же содержимое до слияния), затем production - `sha-a933b10e236d` из main. Копии базы: `staging/backups/predeploy-20261220-090032.sql.gz`, `production/backups/predeploy-20261220-091123.sql.gz`. Миграции `20261219_232037_media_source` и `20261220_082234_custom_layout` (только новые столбцы) применились на обоих. Проверено снаружи: страницы 200, `/mcp` без ключа - 401, в описании входа `content` и `offline_access`, плохая ссылка предпросмотра - 410. Память: приложение production ~100 МБ из 768 | Claude Code (по поручению владельца) |
