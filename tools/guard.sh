#!/bin/sh
# ============================================================
# 精灵物语 · 手动敏感信息全量检查
# ============================================================
# 用法：
#   npm run guard            扫当前工作区（所有文件）
#   npm run guard:history    扫全部提交历史（含已删除文件）
#   npm run guard:staged     只扫暂存区（等同 pre-commit）
# ============================================================

ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$ROOT" || exit 1

GL=''
if [ -x 'tools/bin/gitleaks.exe' ]; then
  GL='tools/bin/gitleaks.exe'
elif [ -x 'tools/bin/gitleaks' ]; then
  GL='tools/bin/gitleaks'
elif command -v gitleaks >/dev/null 2>&1; then
  GL='gitleaks'
else
  echo "未找到 gitleaks，请先运行：bash tools/setup-gitleaks.sh"
  exit 1
fi

MODE='dir'
case "$1" in
  --history) MODE='git' ;;
  --staged)  MODE='staged' ;;
esac

case "$MODE" in
  dir)
    echo "扫描工作区（跳过 .git / node_modules / dist / tools/bin）..."
    "$GL" dir . --config .gitleaks.toml --no-banner --redact -v
    ;;
  git)
    echo "扫描全部提交历史..."
    "$GL" git . --config .gitleaks.toml --no-banner --redact -v
    ;;
  staged)
    echo "扫描暂存区..."
    "$GL" git --staged --pre-commit --config .gitleaks.toml --no-banner --redact -v
    ;;
esac

CODE=$?
echo ""
if [ "$CODE" -eq 0 ]; then
  echo "检查通过：未发现敏感信息"
else
  echo "发现问题（退出码 $CODE）：见上方 File / RuleID / Line"
  echo "误报处理：在 .gitleaks.toml 的 allowlist 增加规则，勿直接忽略"
fi
exit "$CODE"
