#!/usr/bin/env bash
# 部署脚本：在服务器 Workbench 中执行（假设 dist.tar.gz 已上传到 /root/）
set -euo pipefail

DOMAIN="hsr.iseeodyssey.xyz"
WEBROOT="/var/www/hsr"
TARBALL="/root/dist.tar.gz"

if [ ! -f "$TARBALL" ]; then
  echo "找不到 $TARBALL，请先把 dist.tar.gz 上传到 /root/"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y nginx certbot python3-certbot-nginx

rm -rf "$WEBROOT"
mkdir -p "$WEBROOT"
tar -xzf "$TARBALL" -C "$WEBROOT"
chown -R www-data:www-data "$WEBROOT"

cat >/etc/nginx/sites-available/hsr.conf <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name $DOMAIN;
    root $WEBROOT;
    index index.html;

    location / {
        try_files \$uri \$uri/ /index.html;
    }
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
    location = /index.html {
        add_header Cache-Control "no-cache";
    }
    location = /roster.json {
        add_header Cache-Control "no-cache";
    }
    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
}
EOF

ln -sf /etc/nginx/sites-available/hsr.conf /etc/nginx/sites-enabled/hsr.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
systemctl enable nginx

# 如果系统启用了 ufw，放行 80/443
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
fi

certbot --nginx -d "$DOMAIN" --redirect --non-interactive --agree-tos --register-unsafely-without-email

echo "=== 部署完成 ==="
echo "HTTP:  http://$DOMAIN"
echo "HTTPS: https://$DOMAIN"
