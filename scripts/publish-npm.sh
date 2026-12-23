#!/bin/bash
# 发布到 npm 官方源。npm 账号开了 2FA，发布需要一次性验证码，
# 验证码由操作者从验证器 App 读取后在此输入（不经过对话、不落盘）。
#
# 用法：./scripts/publish-npm.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "=== npm 2FA 一次性验证码 ==="
echo "请从验证器 App 读取 npm 账号的 6 位动态验证码，输入后回车："
IFS= read -r OTP

if ! [[ "$OTP" =~ ^[0-9]{6}$ ]]; then
  echo "验证码格式不对（应为 6 位数字），已中止。" >&2
  exit 1
fi

npm publish --registry=https://registry.npmjs.org/ --otp="$OTP"
