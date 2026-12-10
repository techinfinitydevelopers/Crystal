#!/usr/bin/env bash
# One address per page, server side: crystalcook.com/Cookware.html -> /Cookware
# (301), same for every other real page. The site's own menu/footer links,
# sitemap.xml and canonical tags have used the clean form for a while (see
# "SEO clean URLs" in the git log); this was the one piece still missing --
# the old .html address kept answering 200 on its own, so the two forms were
# duplicate content as far as Google was concerned.
#
# Product.html and Article.html are deliberately left alone: they are the
# shared templates that forward an old ?p=<id> / ?id=<slug> link to the real
# page, and redirecting them away would break every such link still out
# there. index.html already has its own redirect to "/" (an earlier, careful
# one that avoids looping with the `index index.html;` directive -- left
# alone here). Every generated product (/products/<slug>.html) and blog
# (/blog/<slug>.html) page is already served only at its clean address --
# nothing to add there.
#
# Safe to run more than once. Backs up the config, tests it, and puts the
# backup back if nginx rejects the result. Needs no deploy first: these are
# nginx-only rules, not new files on disk.
#
#   ssh root@187.126.118.190 'bash /var/www/crystal/deploy/redirect-clean-urls.sh'
set -euo pipefail

CONF=/etc/nginx/sites-available/crystal
SNIP=/etc/nginx/snippets/crystal-clean-urls.conf

[ -f "$CONF" ] || { echo "no $CONF"; exit 1; }
mkdir -p /etc/nginx/snippets

PAGES='About|Contact|Career|Enquiry|Quote|Privacy|Terms|Blog|Catalogue|Brands|Brand-Crystal|Brand-Crystalina|Brand-SparkMate|Brand-ValMate|All-Products|Cookware|Cookware-Tripro|Cookware-Cast-Iron|Cookware-Non-Stick|Cookware-Non-Stick-Mini|Cookware-Hard-Anodised|Cookware-Sandwich-Bottom-Steel|Kitchenware|Kitchenware-Knives|Kitchenware-Cutlery|Kitchenware-Chopping-Boards|Kitchenware-Kitchen-Tools|Kitchenware-Peelers|Kitchenware-Servers|Kitchenware-Trolleys|Kitchenware-Lighters|Kitchenware-Manual-Appliances|Kitchenware-Water-Filter|Cleaning-Aid|Cleaning-Aid-Brooms|Cleaning-Aid-Brush|Cleaning-Aid-Scrubber|Cleaning-Aid-Wipe|Cleaning-Aid-Wipers|Cleaning-Aid-Spin-Mops|Cleaning-Aid-Hand-Held-Mops|Cleaning-Aid-Bins|Cleaning-Aid-Plunger|Cleaning-Aid-Sink-Organiser|Electric-Appliances|Electric-Appliances-Air-Fryer|Electric-Appliances-OTG|Electric-Appliances-Kettle|Electric-Appliances-Iron|Electric-Appliances-Chimney|Electric-Appliances-Rice-Cooker|Electric-Appliances-Food-Processor|Electric-Appliances-Ice-Cream-Maker|Electric-Appliances-JMG|Water-Bottle|Oil-Pourer-Sprayer|Wood-Range|Pressure-Cooker|Cooktop|Lunch-Box|Gifting|index-v2'

cat > "$SNIP" <<EOF
# .html -> clean URL, 301. One address per page. (deploy/redirect-clean-urls.sh)
location ~ ^/($PAGES)\.html\$ { return 301 /\$1; }
EOF

BACKUP="$CONF.bak-$(date +%Y%m%d-%H%M%S)"
cp "$CONF" "$BACKUP"

if ! grep -q "snippets/crystal-clean-urls.conf" "$CONF"; then
  # after every "root /var/www/crystal;" -- one per server block (80 and 443)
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
echo "Check (must be 301, Product.html/Article.html must stay 200):"
for u in Cookware.html Blog.html index.html Product.html Article.html; do
  code=$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1/$u" -H 'Host: crystalcook.com' || true)
  loc=$(curl -sk -o /dev/null -w '%{redirect_url}' "https://127.0.0.1/$u" -H 'Host: crystalcook.com' || true)
  printf '   /%-20s %s  %s\n' "$u" "$code" "$loc"
done
