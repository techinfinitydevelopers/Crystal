#!/usr/bin/env bash
# The SEO team's "every category/info URL is lowercase" fix: /Cookware,
# /Cookware.html, and every other old spelling 301 to /cookware in one hop;
# /cookware itself (and /about, /blog, etc.) now actually serves (fixes the
# 403 /blog was giving -- that was nginx trying to list the /blog/ directory,
# since nothing before it ever matched the bare lowercase address to a file);
# old Product.html?p=<id> / Article.html?id=<slug> links -- which used to
# land on an empty template -- 301 straight to the real product/blog page;
# and the handful of old non-crystal URLs Google still had indexed
# (/cart, /brand/2, /product/1, ...) land somewhere sane instead of 404.
#
# Two pieces:
#   1. manage.py gen_nginx_lowercase writes the two data-driven maps (which
#      page is which file, which old ?p=<id> is which product) to
#      /etc/nginx/conf.d/crystal-lowercase-maps.conf -- re-run on every
#      deploy (see deploy.sh) so a new page or a renamed product stays
#      covered without anyone hand-editing nginx.
#   2. This script installs the location blocks that use those maps, and
#      extends the site's own "location /" to try the mapped file first.
#      That second part only needs doing once -- it is idempotent, skipped
#      if already present.
#
# Safe to run more than once. Backs up the config, tests it, and puts the
# backup back if nginx rejects the result.
#
#   ssh root@187.126.118.190 'bash /var/www/crystal/deploy/install-lowercase-redirects.sh'
set -euo pipefail

APP=/var/www/crystal
CONF=/etc/nginx/sites-available/crystal
SNIP=/etc/nginx/snippets/crystal-clean-urls.conf
MAPS=/etc/nginx/conf.d/crystal-lowercase-maps.conf
VENV=/opt/crystal-venv/bin/python

[ -f "$CONF" ] || { echo "no $CONF"; exit 1; }

echo "==> maps (pages + old product links), from the live database"
"$VENV" "$APP/crystal/backend/manage.py" gen_nginx_lowercase --out "$MAPS"

cat > "$SNIP" <<'EOF'
# Lowercase-URL redirects and old-link fixes. (deploy/install-lowercase-redirects.sh)
# $lc_redirect / $lc_file / $product_redirect_slug come from
# /etc/nginx/conf.d/crystal-lowercase-maps.conf (regenerated every deploy).
if ($lc_redirect) { return 301 $lc_redirect; }

location = /Product.html {
    if ($product_redirect_slug) { return 301 /products/$product_redirect_slug; }
    try_files $uri =404;
}
location = /Article.html {
    if ($arg_id) { return 301 /blog/$arg_id; }
    try_files $uri =404;
}

# Old, non-Crystal-site addresses Google still has indexed.
location = /cart { return 301 /; }
location ~ ^/brand/[0-9]+$ { return 301 /brands; }
location ~ ^/brand_details/[0-9]+$ { return 301 /brands; }
location ~ ^/product/[0-9]+(/[0-9]+)?$ { return 301 /all-products; }

# Two products removed from the catalogue (audit sheet item #2): their old
# addresses still had Google impressions, so 301 to the closest live page
# rather than leaving them a bare 404.
location = /products/punch-1800-watt { return 301 /cooktop; }
location = /products/chhotu-1200-watt-touch-screen-models { return 301 /cooktop; }
EOF

BACKUP="$CONF.bak-$(date +%Y%m%d-%H%M%S)"
cp "$CONF" "$BACKUP"

if ! grep -q '\$lc_file \$uri \$uri/' "$CONF"; then
  perl -0pi -e 's{try_files \$uri \$uri/ \$uri\.html =404;}{try_files /\$lc_file \$uri \$uri/ \$uri.html =404;}g' "$CONF"
fi

if ! grep -q '\$lc_file \$uri \$uri/' "$CONF"; then
  echo "could not find the site's 'location /' try_files line in $CONF -- nothing changed"
  cp "$BACKUP" "$CONF"
  exit 1
fi

if nginx -t 2>&1; then
  systemctl reload nginx
  echo "nginx reloaded (backup: $BACKUP)"
else
  echo "nginx rejected the change -- restoring $BACKUP"
  cp "$BACKUP" "$CONF"
  nginx -t && systemctl reload nginx
  exit 1
fi

echo
echo "Check:"
check() {  # path  expect_code  [expect_location_substring]
  code=$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1$1" -H 'Host: crystalcook.com')
  loc=$(curl -sk -o /dev/null -w '%{redirect_url}' "https://127.0.0.1$1" -H 'Host: crystalcook.com')
  printf '   %-45s %s  %s\n' "$1" "$code" "$loc"
}
check /Cookware.html
check /Cookware
check /cookware
check /about
check /contact
check /blog
check "/Product.html?p=mka-010"
check "/Article.html?id=built-for-the-way-india-cooks"
check /cart
check "/brand/2"
check "/product/1"
