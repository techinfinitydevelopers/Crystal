from pathlib import Path
import environ
import os

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(DEBUG=(bool, True))
environ.Env.read_env(BASE_DIR / '.env')

def _secret_key():
    """The signing key, in order of preference.

    An explicit SECRET_KEY environment variable always wins. Failing that, the
    app generates one itself and keeps it on the persistent volume, so it
    survives redeploys and nobody has to hand-carry a secret into the dashboard.
    Only if neither is possible does it fall back to the development placeholder,
    which the production block below refuses to boot on.
    """
    from_env = env('SECRET_KEY', default='')
    if from_env:
        return from_env

    key_file = BASE_DIR / 'media' / '.secret_key'
    try:
        if key_file.exists():
            existing = key_file.read_text().strip()
            if existing:
                return existing
        import secrets
        generated = secrets.token_urlsafe(64)
        key_file.parent.mkdir(parents=True, exist_ok=True)
        key_file.write_text(generated)
        try:
            os.chmod(key_file, 0o600)
        except OSError:
            pass  # Windows and some mounts do not support this
        return generated
    except OSError:
        return 'django-insecure-change-me-in-production'


SECRET_KEY = _secret_key()
DEBUG = env('DEBUG')
ALLOWED_HOSTS = env.list('ALLOWED_HOSTS', default=['*'])

# Railway — auto-add domain
_railway_domain = os.environ.get('RAILWAY_PUBLIC_DOMAIN')
if _railway_domain and _railway_domain not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_railway_domain)

# PythonAnywhere — auto-add *.pythonanywhere.com if running there
_pa_host = os.environ.get('PYTHONANYWHERE_DOMAIN') or os.environ.get('PYTHONANYWHERE_SITE')
if not _pa_host:
    # detect by hostname pattern as fallback
    import socket
    _hn = socket.gethostname()
    if 'pythonanywhere' in _hn:
        _pa_host = _hn
if _pa_host and _pa_host not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_pa_host)

# The public website — a separate service from this dashboard, so its address
# cannot be derived and has to be configured. Used by the "View Site" link and,
# more importantly, to resolve the site-root-relative image paths that every
# imported product carries (see products.admin._public_url).
PUBLIC_SITE_URL = env('PUBLIC_SITE_URL',
                      default='https://crystal-cook-production.up.railway.app')

# Google Merchant Center — seo.management.commands.sync_merchant_center pushes
# products here via the Merchant API. Always the real public domain, regardless
# of PUBLIC_SITE_URL above (which is often localhost in dev): Google needs a
# real, fetchable link and image for every product it lists.
MERCHANT_SITE_URL = env('MERCHANT_SITE_URL', default='https://crystalcook.com')
GOOGLE_MERCHANT_ACCOUNT_ID = env('GOOGLE_MERCHANT_ACCOUNT_ID', default='5835519597')
GOOGLE_MERCHANT_DATASOURCE = env(
    'GOOGLE_MERCHANT_DATASOURCE',
    default='accounts/5835519597/dataSources/10799584771')
GOOGLE_MERCHANT_KEY_PATH = env(
    'GOOGLE_MERCHANT_KEY_PATH', default=str(BASE_DIR / 'merchant-center-key.json'))

CSRF_TRUSTED_ORIGINS = [
    'http://localhost:3456',
    'http://127.0.0.1:3456',
]
if _railway_domain:
    CSRF_TRUSTED_ORIGINS.append(f'https://{_railway_domain}')
if _pa_host:
    CSRF_TRUSTED_ORIGINS.append(f'https://{_pa_host}')

INSTALLED_APPS = [
    'jazzmin',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    # third-party
    'rest_framework',
    'corsheaders',
    # local apps
    'core',
    'products',
    'banners',
    'gifting',
    'content',
    'enquiry',
    'blog',
    'downloads',
    'awards',
    'themes',
    'seo',
    'medialib',
    'access',
]

# Staff who are not super admins get the whole dashboard; user accounts and the
# restriction switches live in the separate super admin dashboard at
# /admin/super/ (access app), from where the super admin narrows it.
AUTHENTICATION_BACKENDS = [
    'django.contrib.auth.backends.ModelBackend',
    'access.backends.AdminAccessBackend',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    # Serves the admin's own CSS/JS in production. Without it DEBUG=False means
    # Django serves no static files at all and the dashboard renders unstyled -
    # config/urls.py only wires static() up while DEBUG is on.
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    # After auth + messages: keeps admins out of what the super admin hid.
    'access.middleware.HiddenFeatureMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

# Database
DATABASES = {
    'default': env.db('DATABASE_URL', default=f'sqlite:///{BASE_DIR / "db.sqlite3"}')
}

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Kolkata'
USE_I18N = True
USE_TZ = True

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
# Compressed, not manifest-hashed: a manifest build fails the whole deploy if
# any stylesheet references a file that is not there, and Jazzmin ships a few.
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage'},
}
STATICFILES_DIRS = [BASE_DIR / 'static']

MEDIA_URL = '/media/'
# The dashboard's product images are the website's own files: products.json stores
# paths like "product-photos/CNS-756/hero.jpg", relative to the site root. Rooting
# media there means /media/<that path> serves the real photo instead of 404ing, and
# anything uploaded from the dashboard lands where the static site can pick it up.
# Falls back to backend/media when the site tree isn't alongside (e.g. on Railway,
# where the backend is deployed as its own service).
_site_root = BASE_DIR.parent.parent
MEDIA_ROOT = Path(env('MEDIA_ROOT', default=str(
    _site_root if (_site_root / 'product-data').is_dir() else BASE_DIR / 'media')))

# Where the website's own files are, so the SEO tools can write titles,
# descriptions, product pages and sitemap.xml straight into them. Set on the
# VPS, where the dashboard and the site share one tree; empty elsewhere, in which
# case those tools say so and do nothing rather than writing in the wrong place.
_site_root_env = env('SITE_ROOT', default='')
if _site_root_env:
    SITE_ROOT = Path(_site_root_env)
elif (_site_root / 'product-data').is_dir():
    SITE_ROOT = _site_root
else:
    SITE_ROOT = None

# ---------------------------------------------------------------------------
# Production hardening. All of it is conditional on DEBUG being off, so local
# development is untouched.
# ---------------------------------------------------------------------------
if not DEBUG:
    from django.core.exceptions import ImproperlyConfigured

    if SECRET_KEY.startswith('django-insecure-'):
        raise ImproperlyConfigured(
            "SECRET_KEY is still the development placeholder. Set a real "
            "SECRET_KEY environment variable on the service before deploying - "
            "session and password-reset tokens are signed with it."
        )

    # Railway terminates TLS at its edge and forwards over plain HTTP. Without
    # this header Django cannot tell the request was HTTPS, and SECURE_SSL_REDIRECT
    # would bounce every request into a redirect loop.
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = True
    # The platform's healthcheck reaches the container over plain HTTP on the
    # internal network, with no X-Forwarded-Proto to tell Django otherwise, so
    # SECURE_SSL_REDIRECT answers it with a 301 and the check is recorded as a
    # failure. The healthcheck endpoint is exempt; everything else still redirects.
    SECURE_REDIRECT_EXEMPT = [r'^api/products/$']
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_CONTENT_TYPE_NOSNIFF = True

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# DRF
REST_FRAMEWORK = {
    'DEFAULT_PERMISSION_CLASSES': ['rest_framework.permissions.AllowAny'],
    'DEFAULT_RENDERER_CLASSES': ['rest_framework.renderers.JSONRenderer'],
}

# CORS — allow frontend HTML served locally or on Vercel
# The website is a separate service on its own domain, so every request it
# makes here is cross-origin. Without its origin listed the browser blocks the
# enquiry POST before it is ever sent.
CORS_ALLOWED_ORIGINS = env.list('CORS_ALLOWED_ORIGINS', default=[
    PUBLIC_SITE_URL,
    'http://localhost:3456',
    'http://127.0.0.1:3456',
    'http://localhost:4567',
    'http://127.0.0.1:4567',
    'http://localhost:4599',
    'http://127.0.0.1:4599',
])
CORS_ALLOW_ALL_ORIGINS = DEBUG

# Email
EMAIL_BACKEND = env('EMAIL_BACKEND', default='django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = env('EMAIL_HOST', default='smtp.gmail.com')
EMAIL_PORT = env.int('EMAIL_PORT', default=587)
EMAIL_USE_TLS = True
EMAIL_HOST_USER = env('EMAIL_HOST_USER', default='')
EMAIL_HOST_PASSWORD = env('EMAIL_HOST_PASSWORD', default='')
DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', default='noreply@crystal.com')
# Every enquiry, contact and quote form goes to these; ADMIN_NOTIFICATION_EMAIL,
# when set, gets a copy too.
ENQUIRY_NOTIFY_EMAILS = env.list('ENQUIRY_NOTIFY_EMAILS', default=['sales@crystalcook.com'])
ADMIN_NOTIFICATION_EMAIL = env('ADMIN_NOTIFICATION_EMAIL', default='')

# ─── Jazzmin Admin UI ────────────────────────────────────────────────────────
JAZZMIN_SETTINGS = {
    # branding
    "site_title": "Crystal Admin",
    "site_header": "Crystal Cook",
    "site_brand": "Crystal Cook",
    "site_logo": "admin/logo.png",
    "site_logo_classes": "img-circle",
    "site_icon": "admin/logo.png",
    "welcome_sign": "Welcome to Crystal Cook Admin",
    "copyright": "Crystal Cook N Serve Products Pvt. Ltd.",

    # search
    "search_model": ["products.Product", "enquiry.Enquiry"],

    # top menu
    "topmenu_links": [
        {"name": "Dashboard", "url": "admin:index", "permissions": ["auth.view_user"]},
        {"name": "View Site", "url": PUBLIC_SITE_URL, "new_window": True},
        {"model": "enquiry.Enquiry"},
    ],

    # user menu
    "usermenu_links": [
        {"name": "View Site", "url": PUBLIC_SITE_URL, "new_window": True, "icon": "fas fa-globe"},
        # Only super admins hold auth.view_user (access.backends), so only they see it.
        {"name": "Super admin dashboard", "url": "/admin/super/", "icon": "fas fa-user-shield",
         "permissions": ["auth.view_user"]},
    ],

    # sidebar
    "show_sidebar": True,
    "navigation_expanded": True,
    "hide_apps": [],
    "hide_models": ["auth.group"],
    "order_with_respect_to": [
        # Only on the super admin dashboard (/admin/super/), where they lead.
        "auth", "access",
        "products", "banners", "gifting", "gifting.giftset", "gifting.giftrange", "gifting.giftingsettings", "medialib",
        "content", "content.page", "content.pagesection", "content.pagesectiontrash",
        "seo", "seo.seometa", "seo.productpage", "seo.blogpostseo", "seo.scriptblock",
        "seo.sitemapconfig", "seo.redirect", "seo.seosettings",
        "awards", "themes", "enquiry", "blog", "downloads", "core",
    ],

    "icons": {
        "auth": "fas fa-users-cog",
        "auth.user": "fas fa-user",
        "auth.group": "fas fa-users",
        "products.product": "fas fa-box-open",
        "products.brand": "fas fa-tag",
        "products.category": "fas fa-th-large",
        "products.marketplace": "fas fa-store",
        "products.productmarketplacelink": "fas fa-link",
        "products.productimage": "fas fa-images",
        "products.productspecification": "fas fa-list-ul",
        "enquiry.enquiry": "fas fa-envelope-open-text",
        "enquiry.enquiryitem": "fas fa-shopping-basket",
        "blog.blog": "fas fa-newspaper",
        "blog.blogcategory": "fas fa-folder",
        "downloads.download": "fas fa-file-download",
        "core.contactsubmission": "fas fa-phone-alt",
        "banners": "fas fa-panorama",
        "banners.categorybanner": "fas fa-image",
        "medialib": "fas fa-photo-video",
        "medialib.mediaitem": "fas fa-photo-video",
        "gifting": "fas fa-gift",
        "gifting.giftset": "fas fa-gift",
        "gifting.giftrange": "fas fa-layer-group",
        "gifting.giftingsettings": "fas fa-sliders-h",
        "content": "fas fa-file-alt",
        "content.page": "fas fa-file-alt",
        "content.pagesection": "fas fa-edit",
        "content.pagesectiontrash": "fas fa-trash",
        "awards": "fas fa-award",
        "awards.award": "fas fa-award",
        "awards.awardsettings": "fas fa-sliders-h",
        "themes": "fas fa-gift",
        "themes.festivaltheme": "fas fa-gift",
        "seo": "fas fa-search",
        "seo.seometa": "fas fa-file-alt",
        "seo.productpage": "fas fa-box-open",
        "seo.blogpostseo": "fas fa-newspaper",
        "seo.scriptblock": "fas fa-code",
        "seo.seosettings": "fas fa-cog",
        "seo.redirect": "fas fa-random",
        "seo.sitemapconfig": "fas fa-sitemap",
        "access": "fas fa-user-shield",
        "access.hiddenfeature": "fas fa-toggle-on",
    },

    "default_icon_parents": "fas fa-chevron-circle-right",
    "default_icon_children": "fas fa-circle",

    # UI tweaks
    "related_modal_active": True,
    "custom_css": "admin/crystal_theme.css",
    "custom_js": "admin/crystal_admin_extra.js",
    "use_google_fonts_cdn": False,
    "show_ui_builder": False,
    "changeform_format": "horizontal_tabs",
    "changeform_format_overrides": {
        "auth.user": "collapsible",
        "auth.group": "vertical_tabs",
        # Tabs put Sizes and Gallery on mutually exclusive panes, so an admin
        # could never see a size and its photos at the same time. Stacked cards
        # on one page is also what the Shopify-style theme is built for.
        "products.product": "single",
    },
    "language_chooser": False,
}

JAZZMIN_UI_TWEAKS = {
    "navbar_small_text": False,
    "footer_small_text": False,
    "body_small_text": False,
    "brand_small_text": False,
    "brand_colour": "navbar-danger",
    "accent": "accent-danger",
    "navbar": "navbar-dark",
    "no_navbar_border": True,
    "navbar_fixed": True,
    "layout_boxed": False,
    "footer_fixed": False,
    "sidebar_fixed": True,
    "sidebar": "sidebar-dark-danger",
    "sidebar_nav_small_text": False,
    "sidebar_disable_expand": False,
    "sidebar_nav_child_indent": True,
    "sidebar_nav_compact_style": False,
    "sidebar_nav_legacy_style": False,
    "sidebar_nav_flat_style": False,
    "theme": "default",
    # jazzmin renders <html data-bs-theme="dark"> unless told otherwise, and on
    # Bootstrap 5 that one attribute decides every colour. The theme file was
    # having to override ~40 Bootstrap variables just to undo it; naming the
    # mode fixes it at the source. "dark_mode_theme" is the deprecated spelling
    # and is ignored.
    "default_theme_mode": "light",
    "button_classes": {
        "primary": "btn-danger",
        "secondary": "btn-outline-secondary",
        "info": "btn-outline-secondary",
        "warning": "btn-warning",
        "danger": "btn-danger",
        "success": "btn-success",
    },
    "actions_sticky_top": True,
}
