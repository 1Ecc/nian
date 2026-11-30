#!/bin/bash
# 把小念 Nian 装成这台 Mac 上的常驻服务（当前用户的 LaunchAgent）：登录后自动启动，崩了自动拉起。
#   scripts/service.sh install    安装并启动
#   scripts/service.sh restart    重启（改了代码或 .env 之后）
#   scripts/service.sh status     看是否在跑
#   scripts/service.sh logs       看最近的日志
#   scripts/service.sh uninstall  停掉并卸载
set -euo pipefail

LABEL="com.nian.server"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_DIR="$ROOT/data/logs"
DOMAIN="gui/$(id -u)"

case "${1:-status}" in
  install)
    NODE="$(command -v node)" || { echo "找不到 node，先装 Node.js 24"; exit 1; }
    mkdir -p "$LOG_DIR" "$(dirname "$PLIST")"
    cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$NODE</string><string>server/index.js</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG_DIR/server.log</string>
  <key>StandardErrorPath</key><string>$LOG_DIR/server.log</string>
</dict>
</plist>
PLIST_EOF
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "已安装并启动。日志：$LOG_DIR/server.log"
    ;;
  restart)
    launchctl kickstart -k "$DOMAIN/$LABEL"
    echo "已重启"
    ;;
  status)
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
      launchctl print "$DOMAIN/$LABEL" | grep -E '^\s*(state|pid|last exit code) ' || true
    else
      echo "没有安装"
    fi
    ;;
  logs)
    tail -n "${2:-40}" "$LOG_DIR/server.log"
    ;;
  uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "已卸载"
    ;;
  *)
    echo "用法：scripts/service.sh install|restart|status|logs|uninstall"; exit 1
    ;;
esac
