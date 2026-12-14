#!/bin/sh
# 下载 gitleaks 到 tools/bin/（不入库，可随时重装）
# 用法：bash tools/setup-gitleaks.sh
set -e

VERSION='8.30.1'
DEST='tools/bin'

ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$ROOT"

mkdir -p "$DEST"

# 已存在则跳过
if [ -x "$DEST/gitleaks.exe" ] || [ -x "$DEST/gitleaks" ]; then
  echo "gitleaks 已存在：$DEST"
  "$DEST/gitleaks.exe" version 2>/dev/null || "$DEST/gitleaks" version
  exit 0
fi

OS=$(uname -s)
ARCH=$(uname -m)

case "$OS" in
  MINGW*|MSYS*|CYGWIN*)
    ASSET="gitleaks_${VERSION}_windows_x64.zip"
    ;;
  Darwin)
    if [ "$ARCH" = "arm64" ]; then
      ASSET="gitleaks_${VERSION}_darwin_arm64.tar.gz"
    else
      ASSET="gitleaks_${VERSION}_darwin_x64.tar.gz"
    fi
    ;;
  Linux)
    if [ "$ARCH" = "aarch64" ]; then
      ASSET="gitleaks_${VERSION}_linux_arm64.tar.gz"
    else
      ASSET="gitleaks_${VERSION}_linux_x64.tar.gz"
    fi
    ;;
  *)
    echo "未识别的系统：$OS，请手动从 GitHub Releases 下载 gitleaks"
    exit 1
    ;;
esac

URL="https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}/${ASSET}"
TMP=$(mktemp -d)

echo "下载 $ASSET ..."
if command -v curl >/dev/null 2>&1; then
  curl -fL --progress-bar -o "$TMP/$ASSET" "$URL"
else
  wget -q --show-progress -O "$TMP/$ASSET" "$URL"
fi

case "$ASSET" in
  *.zip)   unzip -o -q "$TMP/$ASSET" -d "$DEST" ;;
  *.tar.gz) tar -xzf "$TMP/$ASSET" -C "$DEST" ;;
esac

rm -rf "$TMP"
chmod +x "$DEST/gitleaks"* 2>/dev/null || true

echo "安装完成："
"$DEST/gitleaks.exe" version 2>/dev/null || "$DEST/gitleaks" version

echo ""
echo "下一步（若尚未启用 hook）："
echo "  git config core.hooksPath tools/githooks"
