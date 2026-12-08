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

Чего здесь пока нет (появится на шаге 5): docker compose проекта, Caddy с HTTPS,
staging, деплой из GitHub Actions, бэкапы.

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
- **Память.** 4 ГБ RAM на production и staging вместе: каждому контейнеру
  в docker compose задаётся лимит памяти (шаг 5).

## Журнал изменений сервера

| Дата | Что сделано | Кто |
|---|---|---|
| 09.12.2026 | Первичная настройка: `bootstrap.sh` под root, повторный запуск через `sudo` под `deploy` (проверка повторного запуска), вход под `deploy` проверен, затем `--lock-ssh`. Выключены файлы образа `50-cloud-init.conf` и `99-qemu.conf`. Перезагрузка для нового ядра 7.0.0-48, после неё всё поднялось само | Claude Code (шаг 2 по поручению владельца) |
