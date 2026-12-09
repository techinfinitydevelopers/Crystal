#!/usr/bin/env bash
# One address per page: 301 the duplicate forms of a page's address to the clean one.
#
#   /Blog.html                  -> /Blog
#   /Cookware.html?x=1          -> /Cookware?x=1
#   /blog/some-post.html        -> /blog/some-post
#   /blog/some-post/            -> /blog/some-post     (was a 404)
#   /products/some-item/        -> /products/some-item (was a 404)
#
# Before this, every page answered 200 on both /Page and /Page.html, and posts and products also
# on a trailing-slash form that was a 404. The pages carry a canonical tag (a hint); this makes it
# a rule, so link equity lands on one URL and crawlers stop spending requests on duplicates.
# /index.html and /404.html keep their own handling and are left alone.
#
# Adds one snippet (/etc/nginx/snippets/crystal-clean-urls.conf) and includes it in the site's
# server blocks after "root /var/www/crystal;". Safe to run more than once. Backs the config up,
# tests nginx, and puts the backup back if nginx rejects the result.
#
#   ssh root@187.126.118.190 'bash /var/www/crystal/deploy/clean-urls.sh'
set -euo pipefail

CONF=/etc/nginx/sites-available/crystal
SNIP=/etc/nginx/snippets/crystal-clean-urls.conf

[ -f "$CONF" ] || { echo "no $CONF"; exit 1; }
mkdir -p /etc/nginx/snippets

cat > "$SNIP" <<'EOF'
# One address per page. (deploy/clean-urls.sh)
# $request_uri is what the visitor asked for; nginx's own "try_files $uri.html" jump does not
# change it, so only a real request for a .html address is redirected (no loop).
if ($request_uri ~* "^/(?!index\.html|404\.html|static/|media/|admin/|api/|dashboard/)([^?]+)\.html(\?.*)?$") {
    return 301 /$1$is_args$args;
}
rewrite ^/(blog|products)/([^/]+)/$ /$1/$2 permanent;
EOF

BACKUP="$CONF.bak-$(date +%Y%m%d-%H%M%S)"
cp "$CONF" "$BACKUP"

if ! grep -q "snippets/crystal-clean-urls.conf" "$CONF"; then
  perl -0pi -e 's{^(\s*root\s+/var/www/crystal/?;)}{$1\n    include snippets/crystal-clean-urls.conf;}mg' "$CONF"
fi

if ! grep -q "snippets/crystal-clean-urls.conf" "$CONF"; then
  echo "could not find a 'root /var/www/crystal;' line in $CONF -- nothing changed"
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
echo "Check (expect 301 to the clean address, then 200 on it):"
for u in Blog.html Cookware.html?x=1 blog/built-for-the-way-india-cooks.html blog/built-for-the-way-india-cooks/ Blog; do
  line=$(curl -sk -o /dev/null -w '%{http_code} -> %{redirect_url}' "https://127.0.0.1/$u" -H 'Host: crystalcook.com' || true)
  printf '   /%-48s %s\n' "$u" "$line"
done
