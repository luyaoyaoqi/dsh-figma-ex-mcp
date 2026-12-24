#!/bin/bash
# 生成并安装一把「packages 全部可读写 + 绕过 2FA」的 npm Granular Access Token。
#
# 为什么需要这个脚本：
#   npm 自 2025-11 起只支持 Granular Access Token（GAT）。GAT 的包权限若为
#   只读，或访问列表里没有目标包名，发布时 registry 会一律返回 E404
#   （不是 401，很容易被误判成「包名被占用」）。
#   满足「packages 全部 + read-write」后，npm publish 可直接跑通，无需验证码。
#
# 两种模式：
#   ./scripts/npm-token.sh              # 走 npm CLI 建 token（要账号密码 + 一次 2FA）
#   ./scripts/npm-token.sh --from-ui    # 用 npm 网页界面已建好的 token（只要粘贴）
#
# 为什么先要 npm login：
#   npm token create 的请求是用 ~/.npmrc 里已有的会话 token 认证的（密码只放在
#   请求体里做校验）。没有有效会话时，建 token 这一步会直接 401。
#
# 安全：
#   - 账号密码与 2FA 验证码都由 npm CLI 在本机终端交互索要（密码不回显），
#     不经过对话、不进 shell 历史、不作为命令行参数暴露给 ps。
#   - --from-ui 模式下的 token 用隐藏输入读取，同样不经过对话与历史。
#   - token 只写入 ~/.npmrc（权限 600），不回显到终端。
set -euo pipefail

REGISTRY="https://registry.npmjs.org/"
TOKEN_NAME="dsh-figma-ex-mcp-publish"
TOKEN_DESC="DSH 插件发布：packages 全部读写 + 绕过 2FA"
EXPIRES_DAYS="${EXPIRES_DAYS:-180}"
NPMRC="${NPMRC:-$HOME/.npmrc}"
MODE="create"

for arg in "$@"; do
  case "$arg" in
    --from-ui) MODE="from-ui" ;;
    *) echo "未知参数：$arg" >&2; exit 2 ;;
  esac
done

command -v npm >/dev/null 2>&1 || { echo "找不到 npm，请先安装 Node.js / npm。" >&2; exit 1; }

# 把 token 写进 ~/.npmrc：替换 npmjs 源的 token 行，其余设置保留。
install_token() {
  local token="$1"
  local tmp
  tmp="$(mktemp)"
  if [ -f "$NPMRC" ]; then
    grep -v '^//registry\.npmjs\.org/:_authToken=' "$NPMRC" > "$tmp" || true
  else
    : > "$tmp"
  fi
  printf '//registry.npmjs.org/:_authToken=%s\n' "$token" >> "$tmp"
  cat "$tmp" > "$NPMRC"
  rm -f "$tmp"
  chmod 600 "$NPMRC"
  echo "token 已写入 ${NPMRC}（权限 600）。"
}

# ── 模式二：直接安装 npm 网页界面里建好的 token ────────────────────────────
if [ "$MODE" = "from-ui" ]; then
  echo "=== 安装 npm 网页界面生成的 Automation Token ==="
  echo "粘贴 npmjs.com → Settings → Access Tokens 里生成的 token（输入不回显）："
  IFS= read -rs TOKEN
  echo
  [ -n "$TOKEN" ] || { echo "没有读到 token。" >&2; exit 1; }
  case "$TOKEN" in
    npm_*) ;;
    *) echo "token 格式不对（应以 npm_ 开头）。" >&2; exit 1 ;;
  esac
  install_token "$TOKEN"
  echo "现在可以跑：./scripts/publish-npm.sh"
  exit 0
fi

echo "=== npm Granular Access Token（packages: 全部 / read-write / 绕过 2FA）==="
echo "npm 自 2025-11 起只支持 Granular Access Token；发布能否成功取决于包的写权限。"
echo

# ── 1. 保证有一份有效会话（npm login 走浏览器，token 落到 ~/.npmrc）────────
if npm whoami --registry="$REGISTRY" >/dev/null 2>&1; then
  echo "已有有效 npm 会话。"
else
  echo "没有可用的 npm 会话，需要先登录一次（浏览器授权）："
  npm login --registry="$REGISTRY" --auth-type web
  echo
  npm whoami --registry="$REGISTRY" >/dev/null 2>&1 || {
    echo "登录后仍无法确认身份，请检查 npm 账号与 2FA。" >&2
    exit 1
  }
  echo "登录成功。"
fi
echo

# ── 2. 建 token：npm 会索要密码与 2FA 验证码 ──────────────────────────────
echo "接下来 npm 会向你要两样东西，都只在本机终端输入："
echo "  1) npm 账号密码（不回显）"
echo "  2) 2FA 验证码（邮箱码或身份验证器 App 的 6 位码）"
echo
echo "正在创建 token …"
# 必须在 pty 里跑：npm 的「npm password:」提示写在 stdout 上，
# 一旦 stdout 被 $(...) 捕获，提示就看不见了；而且 npm 会因为 stdout 不是
# TTY 而跳过 OTP 交互、直接抛 EOTP（otplease 的前置判断）。
# script 提供一个 pty：提示正常显示、密码不回显、会话日志里能取到 token。
TOKEN_LOG="$(mktemp)"
trap 'rm -f "$TOKEN_LOG"' EXIT
script -q -e "$TOKEN_LOG" npm token create \
  --registry="$REGISTRY" \
  --name "$TOKEN_NAME" \
  --token-description "$TOKEN_DESC" \
  --packages-all \
  --packages-and-scopes-permission read-write \
  --bypass-2fa \
  --expires "$EXPIRES_DAYS" || {
    echo >&2
    echo >&2
    echo "创建 token 失败，上面的 npm 输出就是原因（常见：密码错误、OTP 过期）。" >&2
    exit 1
  }
CREATE_OUT="$(cat "$TOKEN_LOG")"
rm -f "$TOKEN_LOG"

TOKEN="$(printf '%s\n' "$CREATE_OUT" | grep -oE 'npm_[A-Za-z0-9]+' | tail -1)"
if [ -z "$TOKEN" ]; then
  echo "没能在输出里找到 token，请检查上面的 npm 输出。" >&2
  exit 1
fi

# ── 3. 装进 ~/.npmrc ───────────────────────────────────────────────────────
install_token "$TOKEN"
echo "有效期 $EXPIRES_DAYS 天。现在可以跑：./scripts/publish-npm.sh"
