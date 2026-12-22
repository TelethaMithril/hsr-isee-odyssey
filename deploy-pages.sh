#!/usr/bin/env bash
# 部署到 Cloudflare Pages（Direct Upload）
# 用法：
#   export CLOUDFLARE_API_TOKEN=...    # 权限：Account -> Cloudflare Pages: Edit（如需绑定自定义域名再加 Zone -> DNS: Edit / Zone -> Zone: Read）
#   export CLOUDFLARE_ACCOUNT_ID=...
#   bash deploy-pages.sh
# 可选：PAGES_PROJECT 覆盖项目名（默认 hsr-team-builder）
set -euo pipefail
cd "$(dirname "$0")"

: "${CLOUDFLARE_API_TOKEN:?请先设置 CLOUDFLARE_API_TOKEN}"
: "${CLOUDFLARE_ACCOUNT_ID:?请先设置 CLOUDFLARE_ACCOUNT_ID}"
PROJECT="${PAGES_PROJECT:-hsr-team-builder}"

npm run build

# 首次部署时自动创建项目（已存在则忽略报错）
if ! npx wrangler pages project list 2>/dev/null | grep -q "$PROJECT"; then
  npx wrangler pages project create "$PROJECT" --production-branch=main
fi

npx wrangler pages deploy dist --project-name "$PROJECT" --branch=main --commit-dirty=true

echo "=== 部署完成 ==="
echo "该项目的最新生产地址见上方 wrangler 输出的 https://<hash>.$PROJECT.pages.dev 或 https://$PROJECT.pages.dev"
echo "自定义域名请在 Cloudflare 控制台 Pages 项目 -> Custom domains 中绑定 hsr.iseeodyssey.xyz"
