#!/usr/bin/env bash
# Security headers the SEO audit flagged missing (item #6): server_tokens off
# so nginx stops announcing its own version in every response, plus HSTS,
# X-Content-Type-Options, X-Frame-Options and Referrer-Policy. Not a Google
# ranking factor by itself -- this is ordinary security hygiene the audit
# happened to also check.
#
# A Content-Security-Policy is deliberately left out: the audit's own note
# says to test any CSP in report-only mode first, and this site has enough
# third-party scripts (GTM, Clarity, chat widget, GSC/Bing verification) that
# a CSP needs its own careful pass, not a one-line add here.
#
# Safe to run more than once. Backs up both files, tests, and puts the
# backups back if nginx rejects the result.
#
#   ssh root@187.126.118.190 'bash /var/www/crystal/deploy/install-security-headers.sh'
set -euo pipefail

NGINX_CONF=/etc/nginx/nginx.conf
SITE_CONF=/etc/nginx/sites-available/crystal
SNIP=/etc/nginx/snippets/crystal-security-headers.conf

[ -f "$SITE_CONF" ] || { echo "no $SITE_CONF"; exit 1; }

cat > "$SNIP" <<'EOF'
# Security headers. (deploy/install-security-headers.sh)
add_header Strict-Transport-Security "max-age=31536000" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
EOF

NGINX_BACKUP="$NGINX_CONF.bak-$(date +%Y%m%d-%H%M%S)"
SITE_BACKUP="$SITE_CONF.bak-$(date +%Y%m%d-%H%M%S)"
cp "$NGINX_CONF" "$NGINX_BACKUP"
cp "$SITE_CONF" "$SITE_BACKUP"

if ! grep -qE '^\s*server_tokens\s+off;' "$NGINX_CONF"; then
  if grep -qE '^\s*#\s*server_tokens\s+off;' "$NGINX_CONF"; then
    sed -i -E 's/^(\s*)#\s*server_tokens\s+off;/\1server_tokens off;/' "$NGINX_CONF"
  else
    perl -0pi -e 's{^(\thttp\s*\{\n)}{$1\tserver_tokens off;\n}m' "$NGINX_CONF"
  fi
fi

if ! grep -q 'snippets/crystal-security-headers.conf' "$SITE_CONF"; then
  perl -0pi -e 's{^(\s*root\s+/var/www/crystal/?;)}{$1\n    include snippets/crystal-security-headers.conf;}mg' "$SITE_CONF"
fi

if ! grep -qE '^\s*server_tokens\s+off;' "$NGINX_CONF" || ! grep -q 'snippets/crystal-security-headers.conf' "$SITE_CONF"; then
  echo "could not install both pieces -- restoring backups"
  cp "$NGINX_BACKUP" "$NGINX_CONF"
  cp "$SITE_BACKUP" "$SITE_CONF"
  exit 1
fi

if nginx -t 2>&1; then
  systemctl reload nginx
  echo "nginx reloaded (backups: $NGINX_BACKUP, $SITE_BACKUP)"
else
  echo "nginx rejected the change -- restoring backups"
  cp "$NGINX_BACKUP" "$NGINX_CONF"
  cp "$SITE_BACKUP" "$SITE_CONF"
  nginx -t && systemctl reload nginx
  exit 1
fi

echo
echo "Check (Server header must not show a version; four security headers must be present):"
curl -skI https://127.0.0.1/ -H 'Host: crystalcook.com' | grep -iE '^(Server|Strict-Transport-Security|X-Content-Type-Options|X-Frame-Options|Referrer-Policy):'
