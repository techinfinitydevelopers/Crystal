"""Writes /etc/nginx/snippets/crystal-lowercase-urls.conf -- the nginx side of
the "every category/info URL is lowercase" SEO fix.

Two nginx maps, generated from the two things that actually know the
mapping -- content.pages_registry (which file is which page) and
ProductPage (which old ?p=<sku-slug> is which product) -- so a page added to
the registry, or a product renamed, is covered on the next deploy without
anyone editing nginx by hand:

  $lc_redirect  old address (mixed-case bare, mixed-case .html) -> the one
                true lowercase address, 301, in a single hop
  $lc_file      the lowercase address -> the file actually on disk (still
                mixed-case; nothing here renames it)
  $product_redirect_slug   old Product.html?p=<id> -> the product's own
                           /products/<slug> address

Article.html?id=<slug> needs no table at all: a blog post's address already
is /blog/<slug>, so $arg_id can be used directly in the location block.

Run once per deploy (manage.py gen_nginx_lowercase), then
deploy/install-lowercase-redirects.sh installs the result the same way the
site's other nginx snippets are: backed up, tested, rolled back on failure.
"""
from pathlib import Path

import re

from django.conf import settings
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Generate crystal-lowercase-urls.conf from the page registry and ProductPage.'

    def add_arguments(self, parser):
        parser.add_argument('--out', default=None, help='Output path (default: next to manage.py).')

    def handle(self, *args, **opts):
        from content.pages_registry import ALL_PAGES

        names = [p for p in ALL_PAGES if not p.startswith('_')
                  and p not in ('Product.html', 'Article.html', 'index.html')]

        redirect_lines = []
        file_lines = []
        seen_lc = set()
        for name in names:
            bare = name[:-5] if name.lower().endswith('.html') else name
            lc = bare.lower()
            if lc in seen_lc:
                continue
            seen_lc.add(lc)
            lc_path = '/' + lc
            # nginx map matches plain literal keys case-insensitively (it was
            # built for Host headers), so a bare "/Cookware" key would also
            # swallow the already-correct "/cookware" and redirect it to
            # itself forever. A case-sensitive regex key (~ prefix, not the
            # case-insensitive ~*) is the only way to tell them apart.
            if bare != lc:
                redirect_lines.append('    ~^/%s$ %s;' % (re.escape(bare), lc_path))
            redirect_lines.append('    ~^/%s\\.html$ %s;' % (re.escape(bare), lc_path))
            file_lines.append('    %s %s;' % (lc_path, name))

        from seo.models import ProductPage
        product_lines = []
        for pp in ProductPage.objects.all().only('entry_id', 'slug'):
            if pp.entry_id and pp.slug:
                product_lines.append('    "%s" "%s";' % (pp.entry_id, pp.slug))

        conf = (
            '# .html / mixed-case -> the one lowercase address, 301 in one hop.\n'
            '# (deploy/gen_nginx_lowercase management command, do not hand-edit)\n'
            'map $uri $lc_redirect {\n'
            '    default "";\n' + '\n'.join(redirect_lines) + '\n'
            '}\n\n'
            '# lowercase address -> the file actually on disk.\n'
            'map $uri $lc_file {\n'
            '    default "";\n' + '\n'.join(file_lines) + '\n'
            '}\n\n'
            '# Old Product.html?p=<id> -> the product\'s real address.\n'
            'map $arg_p $product_redirect_slug {\n'
            '    default "";\n' + '\n'.join(product_lines) + '\n'
            '}\n'
        )

        out = opts['out'] or str(Path(settings.BASE_DIR) / 'crystal-lowercase-urls.conf')
        Path(out).write_text(conf, encoding='utf-8')
        self.stdout.write(self.style.SUCCESS(
            '%s: %d page rules, %d product rules' % (out, len(file_lines), len(product_lines))))
