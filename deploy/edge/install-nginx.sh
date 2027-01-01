#!/usr/bin/env bash
# Usage: sudo ./install-nginx.sh SHA256 < generated-site.conf
set -Eeuo pipefail
umask 077
site=/etc/nginx/sites-available/nian-edge
link=/etc/nginx/sites-enabled/nian
[[ $# == 1 && $1 =~ ^[0-9a-fA-F]{64}$ ]] || { echo 'Expected a SHA256 argument' >&2; exit 1; }
exec 9>/run/lock/nian-edge-install.lock
flock -x 9
[[ -f $site && ! -L $site && -L $link && $(readlink -f -- "$link") == "$site" ]] || { echo 'Existing site or symlink is invalid' >&2; exit 1; }
stage=$(mktemp /etc/nginx/sites-available/.nian-edge-stage.XXXXXXXX)
body=$(mktemp /tmp/nian-edge-check.XXXXXXXX)
backup=''
changed=0
cleanup() {
  rc=$?
  trap - EXIT
  if (( rc != 0 && changed )); then
    echo 'Installation failed; restoring previous configuration' >&2
    if cp -p -- "$backup" "$stage" && mv -f -- "$stage" "$site"; then
      nginx -t || echo 'Restored configuration failed nginx -t' >&2
      systemctl reload nginx || echo 'Rollback reload failed; inspect nginx immediately' >&2
    else
      echo "Rollback failed; backup is $backup" >&2
    fi
  fi
  rm -f -- "$stage" "$body"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
cat > "$stage"
[[ -s $stage ]] || { echo 'Configuration is empty' >&2; exit 1; }
actual=$(sha256sum "$stage")
[[ ${actual%% *} == "${1,,}" ]] || { echo 'SHA256 mismatch' >&2; exit 1; }
grep -Eq '^[[:space:]]*listen[[:space:]]+80([[:space:];]|$)' "$stage"
grep -Eq '^[[:space:]]*listen[[:space:]]+443([[:space:];]|$)' "$stage"
grep -Eq '^[[:space:]]*server_name[[:space:]]+nian\.eccxai\.com[[:space:]]*;' "$stage"
backup=$(mktemp /etc/nginx/sites-available/.nian-edge-backup.XXXXXXXX)
cp -p -- "$site" "$backup"
chmod --reference="$site" "$stage"
chown --reference="$site" "$stage"
changed=1
mv -f -- "$stage" "$site"
nginx -t
systemctl reload nginx
# Reload signals the master asynchronously. Check a new connection after it starts workers.
sleep 1
ss -H -ltn 'sport = :80' | grep -q LISTEN
ss -H -ltn 'sport = :443' | grep -q LISTEN
check_url() {
  local code
  code=$(curl -q --noproxy '*' --silent --show-error --connect-timeout 5 --max-time 30 \
    --resolve nian.eccxai.com:443:127.0.0.1 --output "$body" --write-out '%{http_code}' "$1")
  [[ $code == 200 ]]
}
check_url https://nian.eccxai.com/
grep -Fq 'id="app"' "$body"
if grep -Fq 'id="nian-boot"' "$body"; then
  echo 'Unexpected boot data in anonymous shell' >&2
  exit 1
fi
check_url https://nian.eccxai.com/api/auth/status
grep -Eq '"authenticated"[[:space:]]*:[[:space:]]*false' "$body"
grep -Eq '"user"[[:space:]]*:[[:space:]]*null' "$body"
changed=0
echo "Installed successfully; previous configuration retained at $backup"
