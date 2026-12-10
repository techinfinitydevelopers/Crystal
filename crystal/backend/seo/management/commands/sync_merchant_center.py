"""Push the catalogue to Google Merchant Center via the Merchant API.

    manage.py sync_merchant_center                 every priced, active entry
    manage.py sync_merchant_center --sku CNS-752   just one entry, by SKU
    manage.py sync_merchant_center --limit 5       just the first 5 (testing)
    manage.py sync_merchant_center --dry-run       print what would be sent, send nothing

Reads the catalogue the same way the live site does -- SiteCatalogueView,
one entry per sellable size/variant, each with its own address (ProductPage).
Only entries with a price (Product.price) are sent: Merchant Center needs one,
and this mirrors the Google-search structured data in seo/pipeline.py, which
only adds an Offer when mrp is set. show_price is irrelevant here -- this is
for Google, not the page.

Needs a service-account key at settings.GOOGLE_MERCHANT_KEY_PATH (see
docs/BUILD-LOG.md for how it was created) and an existing "API" input primary
product data source on the account (settings.GOOGLE_MERCHANT_DATASOURCE) --
this command does not create one.
"""
import json

import requests
from django.conf import settings
from django.core.management.base import BaseCommand
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import service_account

from products.models import Product
from products.serializers import site_product_entries
from seo import defaults
from seo.models import ProductPage

SCOPES = ['https://www.googleapis.com/auth/content']


def _catalogue_entries():
    """Same data SiteCatalogueView serves, built directly (no HTTP round
    trip) so this works regardless of ALLOWED_HOSTS."""
    products = (
        Product.objects.filter(is_active=True)
        .select_related('brand', 'category__parent')
        .prefetch_related('images', 'variants', 'specifications',
                          'marketplace_links__marketplace')
        .order_by('id')
    )
    entries = []
    for product in products:
        entries.extend(site_product_entries(product))
    return entries


def _credentials():
    return service_account.Credentials.from_service_account_file(
        settings.GOOGLE_MERCHANT_KEY_PATH, scopes=SCOPES)


def _abs_url(path):
    if not path:
        return ''
    if path.startswith(('http://', 'https://')):
        return path
    return settings.MERCHANT_SITE_URL.rstrip('/') + '/' + path.lstrip('/')


def _product_input(entry, page):
    price = entry.get('mrp')
    attrs = {
        'title': entry.get('name') or '',
        'description': (entry.get('description') or entry.get('highlight')
                        or entry.get('name') or '')[:5000],
        'link': _abs_url('products/' + page.slug),
        'imageLink': _abs_url(entry.get('hero')),
        'availability': 'IN_STOCK',
        'condition': 'NEW',
        'price': {
            'amountMicros': str(int(round(float(price) * 1_000_000))),
            'currencyCode': 'INR',
        },
    }
    brand_slug = (entry.get('brand') or '').strip().lower()
    if brand_slug:
        attrs['brand'] = defaults.BRAND_NAMES.get(brand_slug, brand_slug.title())
    gallery = [_abs_url(g) for g in (entry.get('gallery') or [])][:10]
    if gallery:
        attrs['additionalImageLinks'] = gallery
    return {
        'contentLanguage': 'en',
        'feedLabel': 'IN',
        'offerId': entry['sku'],
        'productAttributes': attrs,
    }


class Command(BaseCommand):
    help = 'Push priced, active products to Google Merchant Center via the Merchant API.'

    def add_arguments(self, parser):
        parser.add_argument('--sku', help='Sync only this one SKU.')
        parser.add_argument('--limit', type=int, help='Sync only the first N entries.')
        parser.add_argument('--dry-run', action='store_true',
                            help='Print what would be sent; send nothing.')

    def handle(self, *args, **opts):
        entries = _catalogue_entries()
        if opts['sku']:
            entries = [e for e in entries if e['sku'].upper() == opts['sku'].upper()]
        entries = [e for e in entries if e.get('mrp')]
        if opts['limit']:
            entries = entries[:opts['limit']]

        if not entries:
            self.stdout.write('Nothing to sync (no matching, priced entries).')
            return

        pages = {p.entry_id: p for p in ProductPage.objects.all()}

        if opts['dry_run']:
            for entry in entries:
                page = pages.get(entry['id'])
                if not page:
                    self.stderr.write('skipped %s: no ProductPage (no address)' % entry['sku'])
                    continue
                body = _product_input(entry, page)
                self.stdout.write(json.dumps(body, indent=2))
            return

        creds = _credentials()
        creds.refresh(GoogleAuthRequest())
        account_id = settings.GOOGLE_MERCHANT_ACCOUNT_ID
        url = ('https://merchantapi.googleapis.com/products/v1/accounts/%s/'
               'productInputs:insert' % account_id)
        headers = {'Authorization': 'Bearer %s' % creds.token,
                   'Content-Type': 'application/json'}
        params = {'dataSource': settings.GOOGLE_MERCHANT_DATASOURCE}

        ok, failed, skipped = 0, 0, 0
        for entry in entries:
            page = pages.get(entry['id'])
            if not page:
                self.stderr.write('skipped %s: no ProductPage (no address)' % entry['sku'])
                skipped += 1
                continue
            body = _product_input(entry, page)
            r = requests.post(url, headers=headers, params=params, json=body)
            if r.ok:
                ok += 1
            else:
                failed += 1
                self.stderr.write('failed %s: %s' % (entry['sku'], r.text[:300]))

        self.stdout.write(self.style.SUCCESS(
            'Merchant Center: %d sent, %d failed, %d skipped' % (ok, failed, skipped)))
