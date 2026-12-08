#!/usr/bin/env bash
# PRIME DIVA - подготовка чистого сервера Ubuntu (TZ.md, раздел 5).
#
# Что делает:
#   - обновляет пакеты; ставит ufw, fail2ban, unattended-upgrades;
#   - swap-файл (2 ГБ) и vm.swappiness = 10;
#   - автообновления безопасности; если обновлению нужна перезагрузка -
#     перезагружает сервер в 04:30 по Москве;
#   - ограничивает журнал systemd (200 МБ);
#   - Docker Engine и docker compose из официального репозитория Docker,
#     ротация логов контейнеров (10 МБ x 3 файла на контейнер);
#   - пользователь deploy: вход только по ключу, группы sudo и docker;
#   - ufw: снаружи открыты только порты 22, 80, 443;
#   - fail2ban: бан адресов, подбирающих вход по SSH;
#   - с ключом --lock-ssh: вход по SSH только по ключу и только под deploy
#     (root и пароли запрещены).
#
# Повторный запуск безопасен: уже сделанное не ломается и не дублируется.
# Если SSH однажды закрыт (--lock-ssh), повторный запуск без ключа
# оставляет его закрытым.
#
# Как запускать - infra/README.md. Коротко:
#   1) новый сервер, под root:
#        ssh root@IP 'bash -s' < infra/bootstrap.sh
#   2) проверить вход под deploy:
#        ssh deploy@IP 'sudo -n true && docker ps'
#   3) только если шаг 2 прошёл - закрыть SSH:
#        ssh deploy@IP 'sudo bash -s -- --lock-ssh' < infra/bootstrap.sh
#
# Параметры (переменные окружения):
#   DEPLOY_SSH_KEYS  публичные ключи для deploy (по одному на строку).
#                    Если не заданы - берутся из /root/.ssh/authorized_keys
#                    (туда reg.ru кладёт ключ, выбранный при создании сервера).
#                    Ключи только добавляются, существующие не удаляются.
#   SWAP_SIZE_MB     размер swap-файла в МБ, по умолчанию 2048.

set -Eeuo pipefail

readonly DEPLOY_USER="deploy"
readonly SWAP_SIZE_MB="${SWAP_SIZE_MB:-2048}"
# Время в UTC (часовой пояс сервера). 01:30 UTC = 04:30 по Москве.
readonly REBOOT_TIME_UTC="01:30"
# Отпечаток ключа, которым Docker подписывает свой репозиторий
# (https://docs.docker.com/engine/install/ubuntu/).
readonly DOCKER_GPG_FINGERPRINT="9DC858229FC7DD38854AE2D88D81803C0EBFCD88"
readonly SSHD_DROPIN="/etc/ssh/sshd_config.d/00-primediva.conf"
# Файлы образа reg.ru, которые включают вход по паролю (в т. ч. для root).
readonly SSHD_IMAGE_FILES=(
  /etc/ssh/sshd_config.d/50-cloud-init.conf
  /etc/ssh/sshd_config.d/99-qemu.conf
)
readonly MARK="Управляется infra/bootstrap.sh (репозиторий primediva). На сервере не править."

# Устанавливается write_file: 1 - файл изменён, 0 - уже был таким.
CHANGED=0

log() { printf '\n==> %s\n' "$*"; }
die() { printf '\nОШИБКА: %s\n' "$*" >&2; exit 1; }
on_error() {
  local rc=$?
  printf '\nОШИБКА: команда на строке %s завершилась с кодом %s\n' "$1" "$rc" >&2
}
trap 'on_error $LINENO' ERR

usage() {
  cat <<'EOF'
Подготовка сервера PRIME DIVA (подробно - infra/README.md).
  bootstrap.sh             всё, кроме закрытия SSH (повторный запуск безопасен)
  bootstrap.sh --lock-ssh  закрыть SSH: только ключи, только deploy
EOF
}

# write_file ПУТЬ ПРАВА < содержимое
# Записывает файл, только если содержимое отличается. Результат - в CHANGED.
write_file() {
  local path=$1 mode=$2 tmp
  tmp=$(mktemp)
  cat >"$tmp"
  if [[ -f $path ]] && cmp -s "$tmp" "$path"; then
    CHANGED=0
    rm -f "$tmp"
    return 0
  fi
  install -D -m "$mode" -o root -g root "$tmp" "$path"
  rm -f "$tmp"
  CHANGED=1
  echo "    записан $path"
}

apt_get() {
  apt-get -y -q \
    -o Dpkg::Options::=--force-confdef \
    -o Dpkg::Options::=--force-confold \
    "$@"
}

preflight() {
  [[ $EUID -eq 0 ]] || die "запускать под root или через sudo"
  # shellcheck source=/dev/null
  . /etc/os-release
  [[ ${ID:-} == ubuntu ]] || die "скрипт рассчитан на Ubuntu, а здесь ${PRETTY_NAME:-неизвестная система}"
  export DEBIAN_FRONTEND=noninteractive
  # needrestart: только перечислить службы для перезапуска, не перезапускать
  # их самому (чтобы повторный запуск не трогал работающий сайт).
  export NEEDRESTART_MODE=l
}

install_packages() {
  log "Обновление системы и базовые пакеты"
  apt_get update
  # full-upgrade, а не upgrade: иначе новое ядро с исправлениями
  # безопасности откладывается ("kept back").
  apt_get full-upgrade
  apt_get install ufw fail2ban unattended-upgrades ca-certificates curl gnupg
}

setup_swap() {
  log "Swap-файл ${SWAP_SIZE_MB} МБ"
  if swapon --show=NAME --noheadings | grep -qx /swapfile; then
    echo "    /swapfile уже подключён"
  else
    if [[ ! -f /swapfile ]]; then
      fallocate -l "${SWAP_SIZE_MB}M" /swapfile \
        || dd if=/dev/zero of=/swapfile bs=1M count="$SWAP_SIZE_MB" status=none
      chmod 600 /swapfile
      mkswap /swapfile
    fi
    swapon /swapfile
  fi
  if ! grep -qE '^/swapfile[[:space:]]' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >>/etc/fstab
  fi

  write_file /etc/sysctl.d/90-primediva.conf 644 <<EOF
# $MARK
# Swap - запас на крайний случай: использовать, только когда память почти кончилась.
vm.swappiness = 10
EOF
  if ((CHANGED)); then sysctl -q -p /etc/sysctl.d/90-primediva.conf; fi
}

setup_auto_updates() {
  log "Автообновления безопасности"
  # Свой файл, а не правка стандартных: apt читает файлы по алфавиту,
  # и значения из 52-... перекрывают 20auto-upgrades и 50unattended-upgrades.
  write_file /etc/apt/apt.conf.d/52primediva-auto-upgrades 644 <<EOF
// $MARK
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";

Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-New-Unused-Dependencies "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";

// Обновления ядра и библиотек начинают действовать только после перезагрузки.
// Перезагрузка - только когда она нужна, ночью, сайт недоступен ~1 минуту.
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-WithUsers "true";
Unattended-Upgrade::Automatic-Reboot-Time "$REBOOT_TIME_UTC";
EOF
  systemctl enable --now unattended-upgrades.service apt-daily.timer apt-daily-upgrade.timer >/dev/null
}

setup_journald() {
  log "Ограничение журнала systemd"
  write_file /etc/systemd/journald.conf.d/90-primediva.conf 644 <<EOF
# $MARK
# Диск маленький (30 ГБ): журнал не больше 200 МБ.
[Journal]
SystemMaxUse=200M
EOF
  if ((CHANGED)); then systemctl restart systemd-journald; fi
}

setup_docker() {
  log "Docker Engine и docker compose"
  local tmp gnupg_home fpr arch suite
  tmp=$(mktemp)
  gnupg_home=$(mktemp -d)
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o "$tmp"
  fpr=$(GNUPGHOME=$gnupg_home gpg --show-keys --with-colons "$tmp" 2>/dev/null \
    | awk -F: '$1 == "fpr" { print $10; exit }')
  rm -rf "$gnupg_home"
  [[ $fpr == "$DOCKER_GPG_FINGERPRINT" ]] \
    || die "отпечаток ключа репозитория Docker не совпал (получен '$fpr'), установка остановлена"
  install -D -m 644 -o root -g root "$tmp" /etc/apt/keyrings/docker.asc
  rm -f "$tmp"

  arch=$(dpkg --print-architecture)
  suite=${UBUNTU_CODENAME:-$VERSION_CODENAME}
  write_file /etc/apt/sources.list.d/docker.sources 644 <<EOF
# $MARK
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $suite
Components: stable
Architectures: $arch
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  if ((CHANGED)) || ! dpkg -s docker-ce >/dev/null 2>&1; then
    apt_get update
  fi
  # Образы на сервере не собираем (сборка - в GitHub Actions), только запускаем.
  apt_get install docker-ce docker-ce-cli containerd.io docker-compose-plugin

  # Ротация логов контейнеров: не больше 3 файлов по 10 МБ на контейнер.
  # live-restore: контейнеры не останавливаются при обновлении самого Docker.
  write_file /etc/docker/daemon.json 644 <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "live-restore": true
}
EOF
  systemctl enable --now containerd.service docker.service >/dev/null
  if ((CHANGED)); then systemctl restart docker.service; fi
}

setup_deploy_user() {
  log "Пользователь $DEPLOY_USER"
  if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
    # Без пароля: вход только по ключу.
    useradd --create-home --shell /bin/bash "$DEPLOY_USER"
  fi
  # docker - чтобы запускать контейнеры; sudo - для обслуживания сервера,
  # так как вход под root по SSH будет закрыт.
  usermod -aG sudo,docker "$DEPLOY_USER"

  local sudoers="/etc/sudoers.d/90-$DEPLOY_USER" tmp
  tmp=$(mktemp)
  cat >"$tmp" <<EOF
# $MARK
# У $DEPLOY_USER нет пароля (вход только по ключу), поэтому sudo без пароля.
$DEPLOY_USER ALL=(ALL) NOPASSWD:ALL
EOF
  visudo -cqf "$tmp" || die "ошибка в правиле sudo"
  install -m 440 -o root -g root "$tmp" "$sudoers"
  rm -f "$tmp"

  local home ssh_dir auth keys line blob added=0
  local key_re='^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) [A-Za-z0-9+/=]+'
  home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
  ssh_dir="$home/.ssh"
  auth="$ssh_dir/authorized_keys"
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$ssh_dir"
  touch "$auth"

  keys=${DEPLOY_SSH_KEYS:-}
  if [[ -z $keys && -s /root/.ssh/authorized_keys ]]; then
    keys=$(cat /root/.ssh/authorized_keys)
  fi
  # Строки с опциями (command=..., no-pty и т. п.) не копируем - только чистые ключи.
  while IFS= read -r line; do
    [[ $line =~ $key_re ]] || continue
    blob=$(awk '{ print $2 }' <<<"$line")
    if ! grep -qF -- "$blob" "$auth"; then
      printf '%s\n' "$line" >>"$auth"
      added=$((added + 1))
    fi
  done <<<"$keys"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$auth"
  chmod 600 "$auth"

  echo "    добавлено ключей: $added; ключи $DEPLOY_USER:"
  ssh-keygen -lf "$auth" 2>/dev/null | sed 's/^/      /' \
    || die "у $DEPLOY_USER нет ни одного ключа: передайте его в DEPLOY_SSH_KEYS"
}

setup_app_dirs() {
  log "Папки сайта /srv/primediva"
  # caddy, production, staging - настройки и .env окружений (infra/README.md);
  # _deploy - файлы, которые присылает выкладка из GitHub Actions.
  local dir
  for dir in /srv/primediva /srv/primediva/caddy /srv/primediva/production /srv/primediva/staging; do
    install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$dir"
  done
}

setup_firewall() {
  log "Брандмауэр ufw: открыты 22, 80, 443"
  # Сначала разрешаем SSH и только потом включаем ufw - иначе потеряем доступ.
  ufw allow 22/tcp comment 'SSH' >/dev/null
  ufw allow 80/tcp comment 'HTTP' >/dev/null
  ufw allow 443/tcp comment 'HTTPS' >/dev/null
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw --force enable >/dev/null
  ufw status verbose | sed 's/^/    /'
}

setup_fail2ban() {
  log "fail2ban: защита SSH от подбора"
  # .local читается после defaults-debian.conf и перекрывает его.
  # В OpenSSH 10 сообщения о входе пишет процесс sshd-session.
  write_file /etc/fail2ban/jail.d/90-primediva.local 644 <<EOF
# $MARK
[sshd]
enabled = true
backend = systemd
journalmatch = _SYSTEMD_UNIT=ssh.service + _COMM=sshd + _COMM=sshd-session
mode = aggressive
maxretry = 5
findtime = 10m
bantime = 1h
bantime.increment = true
bantime.maxtime = 1w
EOF
  systemctl enable --now fail2ban.service >/dev/null
  if ((CHANGED)); then systemctl restart fail2ban.service; fi
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if fail2ban-client ping >/dev/null 2>&1; then break; fi
    sleep 1
  done
  fail2ban-client status sshd | sed 's/^/    /'
}

# Проверяет действующие настройки sshd для пользователя: вход root и пароли запрещены.
sshd_effective_ok() {
  local user=$1 cfg
  cfg=$(sshd -T -C "user=$user,host=check.invalid,addr=192.0.2.1") || return 1
  grep -qx 'permitrootlogin no' <<<"$cfg" \
    && grep -qx 'passwordauthentication no' <<<"$cfg" \
    && grep -qx 'kbdinteractiveauthentication no' <<<"$cfg" \
    && grep -qx 'authenticationmethods publickey' <<<"$cfg"
}

lock_ssh() {
  log "SSH: вход только по ключу и только под $DEPLOY_USER"
  local auth f
  # Защита от потери доступа к серверу.
  id "$DEPLOY_USER" >/dev/null 2>&1 \
    || die "пользователя $DEPLOY_USER нет - сначала запустите скрипт без --lock-ssh"
  auth="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)/.ssh/authorized_keys"
  ssh-keygen -lf "$auth" >/dev/null 2>&1 \
    || die "у $DEPLOY_USER нет ключей - закрывать SSH нельзя, потеряем доступ"

  write_file "$SSHD_DROPIN" 644 <<EOF
# $MARK
#
# sshd берёт ПЕРВОЕ встреченное значение каждого параметра. Этот файл
# читается раньше остальных в sshd_config.d (имя начинается с 00-),
# поэтому его настройки главнее.
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
PermitEmptyPasswords no
AllowUsers $DEPLOY_USER
X11Forwarding no

# Блоки Match перекрывают общие настройки. В образе reg.ru есть блок
# "Match User root" с входом root по паролю (99-qemu.conf). Среди
# подошедших блоков Match тоже действует первое значение, а этот блок
# стоит первым - поэтому он главнее, даже если провайдер вернёт свой файл.
Match all
    PermitRootLogin no
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    AuthenticationMethods publickey
EOF

  # Файлы образа, включающие вход по паролю, выключаем переименованием
  # (вернуть - убрать суффикс). sshd читает только *.conf.
  for f in "${SSHD_IMAGE_FILES[@]}"; do
    if [[ -f $f ]]; then
      mv -f "$f" "$f.disabled-by-primediva"
      echo "    выключен $f"
    fi
  done

  # cloud-init не должен снова включать пароли (95_enable_ssh_pwauth.cfg от reg.ru).
  if [[ -d /etc/cloud/cloud.cfg.d ]]; then
    write_file /etc/cloud/cloud.cfg.d/99_primediva.cfg 644 <<EOF
# $MARK
ssh_pwauth: false
EOF
  fi

  install -d -m 755 /run/sshd
  if ! sshd -t || ! sshd_effective_ok root || ! sshd_effective_ok "$DEPLOY_USER"; then
    rm -f "$SSHD_DROPIN"
    for f in "${SSHD_IMAGE_FILES[@]}"; do
      if [[ -f $f.disabled-by-primediva ]]; then mv -f "$f.disabled-by-primediva" "$f"; fi
    done
    die "проверка настроек sshd не прошла - изменения SSH откачены, sshd не перезагружался"
  fi

  if systemctl is-active --quiet ssh.service; then
    systemctl reload ssh.service
  fi
  echo "    root: $(sshd -T -C user=root,host=check.invalid,addr=192.0.2.1 | grep -E '^(permitrootlogin|passwordauthentication) ' | tr '\n' ' ')"
}

summary() {
  log "Итог"
  echo "    $(docker --version 2>/dev/null || echo 'Docker не установлен')"
  echo "    $(docker compose version 2>/dev/null || echo 'docker compose не установлен')"
  echo "    swap: $(swapon --show=NAME,SIZE --noheadings | tr -s ' ' | tr '\n' ' ')"
  echo "    ufw: $(ufw status | head -1)"
  if [[ -f $SSHD_DROPIN ]]; then
    echo "    SSH закрыт: только ключи, только $DEPLOY_USER"
  else
    echo "    SSH ещё НЕ закрыт. Проверьте вход под $DEPLOY_USER и запустите скрипт с --lock-ssh"
  fi
  if [[ -f /var/run/reboot-required ]]; then
    echo "    Нужна перезагрузка (обновилось ядро или системные библиотеки): sudo reboot"
  fi
}

main() {
  local lock=0
  case ${1:-} in
    "") ;;
    --lock-ssh) lock=1 ;;
    -h | --help) usage; return 0 ;;
    *) die "неизвестный параметр: $1 (есть только --lock-ssh)" ;;
  esac

  preflight
  if ((lock)); then
    lock_ssh
    summary
    return 0
  fi

  install_packages
  setup_swap
  setup_auto_updates
  setup_journald
  setup_docker
  setup_deploy_user
  setup_app_dirs
  setup_firewall
  setup_fail2ban
  # SSH уже закрывали раньше - поддерживаем закрытым (и чиним, если образ
  # провайдера вернул свои файлы).
  if [[ -f $SSHD_DROPIN ]]; then lock_ssh; fi
  summary
}

# Вся логика внутри main, а stdin отключён: так скрипт можно безопасно
# передавать через "ssh ... 'bash -s' < infra/bootstrap.sh" - команды
# внутри не "съедят" остаток скрипта из stdin.
main "$@" </dev/null
