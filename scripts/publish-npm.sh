#!/bin/bash
# 发布到 npm 官方源。
#
# npm 自 2025-11 起只支持 Granular Access Token（GAT）。能不能发布取决于
# token 的**包写权限**，而不是「有没有开 2FA」：
#
#   packages 全部 + read-write（可再勾「绕过 2FA」）  → 直接发布，无需验证码
#   packages 只读 / 访问列表里没有目标包名            → E404（registry 对无权
#                                                      的写入统一回 404，不是 401，
#                                                      很容易被误判成包名问题）
#   read-write（stage only）                         → E_STAGE_REQUIRED，需要
#                                                      npm stage publish + 维护者
#                                                      用 2FA 执行 npm stage approve
#
# 用法：
#   ./scripts/publish-npm.sh          # 用 ~/.npmrc 里的 token 直接发布
#   ./scripts/publish-npm.sh --otp    # 发布前本地输入 6 位一次性验证码
#   ./scripts/publish-npm.sh --dry-run
set -euo pipefail

cd "$(dirname "$0")/.."

REGISTRY="https://registry.npmjs.org/"
OTP_CODE=""
DRY_RUN=""

for arg in "$@"; do
  case "$arg" in
    --otp)     OTP_CODE="pending" ;;
    --dry-run) DRY_RUN="yes" ;;
    *) echo "未知参数：$arg" >&2; exit 2 ;;
  esac
done

PKG_NAME="$(node -p "require('./package.json').name")"
PKG_VERSION="$(node -p "require('./package.json').version")"
echo "=== 发布 $PKG_NAME@$PKG_VERSION → $REGISTRY ==="

# npm cache 里若有 root 属主文件（历史遗留），写入会 EPERM；换临时 cache 目录兜住。
if ! npm cache verify --registry="$REGISTRY" >/dev/null 2>&1; then
  export NPM_CONFIG_CACHE="${TMPDIR:-/tmp}/npm-cache-dsh"
  mkdir -p "$NPM_CONFIG_CACHE"
  echo "（默认 npm cache 不可写，改用 ${NPM_CONFIG_CACHE}）"
fi

if [ "$OTP_CODE" = "pending" ]; then
  echo "请从验证器 App 读取 npm 账号的 6 位动态验证码，输入后回车："
  IFS= read -r OTP_CODE
  if ! [[ "$OTP_CODE" =~ ^[0-9]{6}$ ]]; then
    echo "验证码格式不对（应为 6 位数字），已中止。" >&2
    exit 1
  fi
  echo
fi

set +e
PUBLISH_OUT="$(npm publish --registry="$REGISTRY" ${DRY_RUN:+--dry-run} ${OTP_CODE:+--otp="$OTP_CODE"} 2>&1)"
STATUS=$?
set -e

echo "$PUBLISH_OUT"

if [ $STATUS -eq 0 ]; then
  if [ -n "$DRY_RUN" ]; then
    echo "dry-run 通过，可以正式发布。"
  else
    echo "已发布：$REGISTRY$PKG_NAME"
  fi
  exit 0
fi

echo >&2
echo "=== 发布失败诊断 ===" >&2
if grep -q "E_STAGE_REQUIRED" <<<"$PUBLISH_OUT"; then
  cat >&2 <<'EOF'
当前 token 是「read-write（stage only）」，不能直接发布。改为：
  npm stage publish --registry=https://registry.npmjs.org/
然后由维护者用 2FA 审批：
  npm stage approve <stage-id> --otp <code>
EOF
elif grep -qE "E404|Not found" <<<"$PUBLISH_OUT"; then
  cat >&2 <<'EOF'
registry 返回 404 = 当前 token 对这个包名没有写权限（不是包名被占用；
registry 对「无权写入」和「包不存在」返回同一个 404）。
最常见原因：token 的包权限是只读，或访问列表里没有这个包名。
修复：生成一把「packages 全部 + read-write」的新 token
  ./scripts/npm-token.sh
EOF
elif grep -qE "E401|token seems to be invalid" <<<"$PUBLISH_OUT"; then
  cat >&2 <<'EOF'
token 无效或已过期。重新生成一把：
  ./scripts/npm-token.sh
EOF
elif grep -qE "E403|EPUBLISHCONFLICT" <<<"$PUBLISH_OUT"; then
  cat >&2 <<'EOF'
403：可能是包名已被占用、包级 2FA 强制要求，或该版本已存在。
EOF
else
  echo "请把上面的完整输出贴出来再判断。" >&2
fi
exit $STATUS
