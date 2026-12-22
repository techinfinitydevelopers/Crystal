#!/usr/bin/env bash
# Caching the SEO audit asked for (item #7): long Cache-Control on CSS, JS and
# fonts (a year, immutable -- cache-busted by the ?v= query string already on
# every <script>/<link> tag, see reference_static_js_cache.md), short/no
# caching on HTML (so a dashboard edit or a deploy shows up immediately), and
# gzip actually compressing text (it was on but gzip_types was commented out,
# so only the default text/html got compressed -- css/js/json/svg were going
# over the wire uncompressed).
#
# "Server-side page caching" for the HTML pages themselves is already true in
# the strongest sense: every /Cookware-style page is a plain file nginx reads
# straight off disk, with no Django/app work per request -- there is nothing
# to add a cache in front of. The dynamic part (/api/, /admin/) is
# deliberately left uncached here: caching the admin would show stale data to
# whoever is editing it.
#
# Brotli is left out: it needs the ngx_brotli module built into nginx, which
# this server's stock nginx package does not ship -- a real option, just a
# separate change (install the module or switch packages), not a one-line
# config add.
#
# Safe to run more than once. Backs up both files, tests, and puts the
# backups back if nginx rejects the result.
#
#   ssh root@187.126.118.190 'bash /var/www/crystal/deploy/install-caching.sh'
set -euo pipefail

NGINX_CONF=/etc/nginx/nginx.conf
SITE_CONF=/etc/nginx/sites-available/crystal
SNIP=/etc/nginx/snippets/crystal-caching.conf

[ -f "$SITE_CONF" ] || { echo "no $SITE_CONF"; exit 1; }

cat > "$SNIP" <<'EOF'
# Caching. (deploy/install-caching.sh)
# A page's clean address (/cookware) carries no file extension, so this
# can't be a location block keyed on ".html" -- that would miss almost every
# real request. Set as the server's own default instead: every location below
# that sets its own Cache-Control (static/, media/, images, css/js) keeps it,
# since add_header in a location replaces the parent's rather than adding to
# it; only a page served with no add_header of its own (location /, i.e.
# every HTML page at its clean address) falls back to this.
add_header Cache-Control "no-cache, must-revalidate" always;

location ~* \.(css|js|woff2?|ttf|otf)$ {
    add_header Cache-Control "public, max-age=31536000, immutable";
    access_log off;
    try_files $uri =404;
}
EOF

NGINX_BACKUP="$NGINX_CONF.bak-$(date +%Y%m%d-%H%M%S)"
SITE_BACKUP="$SITE_CONF.bak-$(date +%Y%m%d-%H%M%S)"
cp "$NGINX_CONF" "$NGINX_BACKUP"
cp "$SITE_CONF" "$SITE_BACKUP"

if grep -qE '^\s*#\s*gzip_types' "$NGINX_CONF"; then
  perl -0pi -e 's{^(\s*)#\s*(gzip_vary on;\n)\s*#\s*(gzip_proxied any;\n)\s*#\s*(gzip_comp_level 6;\n)\s*#\s*(gzip_buffers 16 8k;\n)\s*#\s*(gzip_http_version 1\.1;\n)\s*#\s*(gzip_types[^\n]*\n)}{$1$2$1$3$1$4$1$5$1$6$1$7}m' "$NGINX_CONF"
fi
if ! grep -qE '^\s*gzip_types' "$NGINX_CONF"; then
  echo "could not uncomment gzip_types in $NGINX_CONF -- leaving gzip as it was"
fi

if ! grep -q 'snippets/crystal-caching.conf' "$SITE_CONF"; then
  perl -0pi -e 's{^(\s*include snippets/crystal-security-headers\.conf;\n|\s*root\s+/var/www/crystal/?;\n)}{$1    include snippets/crystal-caching.conf;\n}m' "$SITE_CONF"
fi

if ! grep -q 'snippets/crystal-caching.conf' "$SITE_CONF"; then
  echo "could not find where to include the caching snippet in $SITE_CONF -- nothing changed there"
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
echo "Check:"
echo -n "   seo-links.js Cache-Control / Content-Encoding: "
curl -skI https://127.0.0.1/seo-links.js -H 'Host: crystalcook.com' -H 'Accept-Encoding: gzip' | grep -iE '^(Cache-Control|Content-Encoding):' | tr '\n' ' '
echo
echo -n "   /cookware Cache-Control: "
curl -skI https://127.0.0.1/cookware -H 'Host: crystalcook.com' | grep -i '^Cache-Control:'
