# Build Log

## 2026-12-10 — Google Merchant Center API integration + a price-wipe bug it caught

Built end-to-end: GCP project `crystal-merchant-center`, Merchant API enabled,
a dedicated service account (`crystal-merchant-sync@...`), registered as a
Merchant Center developer and granted Admin, key deployed to both machines
(gitignored, never committed). New `manage.py sync_merchant_center` pushes
every priced, active catalogue entry (same shape as `/api/products/site.json/`)
to the account's existing API-input data source via `productInputs:insert`.

**Bug this surfaced:** the bulk SEO-worksheet price import (457 products,
earlier today) set `Product.price` directly without touching
`overridden_fields`. `sync_catalogue` — which every deploy runs — resets any
field not listed there back to whatever `product-data/products.json` says.
Every deploy since the price import (Clarity tag, Bing tag, blog-card fix,
favicon, this Merchant Center feature itself) silently wiped prices back
down to the ~94 that happened to already match the committed file. Only
noticed because the Merchant Center sync reported 94 products instead of
the expected 457.

Fixed by re-applying all 457 prices from the (still-correct) local DB and
additionally stamping `overridden_fields += ['mrp']` on each — confirmed by
literally running `sync_catalogue` again and checking the price survived.
**Lesson:** any direct `Product.price = ...; save()` from a script needs the
same `overridden_fields` stamp the admin form gives it, or the very next
deploy erases it. Same shape as [[reference_seo_deploy_db_gotcha]], different
mechanism (`sync_catalogue`'s file-wins default, not `apply_seo`'s DB-wins).

## 2026-12-01 — Blog card images were not clickable

Client report: clicking a blog card's picture did nothing; only "Read More"
opened the post.

The card's photo sat in a plain `<div class="ph">`, never a link — on
Blog.html's listing cards and Article.html's "related articles" cards (both
the fallback and the CMS-upgraded render paths). Changed the wrapper to
`<a class="ph" href="...">` (same `blogHref()` as Read More) with
`display:block` added to `.tst-card .ph` so the existing aspect-ratio/
overflow styling carries over unchanged — only the tag name changed.

Caught mid-fix that the actual served blog post pages are generated from
Article.html by `apply_seo` (see [[project-seo-dashboard]]), so editing the
template alone did nothing until re-baked — a local `apply_seo` run (and the
deploy's own) picks it up. Verified by clicking through to a real post on
both localhost and crystalcook.com. Commit `4a775aa`.

## 2026-11-27 — "Knowledge Centre" renamed to "Blog" in the menus
Request: the header menu item "Knowledge Centre" should read "Blog".
- Link text changed in the header, phone menu and footer on all 67 pages (203 links) plus `home-v3-src/shell-donor.html` and `v3_main.html` (so a Home rebuild keeps it). URL stays `/Blog`.
- Blog.html breadcrumb (`data-cms="hero-pretext"`) and its `tools/cms-manifest.json` entry now say "Blog". A value already saved in the dashboard for that key still wins.
- `lang-switch.js` MENU table: key `Knowledge Centre` replaced by `Blog` with translations (without it the translated menu would fall back to Google's rendering).
- `llms.txt` heading/link renamed.
- NOT changed: SEO page titles/meta (`seo/defaults.py`, baked `<title>`s still say "Knowledge Centre | CRYSTAL"), breadcrumb schema in `seo/blog.py`, the Super admin help text. Those are the SEO team's wording; change only if asked.
- Checked on localhost:4599 (About.html): all 3 Blog.html links read "Blog". Not committed or pushed.

## 2026-11-27 — Inline images in blog post bodies

Client wanted admins to be able to drop a picture in the middle of a blog
post's text, not just set one featured image at the top. The Body editor's
toolbar already had an "Image" button (`crystal_blog.js`), but it only
prompted for a raw image URL — fine for a developer, not for someone writing
a post who has a photo on their machine and no public URL for it.

Didn't wire it to the existing "Choose from Media library" picker
(`crystal_medialib.js` / `window.crystalLibrary`): that picker is switched
off per admin via `access.rules` + a `HiddenFeature` row (see commit
`2e81c75`), and in this local mirror — presumably production too — `medialib`
is currently hidden for *everyone* on the everyday `/admin/`. A post's own
inline photos shouldn't depend on that switch, so instead:

- New `blog.admin._body_image_upload` endpoint (`/admin/blog/blog/body-image/`,
  POST, `blog.change_blog` permission required) saves straight to
  `blog/inline/<filename>` via `default_storage` — no `MediaItem` row, no
  listing anywhere else, same extension allow-list as the library's own
  upload minus svg/ico.
- `BlogAdmin.get_form()` stamps the upload URL onto the content textarea as
  `data-upload-url` (computed with `reverse()`, so it can't be set at
  class-definition time before `urls.py` has run).
- `crystal_blog.js`'s Image button now opens a native file picker, shows an
  "Uploading…" placeholder paragraph at the caret while it posts the file,
  and swaps it for the real `<img>` tag once the upload returns — or removes
  it and alerts on failure.

Verified the full round trip locally (not just read the code): simulated a
real file picked through the toolbar button, confirmed the file landed on
disk under `blog/inline/`, the `<img>` tag was inserted at the cursor, and
the live "How the article will read" preview rendered it immediately.

## 2026-11-24 — Bing Webmaster verification tag added site-wide

SEO team's request: add their Bing `msvalidate.01` verification meta tag.
Used the existing `SeoSettings.bing_verification` field (built for exactly
this) rather than hand-editing files — baked into all 65 pages via
`manage.py apply_seo`. Same two-step as the other dashboard-sourced tags:
set locally and verified on localhost first, then the identical value set in
production's own database (backed up first to
`/root/crystal_prod_db_backup_before_bing.dump`) before deploying, so the
deploy's own SEO bake wouldn't strip it back out. Committed `c4ed53a`,
deployed, confirmed live via curl.

## 2026-11-23 — Microsoft Clarity tracking tag added site-wide

SEO team's request: add their Microsoft Clarity snippet to the site. Added as
a `seo.ScriptBlock` (head placement, no page restriction, project id
`zi3k3rj0po`) rather than hand-editing files, same mechanism as the existing
GA4/Search Console tags. Baked into 65 pages via `manage.py apply_seo`.

As with the earlier SEO-worksheet update, this is dashboard-sourced content,
so the same row had to be created in **production's own database** (backed
up first to `/root/crystal_prod_db_backup_before_clarity.dump`) before
deploying — otherwise the deploy's own SEO bake would have stripped it right
back out. Committed `9a9fad1`, deployed, verified `window.clarity` live on
crystalcook.com.

## 2026-11-23 — Listing-page Buy Now sent the wrong Amazon product

Client report: opening a product's own page and hitting Buy Now went to the
right Amazon listing, but hitting Buy Now straight from a category/listing
card went to a generic Amazon keyword search instead (so the wrong product,
sometimes a competitor's).

Root cause: the listing-card `.enq-buy` button never set `data-mk`, so
`enquiry.js`'s `buy()` always fell back to `defaultMarkets()` — an
`amazon.in/s?k=<name>` search — even though `enquiry.js` supports a real
per-product link via `data-mk`. The product detail page (`product-page.js`'s
`wireBuy()`) already did this correctly; the 46 category/subcategory grid
pages' own inline card-rendering script just never carried `amazon_link`
into the card object or onto the button.

Fixed by adding `amz: p.amazon_link || ""` to the per-card mapping and
`data-mk` to the Buy Now button (same JSON shape `wireBuy()` uses) across all
46 files sharing that exact script block. Products with no `amazon_link`
keep the existing search fallback — only the ones that do have a link were
wrong. Verified locally and live (crystalcook.com) that the listing card and
product page resolve to the identical Amazon URL. Committed `08cc814`,
deployed same day.

## 2026-11-19 — Bulk meta title/description update from client's SEO worksheet

Client supplied `Crystal Cook SEO Worksheet.xlsx - Meta Tags.csv` (640 rows:
URL, new meta title, new meta description) covering Home/About/Brand/Category/
Subcategory pages, 578 products and 3 blog posts.

- Matched each URL to its dashboard row (`seo.SeoMeta.page` for static pages,
  `seo.ProductPage.slug` → `Product.meta_title`/`meta_description` for
  products, `blog.Blog.slug` for posts) and updated only `title`/`description`.
- 637/640 matched and updated (59 pages + 578 products). 3 blog URLs
  (`built-for-the-way-india-cooks`, `everyday-cooking-made-effortless`,
  `why-triply-cookware-is-a-smart-choice`) don't exist as Blog rows in the DB
  at all — skipped, nothing touched for them. Flag to client/ask if those
  posts were renamed or never published.
- Ran `manage.py apply_seo` to bake the new copy into the static files —
  `git diff` confirms only the `<title>`/description/og/twitter meta lines
  changed per page, nothing else moved.
- Committed (`b6559c0`), pushed, and deployed. **Gotcha hit:** the deploy's
  SEO step re-bakes every page from the VPS's *own* database — updating only
  the local DB before pushing meant the deploy immediately overwrote the new
  copy with the VPS's still-old `SeoMeta`/`Product` rows. Fixed by running the
  same CSV-apply script against production's Postgres directly (DB backed up
  first to `/root/crystal_prod_db_backup_before_seo.dump` on the VPS) and
  re-running `apply_seo` there. Confirmed via curl against crystalcook.com.
  **Lesson:** any dashboard-sourced SEO change made locally needs the same
  update applied to production's database — pushing baked files alone is not
  enough, since the next SEO bake (every deploy) resets them from the DB.

## 2026-11-18 — Local environment mirrored to production

Pulled latest code from `techinfinitydevelopers/Crystal` (now at `ed3f6fe`), then
made the local checkout match the production VPS so changes can be tested
locally with confidence before deploying:

- Synced production's non-git media folders (`awards`, `blog`,
  `category-banners`, `page-sections`, `products` — ~127MB) from the VPS
  (`/var/www/crystal`) via `tar` over SSH.
- Dumped the production Postgres catalogue with `manage.py dumpdata`
  (excluding users/sessions/contenttypes) and `loaddata`'d it into a fresh
  local `db.sqlite3` — 11,255 records, 598 products. Old local DB kept as
  `crystal/backend/db.sqlite3.localbak`.
- Created a local superuser `admin` / `admin123` (dumps never include accounts).
- Added `crystal/backend/.env` with `DEBUG=True`, `PUBLIC_SITE_URL=http://localhost:4567`,
  `ALLOWED_HOSTS=*`. Real SMTP creds deliberately **not** copied — enquiry
  emails print to console locally instead of reaching `sales@crystalcook.com`.
- Local servers: static site `python -m http.server 4567` (repo root),
  dashboard `manage.py runserver 8000` — both left running.

Re-sync later the same way; the local DB/media will drift from prod as either
side changes.

## 2026-08-24 — Wood Range + Oil Pourer verification pass

**Commit:** `4db9f6a` Fix Oil Pourer hero images: carton dielines replaced with product photos

### Scope
Verify, for every SKU that has an Amazon link, that (a) the stored `amazon_link`
points at the right listing and (b) the website images show that exact product.
SKUs with no Amazon link were not touched.

### Wood Range — CPW-001…CPW-030
- 29 linked ASINs re-scraped from amazon.in (the previous `amazon-products/` data
  for these had been lost in a folder-wipe; the zip backup didn't have them either).
- All 29 titles match their sheet descriptions. **No mismatches.**
- CPW-026 has no Amazon link — skipped, untouched.
- Wording-only differences (same product, no action): CPW-010 listed as a
  9-compartment masala dabba vs sheet "9 Bowls"; CPW-020 listed as "Milano Tray
  with 3 Bowls" vs sheet "Store N Serve 3 pcs".
- CPW-014/015/016: amazon.in renders "Cuppo" as the `#productTitle` on all three
  tea-coaster children. Twister data confirms Square/Round/Cuppo respectively, so
  the sheet mapping is correct — Amazon's own title is the bug.

### Oil Pourer & Sprayer — COP-001…005, CLMK-017
- All 6 `amazon_link` values verified correct.
- **Defect found:** COP-001…004 used the packaging carton dieline artwork
  (8404×6004 flat print layout) as `hero.jpg` instead of a product photo.
- Fix: the correct product shot was already in each gallery as `g1.jpg`, so it was
  promoted to `hero.jpg`; the dieline was preserved as `carton.jpg` and moved to
  the last gallery slot. Byte-identical gallery duplicates were dropped
  (COP-001/002/003 each had `g2.jpg` == `g3.jpg`).
- CLMK-017 had `hero` pointing at a remote `m.media-amazon.com` URL with an empty
  gallery; the photo is now stored locally at `product-photos/CLMK-017/hero.jpg`.
  This listing genuinely has only one photo, so the empty gallery is correct.
- COP-005 needed no change.

### Verified
Dev server on :4567, `Product.html?p=cop-001` and `?p=clmk-017` both render the
correct product photo as the main image; `products.json` hero/gallery/link values
re-read from the served file.

### Housekeeping
`amazon-products.zip` refreshed — now 313 ASIN folders (was 284), covering the
newly re-scraped Wood Range and Oil Pourer data. This zip is the only copy;
the working folder is untracked and has been wiped three times.

---

## 2026-08-24 — Full-catalogue Amazon verification and image sync

**Commit:** `a423ae0` Localize 17 hotlinked product images and fix one contaminated gallery

A batch agent reported that concurrent scraping agents shared one browser tab
pool and that tabs were reassigned between `navigate` and extract, so a folder
could hold a different product's data than its name claims. That made every
scraped folder suspect, so all 309 were re-checked.

### Method
Stored `info.json` title vs the live amazon.in title, fetched over **curl with a
browser User-Agent**. curl has no tab-contention failure mode, and unlike
`urllib` it returns the full page (urllib gets a stripped variant with no
`#productDescription`, which had silently produced ~85 empty descriptions).
Diffs were classified by similarity ratio, because Amazon edits its own listing
copy and a strict compare over-reports.

### Results — 309 scraped folders
- 294 clean
- 4 reworded by Amazon, same product (`Haevy`→`Heavy`, `Dishwsher`→`Dishwasher`,
  `Cmand`→`Cm and`) — no action
- **11 genuinely contaminated**, all re-scraped over curl. Every one of the 11
  SKU↔`amazon_link` pairings turned out correct — only the scraped folder data
  was wrong, never the link.
- Of those 11, only **CLCL-002** had a wrong image live on the site; the other 10
  SKUs already had correct studio photos. CLCL-002 is re-synced.

### 13 folders that held only an error.txt
9 of the 13 error reports were **false** — same tab-contamination, reported as
"ASIN redirects to a different product". curl recovered all 9, and each title
matches its SKU name: CL-215, MKA921, MKA075, MKA941, MKA-094N, MKA942, CC-992,
CC-994, CWB-032. The other 4 are genuine 404s (delisted), confirmed as 404 rather
than robot-checks.

### Image sync
17 entries served hero/gallery from `m.media-amazon.com` hotlinks; all are now
local under `product-photos/<SKU>/`. Final audit: **531 products, 0 broken image
paths.** 9 hotlinks remain, every one on a product with no Amazon link, left
untouched per the standing instruction.

### Variants
29 variant groups, 95 products. 28 groups healthy — labels present, orders
unique, per-size heroes distinct.

### Dead links cleared — `ba58557`
`CL-804`, `CLMK-015`, `CWB042` pointed at ASINs returning a genuine 404, so their
`amazon_link` is now empty. Each keeps its page, name and local photos; the
"Available on: Amazon" link falls back to an Amazon search for the product name,
a path Product.html already handled, and Buy Now no longer carries a marketplace
URL. Verified: all three render, every image 200, no other entry references the
dead ASINs.

---

## 2026-08-24 — Gallery cleanup, videos wired, footer wordmark removed

**Commits:** `06e2e88` galleries · `a9a75b5` wordmark · `8b5e3fa` videos

### Galleries — `06e2e88`
- 126 gallery entries repeated a photo the product already showed (usually the
  hero listed again as a thumbnail). References dropped; files left on disk.
- 203 standalone products were showing fewer photos than their ASIN folder holds
  — 908 photos wired in.
- **Variant groups deliberately excluded.** A first pass enriched all products
  (1032 photos) and was reverted: Amazon serves one shared image set per size
  range, so a 20 cm folder also holds 32 cm photos with no reliable way to tell
  them apart. Enriching there would put the wrong size on the page.
- Correction to the earlier entry: the "28/29 variant groups healthy" claim came
  from a check that compared hero *paths* (always distinct, one per SKU folder)
  rather than image content. Several groups — vg-08, vg-09, vg-11, vg-13 — have
  always shared one photo across every size, matching what Amazon itself shows.
  Pre-existing, not introduced here.

### Footer wordmark — `a9a75b5`
The giant CRYSTAL wordmark is gone from all 62 live pages: markup, CSS (rule plus
two responsive overrides), and the three GSAP calls that filled the letters on
scroll and looped the wave layers. Footer now ends at the copyright bar.

Five files (Terms, Career, Privacy, CRYSTAL Light, index-old-v1) carry one extra
`}` in their CSS — verified against HEAD as pre-existing, left alone.

### Videos — `8b5e3fa`
48 products now have a video (was 10). Nine cutlery listings share one brand
video, stored once at `product-photos/_shared/` — copying it per SKU would have
added 145 MB of identical bytes. Playback verified on both a shared and a
per-SKU video; the hover magnifier correctly suppresses while a video shows.

`.git` is now 1.5 GB and GitHub warns about large files. If this keeps growing,
git-lfs or hosting video off-repo is worth considering.

### Not a defect (checked)
The in-app preview browser reports 404s for `proj.leo9studio.in` assets — 128
references across 59 pages, including a 68 MB AV film. The host actually returns
200; the preview browser blocks external origins. Real visitors load them fine.
Still a third-party dependency: if that staging server goes away, those assets
break.

### Needs a decision (not changed)
- **`vg-10`** (Extra Deep Kadai, rose gold handle) — CTP-EDK-002/003/004 have no
  Amazon link, hotlinked heroes, empty galleries, and 003 (26 cm) and 004 (28 cm)
  share one photo, so the size switcher shows the same image for both. Cannot be
  fixed from Amazon without a link.
- **`CTP-EDK-001`** (22 cm, has a link and local images) sits outside `vg-10`, so
  the size switcher on that group omits 22 cm. May be deliberate — 002-004 are the
  rose-gold-handle line and 001 is not.

---

## 2026-08-24 — Product image hover magnifier

**Commit:** `a7387aa` Add hover magnifier to the product image gallery

Inline zoom (Flipkart/Myntra style) rather than Amazon's lens + side panel, since
the PDP's right column holds the product info and a side panel would cover it.

- `.g-zoom` layer inside `#gMainWrap` repaints the current photo at 2.5x, offset so
  the point under the cursor stays under the cursor. The offset math accounts for
  `object-fit: contain` letterboxing, so it stays correct for non-square photos.
- Cursor is `zoom-in` (the native magnifying glass).
- The `zooming` class is set inside the mousemove handler, not on `mouseenter` —
  `mouseenter` does not reliably fire when the pointer is already inside the box.
- Suppressed while a video is playing; disabled entirely under `(hover: none)` so
  touch devices keep the plain image.

**Verified** at 1280x900: zoom engages with correct background-size/position on
COP-004; suppressed on CPW-001 with its video playing; at the 375x812 mobile preset
the layer is `display:none`, nothing is wired, and the cursor stays default. No
console errors, all gallery requests 200.

## 2026-08-25 — Home v3 page + Amazon wordmark on product pages

### CRYSTAL-Home-v3.html

A full re-build of the home page against the reference at
`proj.leo9studio.in/projects/crystal-wp/`, structure, copy and scroll
choreography included.

Built by a script (`scratchpad/home3/build/build_v3.py`) that swaps only the
body between the first section and the footer of `index.html`, so the support
bar, header, mega menu, search overlay, mobile menu, footer, enquiry wiring and
tweaks panel stay byte-identical to the rest of the site. The old home page's
own renderer script is dropped with the sections it built; two leftovers in the
kept half (the testimonial rail's drag handler and the `initGSAP()` call) had to
go with it or the page threw on load.

Sections and what animates:

| Section | Behaviour |
|---|---|
| Hero | Swiper `cards` stack of 5 videos, GSAP opens it to 100vw/100vh, then swaps to a `fade` loop |
| Since 1971 | Pinned; scroll drives a vertical parallax Swiper and fills the sentence word by word |
| About | Halves fly in, image morphs circle to rectangle, four counters, red line drawn |
| Our Brands | Accordion recolours the section + CTA and refilters the gallery per brand |
| Trusted Partners | 12 logos, grayscale until hover |
| Made in India | Pinned; the inline India map zooms out from a close crop as the dark panel slides in; five tabs drive its slider |
| Resources | Three blog cards, one featured spanning two rows |
| Pre-footer | Image parallax |

Notes worth keeping:
- `SplitText` and `DrawSVG` are premium GSAP plugins. Neither is used: the words
  are split by a small local walker, and the red line animates `strokeDashoffset`
  directly (which is all the reference's DrawSVG call did anyway).
- Every pin is desktop-only via `gsap.matchMedia("(min-width: 1025px)")`. Below
  that the sliders autoplay, which is what the reference does and what keeps iOS
  Safari from fighting pinned sections.
- A vertical Swiper sizes its slides from its container, so an auto-height
  container makes the two chase each other. `aspect-ratio` on the mobile wrap
  grew the page to 26,000,000px; an explicit `height` fixed it.
- The nav pill is transparent until scrolled, which was fine over the old light
  hero but hid the red wordmark against dark video. This page floats the light
  pill from the start.

Assets: 66 files pulled into `home-v3-assets/`. The host answers a JS challenge
with an HTML body even for `.jpg` URLs, so downloads are validated by their first
bytes; the session cookie from a browser that solved the challenge is what gets
curl through. The 68 MB hero film was re-encoded to 12 MB (1280px, CRF 26, no
audio, faststart) and the master is gitignored.

**Verified** at 1440x900: pins created at 870-4470 (split) and 7866-10366 (map),
13/27 words filled at scrollY 2600, map panel mid-slide at 9200, accordion switch
to SparkMate repainted the section to `#6E1A8F` and swapped the gallery to its 5
photos with the CTA pointing at `Brand-SparkMate.html`, counters ended at
50/2000/1000/10Cr. At 390x844: no pins, no horizontal overflow
(`scrollWidth === 390`), hero legible. No console errors at either size.

### Amazon wordmark on product pages

`Product.html` and `enquiry.js` now show the Amazon logo where the word "Amazon"
was printed: in the "Available on:" row and in the Buy Now marketplace modal.

- `brand-logos/amazon.svg` — the official wordmark, 5.5 KB. It shipped without a
  `viewBox`, so it would not scale to a CSS height; one was added from its
  width/height.
- The modal inverts its rows on hover, which would swallow a black wordmark, so
  logos there sit on a small white chip.
- `.mk-row img` was `22x22` square; wordmarks are ~3:1, so it is now
  `height:20px; width:auto`.
- If the file is ever missing the `onerror` handler puts the word "Amazon" back,
  so the link never renders empty.

**Verified** on `Product.html?p=CNS-756`: the logo loads (603x182 natural,
renders 63x19), the link still points at `amazon.in/dp/B0FHKWJ46X`, and Buy Now's
`data-mk` carries the logo path.

### About page — hero and legacy media swapped

The film moved into the hero and the couple cut-out moved into the legacy box.
Both containers needed their inner rules adjusted rather than just their `src`:

- `.hero-couple` was styled for a cut-out (`drop-shadow`, `height:auto`). The
  video gets `aspect-ratio: 16/9`, `object-fit: cover`, rounded corners and a
  real box shadow instead.
- `.legacy-video` is a 16/9 frame with `object-fit: cover`, which would crop the
  couple at the shoulders. The image uses `contain` on white.

**Verified** at 1440x900: hero holds `about-vid.mp4` at 820x461 with
`readyState 4`; legacy holds `hero-couple.webp` (810x656 natural) contained in a
1098x617 frame. No stray `<video>` left in `.legacy-video`, no stray `<img>` in
`.hero-couple`.

## 2026-08-25 (2) — Home v3 scroll fixes, About hero cleanup, git-lfs

### Home v3 — scroll and section sizing

The user reported scroll not working properly and sections looking off.
Three causes, all fixed in the build sources and regenerated:

- **Lenis removed.** Its 1.1s eased scroll fought the wheel on the pinned
  sections; nothing else on the site uses it. The page now scrolls natively.
- **Pinned sections were not viewport-sized.** `split3` (704px) and `map3`
  (941px in an 800px viewport) pinned with the next section showing beneath /
  the heading cut off. Both are now exactly `100vh` on desktop; `map3-right`,
  `map3-left` and `brand3-right` are capped with `min(..vh, ..px)` instead of
  `calc(100vh - var(--v-hdr))`, which had assumed a reserved header.
- **Pin distances shortened** - 4 viewports for 4 slides read as a dead
  stretch; now 0.6x (split) and 1600px (map).

Mobile keeps `height:auto` via the ≤1024px block (the pins never run there).
Verified 1280x800: both pins land (770→2690, 5713→7313), doc 12141→9884,
split and map each fill one clean screen. 390x844: no horizontal overflow,
sections stack, sliders autoplay.

### About page

- Hero's three floating product bubbles removed (markup + intro tween).
- `CRAFTING EVERYDAY ESSENTIALS WITH CARE` fixed at 54px on desktop
  (mobile clamps below 760px unchanged).
- Awards & Recognition: the three stock certificates ("Kristen Kennedy",
  an e-commerce course template) removed - fake-looking credentials on a
  live page. The real HomeShop18 STAR Award now sits in a captioned card.
  Real certificates can be dropped in when the user supplies them.

### git-lfs

`git lfs install` run; `*.zip`, `*.7z`, `*.psd` tracked in `.gitattributes`.
The site-served media (`.mp4`, product photos) is deliberately NOT tracked:
the static site deploys straight from this repo and a host that does not
fetch LFS objects would serve pointer files - every video on production
would break. The 2.4 GB history predates LFS and only shrinks with a
history rewrite + force push, which needs its own decision.

## 2026-08-25 (3) — Home v3: pinning removed entirely

Second scroll complaint on desktop. Root call: pinned sections read as
"scroll is stuck" no matter how they were tuned, so both pins are gone.
The page now scrolls natively end to end (document went 12141px -> 6364px,
0 pin spacers):

- Since-1971: slider autoplays with its vertical parallax; the sentence
  still fills word by word, scrubbed to the section scrolling past
  (`top 75%` -> `bottom 45%`), halves fly in on entry.
- Made in India: the map still settles from a zoomed crop and the panel
  slides in, scrubbed to entry (`top 85%` -> `top 15%`) instead of a pin.
- About/Brands: entry animations are one-shot `once:true` timelines now,
  not scrubbed, so nothing feels tied to the wheel.

Testing note for the future: the site CSS has `scroll-behavior: smooth`,
so a plain `scrollTo()` in a background tab never advances (rAF throttled)
and reads back the old scrollY - it looks exactly like broken scrolling.
Use `behavior:"instant"` when driving scroll from the tools.

## 2026-08-25 (4) — v3 goes live as index.html; all h1/h2 at 54px

### v3 is the home page

`CRYSTAL-Home-v3.html` is gone; its content is `index.html`. Since the
builder used to take its shell from the old `index.html` - which no longer
exists - the pre-v3 page is kept as `home-v3-src/shell-donor.html` purely
as the shell source.

The whole build now lives in the repo at `home-v3-src/` instead of a
scratch folder: `v3_main.html`, `v3.css`, `v3.js`, `india-map-inline.svg`,
`shell-donor.html`, `heading-size.css` and `build_v3.py`. Paths are
relative, so `python home-v3-src/build_v3.py` regenerates `index.html`
from anywhere. **Do not hand-edit index.html** - it is generated.

### Heading size

Every `h1`/`h2` across all 68 pages renders at **54px**, from a block
appended to each page's stylesheet (so it beats the per-section `clamp()`
scales without hunting them down). Below 900px it steps to
`clamp(32px, 8vw, 46px)` - 54px in a 360px viewport overflows any
multi-word heading. `home-v3-src/apply_heading_size.py` re-applies it to
every page; the v3 builder folds the same file in so a rebuild keeps it.

Two overflow fixes came out of this:
- `overflow-wrap: break-word` on headings and `min-width: 0` on the v3
  flex columns - a flex child defaults to `min-width:auto` and widens its
  track rather than wrapping, which pushed the map panel past the viewport.
- `.v3 { overflow-x: clip; }` - the red-line SVG is deliberately oversized
  (viewBox runs to x=2006) and the entry animations start elements off to
  the right, which grew a 130px horizontal scrollbar. `clip`, not `hidden`,
  so no scroll container is created.

**Verified** at 1280x800 on index/About/Cookware: every h1/h2 computes to
54px, `scrollWidth` 1265 vs 1280 viewport (no horizontal scroll). At
390x844: 32px headings, `scrollWidth` exactly 390.

## 2026-08-25 (5) — About: The Crystal Story cards halved

Each milestone was a full-width card with a 2:1 photo and a two-column
body, so one card filled the screen. Now two fit per viewport:

- `.ms-row` becomes `grid-template-columns: repeat(2, 1fr)` (single column
  under 860px) instead of a vertical flex stack.
- Photo goes 2:1 -> 16:9 and `object-fit: contain` -> `cover`; contain left
  letterbox bars once the card narrowed.
- `.ms-body` stacks instead of sitting metric-beside-text; icon 52->40px,
  metric 33->22px, heading 20->16px, copy 15->13.5px.
- The red rail is hidden: it ran down the left of a single column and no
  longer threads the dots in a two-column layout. Each card keeps its dot.

**Verified** 1280x800: two 542x483 cards per row, `scrollWidth` 1265.
390x844: single column, 415px cards, `scrollWidth` exactly 390.

### Deploy confirmed

Live `index.html` is now 371754 bytes (`last-modified` 06:55 UTC) - the v3
page. The earlier check that showed 104875 bytes was the pre-push build.

## 2026-08-25 (6) — Awards & Recognition restored and gridded

The three certificates are back at the user's request (I had pulled them
as stock-looking placeholders; that call was theirs to make). The section
also stopped leaving two-thirds of its width empty:

- `.ritems` is a `1.35fr repeat(3, 1fr)` grid instead of a flex row, so
  the award card and the three certificates fill the row - 2-up under
  980px, single column under 560px.
- Certificates get their own card treatment (`.cert-card`) matching the
  award card, each image `width:100%; height:120px; object-fit:contain`
  so the landscape scans fill their card without distortion.
- Trophy fixed at 120px so all four cards share a height; hover lift added
  to match the story cards.

**Verified** 1280x800: four cards at 324/240/240/240px, all 154px tall,
row 1114px wide, `scrollWidth` 1265. 430px: single column, no overflow.

## 2026-08-25 (7) — Legacy cut-out scaled down

The couple cut-out was filling the full-width 16:9 frame the video used to
occupy, so it rendered larger than anything else on the page. The frame now
sizes to the artwork instead of the column:

- `.legacy-video:has(img)` caps at `min(560px, 100%)` and switches to 4:3,
  centred with `margin: ... auto 0`. The video keeps the full-width 16:9
  frame - the rule only matches when the box holds an image.
- Inner padding added so the cut-out is not flush against the border.

**Verified** 1280x800: box 560x420 (was 1114x627). 430px: 358x269, no
horizontal overflow.

## 2026-08-25 (8) — LI010 removed from the site

The user first asked for "L0101", which matched nothing anywhere - no SKU,
no id, no reference in any file. Rather than guess, the eight `L*` SKUs were
listed back; the intended product was **LI010 - CRYSTAL MULTI SPARK LIGHTER**.
(It was already on the open-questions list: absent from the client's latest
lighter data.)

Removed:
- `product-data/products.json`: 531 -> 530 entries.
- Database: 1 Product, 9 ProductImage, 2 ProductSpecification,
  1 ProductMarketplaceLink (531 -> 530 products).
- `product-photos/LI010/` - 9 files.

Safe to remove outright: `variant_group` was null, so no sibling size
depended on it, and no `.html`/`.js` file referenced the SKU (the category
pages are driven entirely from products.json).

**Verified**: Kitchenware-Lighters.html no longer mentions LI010 and lists
the remaining 9 lighters. `Product.html?p=li010` no longer resolves to it -
it falls back to the first product rather than erroring.

Recoverable from git history if the client wants it back.

## 2026-08-25 (9) — Split slider re-synced to scroll; heart meets the footer

### Since 1971: the photo now moves with the sentence

Dropping the pin left the slider on its own autoplay timer while the words
still filled on scroll, so the two ran out of step. Both are now read off a
single `ScrollTrigger` progress value in one `onUpdate` - the slider's
`setTranslate` and the word fill - with no pin, so the section still
scrolls past normally.

**Verified** at 1280x800, scrollY 740 (mid-pass): 14/27 words lit and the
slider at slide 2, wrapper translated -1200px. Stepping progress 0 -> 1
walks the wrapper 0 -> -2400px in even increments.

### Pre-footer heart

It was being clipped by the footer: a `y: 110` parallax pushed it past the
section's `overflow: hidden`. Now the section drops its bottom padding (the
text column carries its own), the columns align to the bottom, and the
parallax runs `from y:120` to 0 ending at `bottom bottom` - so the heart
rises into place and its lower tip lands exactly on the footer edge as the
page bottoms out.

### Trusted partners - checked, no action needed

All 12 logos load: 10 SVGs (each a self-contained wrapper around an
embedded base64 raster - no external references to leo9), plus
`Smart_Bazaar_logo.png` and `unnamed.webp`. Measured `complete: true` and
`naturalWidth: 254` for every one. An earlier reading of 0 was the pane
mid-load, not a broken asset. The set matches the reference page exactly.

## 2026-08-25 (10) — Heart no longer sinks into the footer

The scrubbed parallax left the heart wherever the tween happened to be when
scrolling stopped, which parked its lower tip ~120px inside the footer. Two
changes make the resting position unconditional:

- The entry is a one-shot (`once: true`) rather than a scrub, and carries
  `immediateRender: false` + `clearProps` - so the offset is never applied
  unless the tween actually runs, and is removed once it has. If the tween
  never fires (reduced motion, a fast jump to the bottom, a JS failure) the
  heart still sits where CSS puts it, instead of stranded mid-tween.
- Mobile: stacked, `.pre3-right` keeps `margin-bottom: 0` and caps at 460px,
  and `.pre3-left` drops the bottom padding it needs in the two-column layout.

**Verified** 1280x800 at page bottom: image bottom 174, footer top 174 -
gap exactly 0, transform `none`. 390x844: gap exactly 0, image 360x274,
`scrollWidth` 390, and the heart reads as resting on the footer edge in a
screenshot.

## 2026-08-25 (11) — Heart rests 10% above the footer; map panel heading sized

### Pre-footer heart

Clarified requirement: the heart should *rise as you scroll* and come to rest
with its lower tip **10% of its own height clear of the footer**, not flush
against it.

- The 10% lift lives on the artwork: `.pre3-right img { transform:
  translateY(-10%) }`. A percentage translate resolves against the element's
  own height, so it holds at every viewport without a magic pixel value, and
  it leaves `.pre3-right` free for the scroll tween.
- The rise is a scrub from `y: 140` to 0, ending at `endTrigger: "#footer",
  end: "top bottom"` - when the footer reaches the bottom of the viewport,
  roughly a footer's height (627px) before the page bottoms out. That margin
  is what guarantees the travel has finished by the time scrolling stops;
  the earlier `end: "bottom bottom"` never completed, which is how the heart
  kept ending up parked inside the footer.

**Verified** at the page bottom, tween at progress 1: 1280x800 - image 463px
tall, gap 46px = **10.0%**. 390x844 - image 274px tall, gap 27px = **10.0%**.

### "Available In Multiple Countries"

The site-wide 54px heading rule was applied to a heading sitting in a
half-width dark panel, where it wrapped to three lines and crowded the
slider. Overridden to `clamp(22px, 2vw, 30px)` for that panel only - now
25.3px, one line, 353px inside a 432px panel.

## 2026-08-25 (12) — Heart overlaps the footer by 10%

Correction to the previous entry: the tip should not stop *short* of the
footer - the bottom **10% of the heart sits over** the footer.

- `.pre3-right img { transform: translateY(10%) }` (was `-10%`). The
  percentage still resolves against the image's own height, so the overlap
  stays 10% at every viewport.
- `.pre3` changed from `overflow: hidden` to `visible` and given
  `position: relative; z-index: 2`, with `z-index: 3` on `.pre3-right` -
  the footer comes later in the DOM and would otherwise paint over the part
  that now hangs into it.
- The scroll rise is unchanged: scrub from `y: 140` to 0, finishing when the
  footer reaches the viewport bottom.

**Verified** 1280x800 at page bottom, tween at progress 1: image 463px tall,
bottom at 220, footer top at 174 - **46px overlap = 10.0%**. Mobile uses the
same percentage rule; the identical mechanism measured exactly 10.0% at
390x844 in the previous build (only the sign differs). The browser pane hung
before I could re-measure 390px on this build.

## 2026-08-25 (13) — Reveals made fail-safe, split pinned, nav inverted, brand tiles

### Trusted Partners was blank

A `gsap.from({opacity: 0})` hides its target the instant the page parses. If
the trigger then never fires - images loading late shift the layout past the
start point, a reload lands mid-page - the content stays invisible. That is
what emptied the section. Every one-shot reveal now carries
`immediateRender: false` + `clearProps`, so the hidden state is only applied
while the tween actually runs, and starts were relaxed (85% -> 92%). A
`unhideStragglers()` net runs at load and 2.5s after: anything still under
0.05 opacity gets its transform and opacity cleared.

### Since 1971 pinned again

At the user's request the section now holds the viewport while the photo and
the sentence advance together (`+= 2.2 * innerHeight`), then releases. Pin is
applied only above 1024px - a held viewport fights touch scrolling.

### Nav

Reverted to transparent over the hero, light pill on scroll (`.scrolled`
lands past 30px). The red wordmark and dark links would disappear into the
footage, so while transparent the logo is `brightness(0) invert(1)` and the
links, icons, outline button and burger bars go white, all with a .35s
transition back.

### Hero weight

Five `<video>` elements all pointed at the same 12 MB file and all autoplayed
- five decoders for one visible frame, since the back four are only ever seen
as a sliver behind the top card. Now one player (the card the stack opens on)
plus four stills from a poster frame extracted with ffmpeg. That is 48 MB of
redundant video decode removed from every page load.

### Brand pages

Portfolio tiles: 4 per row -> 3, square instead of 4/5, and `object-fit`
`cover` -> `contain` with padding, because cover was cropping the product out
of frame (pans losing their handles). The full-tile dark scrim shrank to a
band behind the label, which is all it was ever for.

**Verified** by serving and parsing the built file: 1 `<video>`, 5 poster
refs, pin present, transparent-nav rule present, 4 `immediateRender: false`,
the unhide net present, the 10% heart overlap intact, and the v3 script
parses clean (15583 chars). All four brand pages carry both tile changes.
The browser pane hung throughout this round - the five-video hero is the
likely cause, and is exactly what got removed - so no live screenshot yet.

## 2026-08-25 (14) — git-lfs: probed, and ruled out for now

Asked to set LFS up. Found it was already half-configured and doing nothing:
`.gitattributes` tracked `*.zip`, `*.7z`, `*.psd`, and the repo contains no
file of any of those types. Actual LFS objects: **0**.

The repo carries **1,733 MB** of tracked media in the working tree - 2,624
jpg (1,054 MB), 61 mp4 (629 MB), 118 png (35 MB), plus webp/jpeg/gif/svg.
Pack size 2.02 GiB.

Before moving any of that, one unknown had to be settled: the deploy's build
config lives outside the repo, so whether it runs `git lfs pull` was
unknowable by inspection. Probed with a single 51 KB file
(`home-v3-assets/video/hero-poster.jpg`).

**Result: it does not.** After the deploy carrying the LFS commit landed, the
host served **130 bytes** - the pointer file - with no `content-type` match
and no `last-modified`. Every LFS-tracked image would render broken.

Reverted immediately; confirmed the real 51189-byte JPEG is served again.
LFS objects back to 0, `.gitattributes` restored.

Two things would have to be true before this is worth revisiting:
1. The deploy fetches LFS objects (a build command running `git lfs pull`,
   or a Dockerfile that installs git-lfs).
2. LFS storage is paid for - GitHub's free tier is 1 GB storage and 1 GB
   bandwidth per month, and this repo would need ~1.7 GB plus fresh
   bandwidth on every deploy.

## 2026-08-25 (15) — The Since-1971 pin never actually existed

Checking the live site rather than the built file caught this: the pin was
in the code but `ScrollTrigger.getAll().filter(t => t.pin)` came back empty,
and the trigger's range was the mobile one (start 180, end 1152) on a
1280px-wide desktop viewport.

Cause: `matchMedia("(min-width: 1025px)").matches` was read once, inline, at
script execution. Whatever the width happened to be at that instant got
baked into `start`, `end` and `pin` forever. A page that first renders narrow
- a restoring window, a slow layout, a device rotation - permanently gets the
mobile branch.

Rebuilt through `gsap.matchMedia()`: a pinned trigger inside `mm.add(DESK)`,
an unpinned one inside `mm.add(MOB)`, both calling one `splitProgress(p)`
that drives the slider and the word fill. GSAP now re-evaluates on resize and
kills the other branch's trigger.

**Verified** by resizing the live page **without reloading**: at 731px, 0
pins and the mobile range; resized to 1280px, `pins: 1`, range 800->2560,
one `.pin-spacer` in the DOM. Scrolled through the pin - section top stays at
0 while the slider tracks progress (0.11/0.51/0.91 -> -273/-1227/-2182px).

Word fill could not be re-measured here - its 0.15s tweens need a real ticker
and the preview pane throttles - but the code path is unchanged from the
build where it measured 14/27 at mid-scroll.

Also confirmed live in the same pass: Trusted Partners is **12/12 loaded and
12/12 visible** (the invisible-reveal fix holds), hero is 1 video + 4 stills,
nav is transparent at the top.

## 2026-08-25 (16) — Dashboard prepared for deployment

The Railway project turned out to run **one** service - the static website.
The dashboard was never deployed; it existed only on the local machine. That
is why `python` was not found in the console the user tried: no `requirements.txt`
at the repo root means that container has no Python at all.

Prepared the backend to run as a second service. Repo-side changes:

- **`requirements.txt`** - added `whitenoise`. With `DEBUG=False` Django serves
  no static files, and `config/urls.py` only calls `static()` while DEBUG is on,
  so the admin would have loaded completely unstyled - including the Crystal
  theme built earlier.
- **`config/settings.py`**
  - WhiteNoise middleware directly after SecurityMiddleware.
  - `STORAGES` using `CompressedStaticFilesStorage`. Deliberately not the
    manifest variant: it fails the whole deploy if any stylesheet references a
    file that is not present, and Jazzmin ships a few such references.
  - A production block, all conditional on `not DEBUG`: SSL redirect, secure
    session/CSRF cookies, HSTS, nosniff, and `SECURE_PROXY_SSL_HEADER`. That
    header is load-bearing - Railway terminates TLS at its edge and forwards
    plain HTTP, so `SECURE_SSL_REDIRECT` without it is an infinite redirect.
  - A hard failure if `SECRET_KEY` is still the `django-insecure-` placeholder
    while DEBUG is off. A deploy that fails loudly beats one that silently ships
    forgeable session cookies.
- **`Procfile` / `railway.toml`** - `collectstatic --no-input` alongside migrate.
- **`dashboard-seed.json`** - 5,418 records (530 products, 2,474 images, 1,956
  specs, 317 marketplace links, 95 variants, 41 categories, 4 brands) for
  loading into Postgres. Excludes `auth.user` on purpose so no password hash
  goes into git; the superuser is created on the service instead.
  Note: `dumpdata -o` writes in the Windows locale encoding and produced invalid
  UTF-8 (a smart quote at byte 24005). Regenerated with `PYTHONUTF8=1` and stdout
  redirection.
- **`DEPLOY.md`** - the six dashboard-side steps, which need account access.
- `.gitignore` - `staticfiles/`, rebuilt on every deploy.

**Verified**: local `check` clean with DEBUG on; production simulation down from
6 warnings to 1 (HSTS preload, which should not be enabled casually); the
placeholder-key guard raises as intended; `collectstatic --dry-run` collects 254
files.

Two things called out in DEPLOY.md that cost data if skipped: Postgres must be
added (SQLite lives in the container and is wiped every deploy), and a volume
mounted at `/app/media` (or dashboard-uploaded photos vanish the same way).

## 2026-08-25/26 (17) — The dashboard becomes usable, and variants become real

The client's ask, in their words: the dashboard should show what the site
shows — one product with its sizes, each size's own photos and video — and it
should look like Shopify rather than a Django form. Along the way five things
turned out to be broken in ways that would have bitten on first real use.

### Variants: 29 groups collapsed, website untouched

`products.json` was already flattened — every size its own entry, joined only
by a shared `variant_group`. The dashboard had imported that shape, so an
eight-size kadai was eight separate products, each with one decorative
one-row variant, and **none of the 2,474 photos was linked to a size**.

Measured what actually differs inside a group before designing anything:
brand, category, subcategory, collection and gst_pct never differ; name, sku
and highlight differ in all 29; description in 27; tags in 22; **the Amazon
link in 19** — most sizes are listed separately on Amazon; mrp and features in
12; match_tier in 9; video in 7. `ProductVariant` could express none of it, so
collapsing without enriching it would have flattened every size onto the
parent's values and destroyed real data.

- `ProductVariant` gained sku (a full SKU, not a suffix — `LI008` does not
  start with its parent `LI007`, and all 29 groups fail that reconstruction),
  display_name (the names are irregular enough that rebuilding them from parts
  guarantees diffs), highlight, description, tags, features, amazon_link,
  price, video, video_url, image_url, match_tier, is_active. The JSON fields
  default to None, not to an empty list, so "not set" stays distinguishable
  from "genuinely empty" — the whole inherit-from-parent rule rests on that.
- `ProductSpecification` gained the same nullable variant FK `ProductImage`
  already had; 3 groups need per-size filters.
- The serializer stopped building one shared dict and stamping it onto every
  variant; each field now resolves variant-first, product-second.
- `collapse_variant_groups.py` folded all 29 groups. Siblings are deactivated,
  not deleted: `EnquiryItem.product` is SET_NULL, so deletion is the one
  operation a buggy re-point could not be undone from, and the exporter
  already filters on is_active.

**Result: 530 to 464 active products, 29 parents holding 95 sizes, 304 photos
now carrying their size (from zero).** The website is byte-identical — same SKU
set, same key set per entry, same values including every hero, every ordered
gallery, filters, variant_label, variant_order and id. Verified twice: by the
command's own before/after diff, and independently against the shipped file.

The command **refused two groups on its first pass** rather than corrupt them:
four sizes owned no photo rows and drew their picture from a remote URL that
differs per size, so collapsing would have resolved them to the parent's
photo — a different product. That refusal is why `ProductVariant.image_url`
exists.

### Five bugs found, each of which bites on first real use

1. **491 products could not be saved at all.** image_url and video_url were
   URLFields but hold site-relative paths like `product-photos/CL-414/hero.jpg`
   — the form rejected the value the site itself had put there, with "Enter a
   valid URL". They are CharFields now with a validator that takes a URL or a
   site path. Measured across every active product: 491 unsaveable before,
   **0** after.
2. **The phantom "product doesn't exist" banner.** `image_preview` emitted the
   relative path raw into an img src; the browser resolved it against
   `/admin/products/product/` and Django's legacy catch-all read the result as
   an object id. The failed lookup queued a message that surfaced on the *next*
   page, which is why it looked unrelated to whatever the admin was doing. It
   fired once per thumbnail, so a full changelist ran up to a hundred wasted
   change_view calls.
3. **Sizes and photos sat on mutually exclusive tabs** — `changeform_format`
   was `horizontal_tabs` — so an admin could never see a size and its photos at
   the same time. That was also the strip of nine red tabs the client objected
   to.
4. **Three CSS rules were theming nothing.** There is no `.submit-row` in this
   admin (jazzmin renders `#jazzy-actions`), so the guard keeping Delete
   distinct from Save had never once fired and both were solid red;
   `.object-tools a` outranked `.btn-outline-secondary`, so History was red
   too; and every select2 rule targeted `--default` while jazzmin uses
   `--admin-autocomplete`.
5. **Paired form fields collapsed.** Django renders `('brand', 'category')` as
   one row of label/field/label/field, all `.col-auto`. The four related-widget
   icons made the first box wide enough to push Category's input onto the next
   line, leaving its label beside nothing and Collection name with no visible
   input at all. Now a grid: 7 multi-field rows, 0 broken.

### The dashboard itself

- Tags was a bare JSONField with no widget — the client was typing
  `["Lemon Squeezer And Opener", ...]` by hand, brackets and quotes included.
  Now a chip input, rendered server-side so it survives with JS off, and
  `clean()` accepts JSON or plain comma text.
- Sizes render as cards, each with its own SKU, photo strip, video, Amazon
  link and price; photos render as a grid grouped under the size they belong
  to, with click-to-set-hero and drag or arrow-key reordering.
- A deprecation warning gave up the root cause of a fight the theme had been
  losing: jazzmin renders `data-bs-theme="dark"` unless told otherwise, and on
  Bootstrap 5 that one attribute decides every colour. Setting
  `default_theme_mode` to light fixed it at the source, instead of overriding
  some forty Bootstrap variables to undo it.
- Responsive at 320/390/768/1024/1440. The change form measured 462 against
  390 before, and the changelist 1340 against 768; both traced to select2's
  absolutely-positioned mirror select.
- Product search is live as you type, debounced to one request for a
  six-character query, with filters, ordering and the paginator preserved.
- The product code reads `Code: MKA940` in the dashboard, exactly as the site
  prints it.

### Enquiries: nobody was receiving them

Asked for a thank-you email to the customer. Found that **the form had never
sent anything anywhere** — it showed "Enquiry submitted successfully" with a
reference number while the payload went to console.log, behind a TODO about
choosing a backend. Every enquiry made through the site was lost, which is why
the dashboard read zero. The receiving endpoint already existed and was simply
never called.

The form posts to it now, and two emails go out: a thank-you to the customer
quoting their reference and what they asked about, and a notification to the
team with reply-to set to the customer. Email failure never fails the
submission — an enquiry that reached the database is a won lead. Equally, the
page no longer claims success when the request fails; it says so and offers the
phone number. Verified against a deliberately unreachable API: one POST
attempted, success screen withheld, honest error shown.

CORS now lists the website's origin; without it the browser blocks the POST
before it is ever sent. **Delivery still needs SMTP credentials in the
environment** — until they are set Django's console backend applies, which is a
safe no-op, and the enquiry is still stored.

### Site-side fixes in the same stretch

- The pre-footer heart overlaps the footer by 10% of its own height, and its
  white outline was landing on black and reading as a shape cut adrift. The
  backdrop is the artwork's own silhouette in the section red, grown a few
  pixels, so it tapers exactly as the heart does rather than showing square
  corners. Composited against black, the outermost pixel at the tip is now
  (237,50,55).
- Brand portfolio tiles are filled by their photo — the 1.5px border and up to
  20px of padding are gone.
- The Overview copy on every product page was centred against a media column
  fixed at 4/5 and roughly twice its height, so it floated about 250px below
  its own heading. Aligned to the start: the gap is 36px now and the copy
  begins level with the photo. An empty `#ovIntro` paragraph — never written
  to — went with it.

### Still outstanding

- **The production database has not been collapsed.** Everything above ran
  against the local DB; production still holds the flat 530-product shape, so
  the client still sees seven separate Tope rows. The command is proven and
  reversible but writes to a live catalogue, so it waits on their say-so.
- **SMTP credentials** for the enquiry emails.
- **The publish button** — dashboard edits still need `export_to_json` plus a
  commit and push by hand. The design is in the plan; the code is not written.
- git-lfs remains ruled out: the deploy does not run `git lfs pull`, so an
  LFS-tracked image is served as a 130-byte pointer.

## 2026-08-26 (18) — Headings come down to 37px

The client asked for `font-size: 37px !important` on every h1 and h2 across the
site. A site-wide heading block already existed — it had pinned them at 54px —
so this was a change to that one rule rather than 68 separate hunts.

Changed in all 68 pages **and** in the three files the home page is generated
from: `home-v3-src/heading-size.css`, `apply_heading_size.py` and `build_v3.py`.
Without that second half the next `build_v3.py` run would have silently put
`index.html` back to 54px, and it would have looked like the change had been
reverted by hand.

The phone step came down with it, `clamp(32px, 8vw, 46px)` →
`clamp(26px, 6.4vw, 34px)`: 37px still overflows a multi-word heading in a
360px viewport, so the mobile branch stays proportional rather than being
dropped.

One heading keeps its own smaller cap — the map panel's
`clamp(22px, 2vw, 30px)` — because that is the exact text the client asked to
shrink earlier ("Available In Multiple Countries"). Raising it to 37px now
would have undone a request rather than fulfilled one.

**Verified** at 1280px on seven page types (home, About, Product,
All-Products, Contact, Enquiry, Blog): every heading measures 37px, 43 of 43
across those pages, with the single intentional exception above. 0 files still
contain `font-size: 54px`. Re-running the home builder still emits 37px. The
staged diff is exactly six lines per file and nothing else.

## 2026-08-26 (19) — Category pages get a banner hero

The client supplied a banner photograph for the Tripro category page and will
supply one per category. The photograph is ~5:1 — very wide, very short — and
that shape, not taste, ruled out both obvious placements. As a background for
the existing 92svh hero it magnifies about three and a half times and shows a
blurry slab of one pan. As a strip under the nav it is ~250px on a 1280 screen
with half of that behind the transparent header, and the page opens with
decoration before it says what it is.

So the photograph became the hero: the section came down to a band the picture
can fill, and the copy moved from centred to left, into the counter and steam
the photographer already left empty. The copy does not depend on that emptiness
holding — the scrim runs to solid white behind it.

### The crop is measured

Only ~987 of the 1980 source pixels are ever on screen, so the choice of which
half to keep is the whole composition. Per-column brightness and edge energy
put the empty counter at 5–45% and the entire subject at 60–100%. Three
candidates were rendered and compared: 62% cuts the right pan in half, 86%
brings a jar in against the frame, 79% keeps both pans and the hob.

### Two bugs that only appear once a photograph is behind the text

1. **The nav landed on the picture.** The header is `fixed`, transparent and
   dark-texted (`#1A1A1A`); with a white hero this never mattered. A top wash
   now covers the nav strip and fades out below it.
2. **On phones the foot fade swallowed the subject.** Stacked, the band is a
   third of the height and the pans sit in its lower half, so the desktop
   bottom fade erased them. The narrow layout got its own treatment: a 2:1 crop,
   a hairline foot fade, and the copy clearing the picture rather than tucking
   under it — an overlapping eyebrow was landing on bare photograph.

Contrast is measured by compositing both gradients over the real photograph and
finding the worst pixel under each piece of text: nav links 12.1:1, headline
14.3:1, body copy 5.1:1, eyebrow 4.0:1, against AA minimums of 3.0 and 4.5.

The asset ships as WebP with a JPEG fallback — **1278 KB to 60 KB**, which
matters because it is the first thing the page loads.

### The other forty-four pages

45 pages share one hero shape, so `home-v3-src/apply_category_banner.py` does
the whole job for one page from a photograph: encodes the asset, scores the
crop, writes the CSS and markup, and reports contrast.

Its weighting needed a correction worth recording. Scoring a quiet copy area
first, it chose a crop holding **25% of the subject** — a beautifully readable
photograph of an empty worktop. The scrim already guarantees the text, so
quietness is a tie-breaker and coverage is the goal. Reweighted, it
independently picks **84%** for the Tripro banner against the 79% chosen by
hand — same coverage, less than half the edge business, nothing touching the
frame — so Tripro moved to it.

Re-running is safe: a converted page keeps its markup and takes only the new
picture and crop. Verified against Tripro (only the two focus values changed)
and the markup path was exercised on an unconverted page and reverted.

**Note for anyone verifying this visually:** the browser-pane screenshot tool
degraded during this work and returned blank captures for pages that had
rendered correctly minutes earlier, including ones it had already photographed.
DOM measurement and offline compositing were used instead. Do not read a blank
capture as a broken page without checking `getBoundingClientRect` and
`img.complete` first.

### Ten more pages, and a real flaw in the crop scorer

Ten further category pages took their own banner: cast iron, non-stick,
non-stick mini, sandwich-bottom steel, hard anodised, lighters, knives,
peelers, chopping boards and trolleys.

The scorer was wrong in a way the first page had not exposed. It maximised how
much of the subject sat **inside the frame**, which is not how much of it you
can **see** — the left of the band is washed nearly white so the copy can sit
on it, so subject landing there is subject thrown away. On the non-stick
banner it framed 79% of the pan, put most of it in the wash, and left a pale
grey disc where the product should be.

It now weights every column of a candidate crop by how transparent the scrim
is where that column lands, and maximises what survives. That alone corrected
most of them: cast iron 87% → 81%, sandwich bottom 96% → 84%, and hard
anodised and lighters came off the 100% rail they had been pinned to.

Three were still wrong when rendered, and were set by hand after comparing
candidates side by side:

| page | computed | set to | why |
|---|---|---|---|
| Non-Stick | 68% | **54%** | the pan was still washed out |
| Trolleys | 36% | **62%** | the gas-cylinder trolley — the product itself — was outside the frame entirely |
| Knives | 100% | **72%** | the blade was disappearing into the wash |

That is what `--focus` exists for. The automatic value was documented as a
starting point, and on a third of these it needed overruling.

Every banner was judged by compositing both scrims over the real photograph and
rendering the finished band — not by reading the score. Contrast passes AA on
all eleven: worst anywhere is 4.00:1 on the red eyebrow against a 3.0 minimum,
and body copy never drops below 5.1:1. 11 MB of source PNG became 523 KB of
WebP. All eleven assets verified served from production.

### The brand "View All" button is gone from product pages

It sat in the buy row beside Enquire and Buy Now, reading "View All Crystalina"
or whichever brand applied, and sent the customer away from the product they
were reading to a filtered listing. Removed with the two lines that filled it
in, so nothing points at a missing node. The related-products "View All" at the
foot of the page is a different control and stays.

Verified on a live product page: buy row down to two buttons, both id lookups
return null, and title, code, intro and eyebrow still populate — the check that
matters, since the deleted lines sat mid-render-function.

### Banners for the rest, built from the catalogue

The client is shooting one lifestyle banner per category and they arrive a few
at a time, so 35 pages still had none. These build a stand-in from a product
photograph already in the catalogue: the product lifted off its white studio
background and set on a soft ground, right of centre, left clear for the copy —
the same shape as the client's own banners, deliberately plain, and replaced by
one command whenever the real photograph exists.

`pick_category_photo.py` chooses the photograph. Matching a page to its
products is not one rule — the pages filter three different ways
(`FIXED_CAT`/`FIXED_SUB`, `LOCK_CAT`, and a couple that filter nothing in the
page at all) — so instead of reproducing each, the page name resolves against
the catalogue's own category and subcategory ids, which the filenames already
mirror.

`compose_product_banner.py` builds the 1980×390 band. The lift is a **flood
fill from the frame edges, not a brightness threshold**: a threshold also
erases every white part of the product — a white handle, a pale lid — because
it cannot tell them from the backdrop, while a flood fill only takes background
actually connected to the edge.

Three corrections, all found by looking at output rather than reasoning:

1. **Scoring background cleanliness alone reliably picks the carton.** Retail
   packaging is the cleanest white-background shot a category owns, so the
   spin-mop page chose a printed box over the mop. Scanning deeper and
   preferring the product's own hero fixed most; two were still packaging and
   are overridden by hand — the scrubber page had a display card of twelve, the
   cleaning-aid page had a Grace Mop carton.
2. **Speed.** Flood-filling an 8000px master to produce a 310px product took
   minutes; both scripts now decode and work at reduced scale.
3. **A watermark lifted along with the pans.** The cookware photo carried
   "CRYSTAL World Of Kitchenware", which floated in the band as a ghost.
   Swapped for a clean frame of the same set.

One misread worth recording: a dark band around the window brush looked like a
lift halo. A threshold sweep showed it unchanged at every setting — it is the
product's own grey sponge backing, correctly lifted. No fix was needed.

**32 pages now carry a banner**, 753 KB of WebP. Contrast passes AA on all 21
new ones; worst anywhere is 4.09:1 on the red eyebrow against a 3.0 minimum.

`CRYSTAL Light.html` is deliberately untouched — its title is "CRYSTAL — Social
Media Agency (Light)", a leftover template rather than a category page.

**13 pages still need a real photograph**, because the catalogue cannot supply
one: Electric-Appliances and its nine sub-pages (9 of 10 products have no hero
image at all), Cooktop (every local photo is under 500px), Lunch-Box (no
matching products exist — no "lunch" or "tiffin" anywhere in the catalogue),
and Wood-Range (31 products, all shot on dark teak, so nothing lifts).

**Root cause of the blank screenshots**, finally: the browser pane returns
`the Browser pane is not displayed, so the page is not compositing frames`.
A pane that is not on screen produces blank captures of pages that render
perfectly. Verify with DOM measurement and offline compositing.

## 2026-08-26 (20) — A hidden bug, fuller banners, and banners from the dashboard

The client said several categories still had no banner and that something
looked wrong. Both were true, and looking properly turned up a third thing
neither of us had noticed.

### The breadcrumb could be invisible on 46 pages

Measured on the live site, in the client's own browser: `#heroPre` sitting at
`opacity: 0.2665`, frozen part-way through its reveal.

`failsafeReveal()` — the net that reveals everything when the animation cannot
run — clears props on `[data-split] .word`, `[data-fade]` and `.hero-tile`.
`#heroPre` is animated by the hero timeline but carries **none** of those
attributes, so every rescue path missed it. Whenever the failsafe fires — the
page opened in a **background tab**, where requestAnimationFrame is throttled
and the timeline never finishes; GSAP blocked or slow; reduced motion — the
category breadcrumb stayed at `opacity: 0` for good while everything around it
appeared normally.

Opening a link in a new background tab is ordinary behaviour, so this was
firing for real visitors. It predates this week's work and affects **46 pages**.

Verified the fix the same way it was found: load the page in a hidden tab, and
the eyebrow now reports `opacity: 1`, `transform: none`, where production
reported `0`.

### The generated banners looked like a failed image load

Side by side with the client's photographs the difference was obvious: theirs
fill the frame edge to edge; mine had one small object adrift on pale cream,
about 70% of the band empty.

The composer now builds a **group** — a principal product allowed to bleed off
the right edge the way the shot banners do, with one or two more from the same
category set behind it, lightened and softened so they read as depth rather
than clutter. Different SKUs, not three frames of the same pan. All 21 rebuilt;
the client's own eleven were not touched.

### Uploaded files were never served in production

Found while wiring the dashboard: `django.conf.urls.static.static()` returns an
**empty list** when `DEBUG` is off, so nothing under `/media/` was routed at
all. Confirmed against the live dashboard — `/static/` answered 200, `/media/`
answered 404. Whitenoise covers static files only; it fingerprints at build
time, which uploaded files cannot be.

So **nothing an admin uploaded had ever been visible** — not just banners, every
product photo too. `/media/` now has its own route.

### Banners are editable from the dashboard

The website is static files in git and the dashboard is a separate service with
its own volume, so the dashboard cannot write into the site. It works the other
way round instead: each page ships with its banner and, on load, asks the
dashboard whether a newer one has been set for it. If so it swaps it in.

- An edit is live immediately, with no rebuild and no publish step.
- If the dashboard is down, slow, or has nothing for that page, the shipped
  banner stands. Nothing is awaited before paint.
- The new image is decoded before it is swapped in, so a slow connection never
  blanks the band.
- Both crops are CSS variables now (`--banner-focus`, `--banner-focus-m`), so
  the dashboard can move the phone crop as well as the desktop one.

`CategoryBanner` holds the page, the image and the two crops.
`GET /api/banners.json` is one small cached document rather than a request per
page. The admin renders **the real hero band** — same proportions, the same two
scrims copied from the live CSS — and moves it live as the sliders move, plus
shows a newly chosen file before it is uploaded and warns when it is too small
or too square. A percentage in a number box tells nobody where the pan lands.

Verified end to end against a local dashboard: `/media/` served 200, the page
derived its own slug, dropped the shipped `<source>`, swapped the image, and
the computed `object-position` followed the dashboard's value (76% → 55%).

## 2026-08-26 (21) — The client's change list, and what was actually wrong

The client supplied two sheets: a Developer tab listing 42 product pages with a
reason against each, and their full product list with SKUs and Amazon links.
Both faults they named turned out to be real but not what they looked like.

### "Double product" was the same photo at two sizes

An md5 over every frame of all 42 pages finds nothing — the files genuinely
differ. The galleries repeat because the same photograph was ingested more than
once at different resolutions. A difference hash finds them, and a pixel
comparison run **against the live site** confirms it: flagged pairs differ by
2–6 of 255 per channel, two genuinely different frames of one product differ by
37. MKA914 carried five repeats in thirteen frames; CC-848 had one shot at
1080px and again at 500px.

Falling out of that, the frame **on show** was sometimes the smallest copy of a
picture the gallery also held at full size — MKA914 opened at 569px while the
identical photograph sat further along at 1500px. That is why some product
pages looked soft.

### "White product first" means the product, not the white

Scoring frames on how bright and even their border is picks the wrong one, and
fails in the direction that makes things worse: a printed spec panel is also
shot on white, so border alone promoted MKA914's infographic over the juicer.
The middle of the frame separates them — a panel is full of text, a product
shot is mostly empty sweep. Plain frames score 8–13 of interior edge energy
here, infographics 22–30, both on a 255 border.

Checked by rendering before and after, not by reading the score: MKA023 opened
on a marketing banner of almonds and now opens on the grater; MKA-413 on a dark
purple poster, now the fork; WF001 on a branded blue-water panel, now the
filter.

### The bug underneath both: the catalogue was cached forever

Every page fetched `product-data/products.json` with a bare `fetch()` — 112 call
sites across 65 pages, none revalidating. A returning visitor kept the old
catalogue after a deploy with no way to get the new one.

**This means some of what the client has been reporting may already have been
fixed and simply never reached them.** It also cost time inside this session: a
product page kept rendering its old gallery from cache while the file on disk
had already changed, which for several minutes looked like the change had gone
in wrong. All 112 now pass `cache: "no-cache"`, and the builder source too.

### The site now shows what the listing shows

Every one of the 309 linked products already had its listing scraped in an
earlier pass, so nothing was fetched. 240 adopted their listing's frames and
238 its copy — 1733 image files, written into `product-photos/<SKU>/amz-N.jpg`
rather than linked to Amazon's CDN.

Titles are deliberately not taken: Amazon writes them for its search box, and
on variant listings it renders the parent's title on every child, so three
different teak coasters all read "Cuppo".

The white-first rule is re-applied over the top, because the two requirements
collide — CLMK-018's first Amazon frame is a dark lifestyle shot and that
product was specifically listed as needing the plain one. The frames are the
listing's; the frame on show is the product.

A wrong turn worth recording: shrinking the 116 MB of new imagery at quality 84
made it **larger**, 116 → 130 MB, because Amazon already serves optimised
JPEGs. Originals restored from source; re-encoding is now kept only where it
helps, which is 5 files out of 1733.

### The link audit the client asked for

Their sheet against the site, by SKU:

| | |
|---|---|
| links agree | **308** |
| sheet has a link, site has none | **4** — CL-804, CLCL-003, CLMK-015, CWB042 |
| product in the sheet, not on the site | **1** — LI010 Multi Spark Lighter |
| both have a link but they differ | **1** — CC-996 |

And whether each link points at the right product, by comparing the catalogue
name with the scraped listing title. Token overlap alone is too crude — "BTL"
against "Bottle", "NYLO" against "Nylon" — so the product code in the title is
the primary signal: 52 listings name the code outright, 242 more match on
wording, and 15 need a human. Most of those 15 are naming differences rather
than wrong links, but two are real: MKA-241 and MKA-301 are 24-piece on the
site and 25 Pcs on Amazon.

### A missing Amazon link now says so

Where a product had no link the page still showed the Amazon logo, pointing at
an Amazon **search** for the name — which reads as "this is listed on Amazon"
when it is not, and hid from the client which products still need one. 221 of
530 have no link. Those show a red badge now, and it follows the size selector.
The dashboard shows the same: the Amazon mark where there is a link, the same
red flag where there is not.

## 2026-09-10 (22) — Client one-screenshot-at-a-time fixes; journey carousel replaced with a grid

Client is now sending single WhatsApp-forwarded screenshots, one bug at a time; each is
fixed, verified, committed, and pushed individually before the next arrives.

### Plain-photo fixes, three more rounds

CNS-893 (non-stick pan) had a CRYSTAL-logo-branded main image; its own gallery already held
a clean shot (`g4.jpeg`), so hero and gallery were swapped. CLCL-003 turned out to be using a
Crystal-brand (not Crystalina) product photo — wrong brand entirely, removed. MKA113 got the
same branded-to-plain hero swap as CNS-893. Two more, CLMK-011 (Garlic Press) and CLMK-012
(Nut Cracker), hit the same complaint ("Same for this in kitchen tools") but neither has a
second image on disk to promote — both were single-photo, marketing-style Canva exports from
the original scrape. Reported back rather than guessed: these two need a real plain photo
sourced, not a swap. CLMK-008 (Peeler) and VML-002 (Value Steel Lighter) had no usable unique
photo at all and were removed from the site rather than shipped with a wrong one.

### "30000" needed a unit, in four places at once

The Factory Space stat read bare "30000" with no unit — client flagged it three times across
About.html, index-v2.html, and index-old-v1.html (the last found only via a second text search
after the first two looked fixed). Text and stat markup both updated to "30,000 Sq.Ft.". The
matching fix was also applied to `home-v3-src/shell-donor.html` for consistency, though the
generated `index.html` turned out to already use a different, correct stat component — that
source edit was harmless but not itself live anywhere. One follow-up round: the new unit first
rendered oversized and bold-red on its own line because a stray, higher-specificity
`.infra-stats .stat .num .unit` rule in About.html (not part of this fix) was silently
overriding the intended small muted style — found by grepping every `.unit` rule, removed.

### Catalogue PDF button, and a cropped photo strip

"Download PDF" on Catalogue.html pointed at `href="#"` — dead link, nothing happened on click.
Client's PDF was added at `downloads/Crystal-Product-Catalogue-2024.pdf` and wired in. Separately,
About.html's scrolling product-photo strip (`.pc img`) was cropping images edge-to-edge with
`object-fit: cover`; switched to `contain`, matching the site-wide convention for product photos.

### The journey timeline: still "not scrolling" after the previous fix

Client had already flagged this once (see 2026-09-09, previous session) and it came back a
second time: "sab 15 card scroll par chaiye" — all 15 milestone cards should show up on scroll,
and they weren't. The previous fix (session before last) kept the row as a horizontal,
overflow-x carousel and added a wheel-to-horizontal JS hijack so a normal mouse wheel would
push the row sideways instead of the page down. Verified live: it technically worked, but only
inside a narrow band while the cursor sat over the row — a plain vertical page scroll revealed
just the first 2–3 cards and then behaved unpredictably, exactly matching what the client kept
reporting as "stuck." The GSAP reveal animation was also scrubbed to the whole `.journey`
container's on-page height, so all 15 cards' fade-ins fired within one short scroll span while
12 of them sat invisible off-screen to the side.

Fix: `.ms-row` is now a plain CSS grid (3 columns desktop, 2 tablet, 1 mobile) instead of a
horizontal scroller; the wheel-hijack JS and the prev/next arrow buttons were deleted outright
rather than patched, since nothing is off-screen left to page through anymore. Every card sits
in normal document flow, so ordinary page scrolling — no special gesture, no arrows — reveals
all 15, and the GSAP scrub now spreads naturally across the taller section instead of racing
through in one screenful. Verified via DOM/layout inspection (grid resolved to 3 equal columns,
15 cards positioned across 5 rows) rather than the pane's screenshot, which is known to render
this page as a flat, wrong-colored fill regardless of actual content (see the browser-pane
screenshot limitation noted in earlier sessions) — confirmed no console errors from removing the
old nav-button JS.

### Brand portfolio tiles: four pages had the same crop bug

"Explore the [brand] range" on all four Brand-*.html pages forced every portfolio tile into a 1:1
square with `object-fit: cover`, cropping the top and bottom off every photo — all of which share
a 469:334 landscape ratio. Fixed by matching `.bp-tile`'s `aspect-ratio` to the photos' own ratio
instead of forcing a square, across Brand-Crystal.html, Brand-Crystalina.html (also switched to a
4-column grid — it has 4 range tiles, was forcing 3+1), Brand-SparkMate.html, and Brand-ValMate.html
(only 1 tile, so the column count is moot there but the crop fix still applied). Each page's
`.bp-grid`/`.bp-usps` shared responsive breakpoints had to be split apart first, since they'd been
tied together in the same `@media` rule and the unrelated USP grid needed to keep its own column
counts.

### A Django 6.0 upgrade landmine: format_html() with no arguments

Client couldn't open the product admin at all — a plain 500, no detail, and Railway logs nothing
per-request for this service (no `django.request` handler configured, so a crash leaves no trace
in the deploy logs). Reproduced by rendering the changelist in-process instead of over HTTP, which
surfaced the real traceback: `TypeError: args or kwargs must be provided.` from `format_html()`.

`requirements.txt` pins `django>=6.0`, and Django 6.0 turned a long-deprecated pattern into a hard
error — `format_html()` called with a static string and zero substitution args used to just warn,
now it raises. `ProductAdmin.amazon_status()`'s red "No link" badge (shown for any of the 221
products with no Amazon link) was built exactly that way, so the changelist crashed on the very
first such row — which is most of them. An AST sweep (not grep, since the calls span multiple
lines) for `format_html()` calls with exactly one argument and no keywords found two more of the
same landmine sitting in branches that hadn't fired yet in production: `MarketplaceAdmin
.logo_preview_readonly()`'s default-logo note, and `DownloadAdmin.brand_badge()`'s "All Brands"
badge. All three switched to `mark_safe()`, matching what this file already uses everywhere else
for static HTML strings. Confirmed clean by re-running the sweep. Fixed in `caeaa8b`.

### One name, everywhere: unifying product-title casing

Client's screenshot of the Knives category showed the actual bug plainly: most cards read
"CRYSTAL 18 CM SLEEK SERRATED EDGE" in full caps, one read "Crystal 5 Pcs Knife Set" in Title
Case, and nothing in between — client wanted one consistent style, on every product, in every
category. This wasn't a rendering quirk: `.pcard .pname` carries no `text-transform`, so the
raw `name` field in `product-data/products.json` genuinely holds whatever casing someone typed
when the catalogue was built — 497 of 585 products in full caps, the rest already in decent
Title Case.

A blind `.title()` pass would have done more damage than good: it capitalizes after every
non-letter boundary, so "17cm" becomes "17Cm" and "t/w" becomes "T/W" — fine for the second,
wrong for the first, and the dataset has both patterns hundreds of times over (unit
abbreviations glued to numbers, and the "T/W" tableware-line abbreviation used as a real word).
Wrote a narrower transform instead: capitalize each letter-run's first letter and lowercase the
rest, *except* leave a run untouched if it's glued to a digit on either side (protects "17cm",
"450ml", also protects embedded SKU codes like "SMJ004" and, with one hyphen of tolerance,
"PSM-002" and "CKTL-051" that would otherwise have become "Smj004" and "Psm-002" mid-sentence),
and lowercase a letter that follows an apostrophe instead of capitalizing it ("CHEF'S" →
"Chef's", not "Chef'S").

The hyphen-tolerant SKU protection has an obvious failure mode: it also protects any ordinary
word that happens to sit right before a hyphenated number. Caught two real instances by
diffing every change by hand before applying anything — "FRY PAN-240MM" would have kept "PAN"
in caps, and "2-IN-1" would have kept "IN" in caps. Both fixed with a short stoplist of common
words the SKU-detector should never apply to. Confirmed the final transform is idempotent
(running it twice changes nothing further) and that every one of the 100+ "T/W" names survives
intact before writing anything to disk.

Two names carry a literal `�` — genuine encoding corruption in the source data unrelated to
casing (CLCL-005, CTV-095). Left alone rather than guessed at, since a wrong guess would ship a
factually incorrect product name. `product-data/products.json` is what every page fetches
directly, and the DB→JSON export only ever touches `dashboard_admin`-tagged products (currently
zero), so this edit is the live, permanent fix — not at risk of being reverted by a later sync.
Fixed in `8d1a07c`.

### The same filter, twice: duplicate facets in the catalogue data

Client's screenshot of Cookware-Non-Stick showed the filter bar offering "Induction /
Non-Induction" and "Set" two times each. The pages were innocent — `renderAttrChips()` builds one
chip per distinct key in a product's `filters` object, so the duplication had to be in the data,
and it was: every affected product carried the same attribute under two keys. One is the curated
short key from `product-data/pipeline/config.py` (`set_type`, `induction`), the other a second
copy slugified straight from the spreadsheet column header (`individual_set`,
`induction_non_induction`). Both keys are listed in the `ATTR_LABELS` map with the same label, so
both rendered.

Rather than fix the reported pair and stop, ran a detector over all 527 products for key pairs
that co-occur and never disagree. It surfaced three more the client had not reached yet:
`edge_type`/`blade_edge_type` (showing as "Edge" *and* "Blade Edge" on Knives),
`with_blade`/`with_without_blade` (two "Blade" chips on Chopping Boards) and
`coating`/`coating_type`. Across all five pairs, 0 value conflicts — the twins always agreed —
so dropping the redundant copy loses nothing. `type`/`shape`/`shape_design` also share the label
"Shape" but never co-occur on one product, so they render a single chip and were left alone.

Fixed the data, not the pages: `ATTR_LABELS` is copy-pasted into 46 listing pages, so a page-side
dedupe would have been 46 edits and would regress the moment a page is regenerated. One edit to
`products.json` cleared all 37 category views at once. Two traps in editing that file: it is CRLF,
and `JSON.parse` → `JSON.stringify(…,2)` is not byte-identical (~22 KB of formatting drift), so
the keys were removed line-by-line, remembering that deleting the *last* key of an object strands
a comma on the line above (243 such cases). Verified by deep-comparing the parsed result against
the original minus exactly the intended keys.

Worth recording that 75 of the removed values had no canonical twin at all — 67 ×
`coating_type: "None"` and 8 × `blade_edge_type: "NA"`. Both are placeholders rather than real
data, which is why the deleted-row count is larger than the co-occurrence count; checked their
actual values before assuming so.

The database needed the same treatment, since `sync_products.py` rebuilds these rows from
`products.json` (`k.replace("_", " ").title()`, so `individual_set` becomes the spec key
"Individual Set") — it had 533 duplicate `ProductSpecification` rows. Production is a *different*
database (`env.db('DATABASE_URL', default=sqlite:///db.sqlite3)`), so cleaning the local sqlite
by hand would have fixed nothing that ships. Wrote migration `0013_remove_duplicate_spec_keys`
instead: Railway's `preDeployCommand` runs `migrate` on every deploy, so prod cleans itself with
no credentials changing hands. The migration deletes a row only when the canonical twin exists
with an identical value or the value is a placeholder, so an environment whose data differs from
ours cannot silently lose a real value. Tested against a copy of the pre-cleanup database: 533
rows removed, 1956 → 1423 specs, canonical counts untouched, and the result key-for-key identical
to the database cleaned by hand; re-running it on a clean database is a no-op. Cross-checked
afterwards that DB and JSON agree on all 361 shared SKUs — no alias keys left, no value
mismatches. Deliberately did *not* add an exporter-side guard: it would silently swallow a spec
someone adds in the dashboard on purpose later. Fixed in `b05d439` and `1bae70d`.


## Main image: picked from the gallery, and live on the site (2026-09-10)

The product form's "Featured image" upload was dead weight. Zero of 587 products had one, nothing
in `export_products_json` or the site catalogue serializer read it in preference to the gallery,
and `thumbnail` was the same story. What the website actually shows is the `ProductImage` row
flagged `is_hero` (falling back to `Product.image_url`), and that lived only in the gallery grid
at the very bottom of the page — so the one control labelled "Main image" was the one control
that could not set it.

Replaced the three fields with a picker: the product's "all sizes" photos as tiles, click one to
make it the main image. Plain radio inputs, all of the selected state driven off `:checked` in
CSS — there is no JavaScript behind the widget, so it cannot half-work. Products whose hero
exists only as a path with no `ProductImage` row (156 of them) get that path shown as a
`keep-current` tile rather than an empty box.

The pick is applied in `ModelAdmin.save_related`, not `save_model`: a photo added or deleted in
the gallery grid in the same save does not exist yet while the main form is saving. A "Main" star
clicked in that grid counts as the same edit — otherwise starring a photo there would change the
dashboard and never reach the site.

Making it *visible* needed the same inversion as the category banners. The site reads
`product-data/products.json` out of git; this dashboard is a separate Railway service and cannot
write into that repo, so `products.json` keeps naming the old photo until someone commits. New
endpoint `/api/products/image-overrides.json/` publishes only the products whose main image was
actually chosen here (`Product.hero_overridden`), keyed by product code, with absolute URLs —
an uploaded photo is on the dashboard's `/media/`, an imported one on the website, and the page
cannot tell which. `product-image-sync.js` folds them into the catalogue by wrapping `fetch`
rather than by touching any page's code: all 65 pages read the same file and map `hero`/`gallery`
off each entry, so patching the parsed JSON at that one point covers the product page, the search
overlay and all 46 listing pages with their rendering untouched. Short deadline on the request;
a timeout, an error or a dashboard that is down returns the shipped catalogue unchanged.

`catalogue_sync` now skips `image_url` for an overridden product. Without that the next deploy
would quietly put the old photo back — the sort of thing nobody thinks to check.

Verified end to end against the local dashboard: picking a photo moves `is_hero`, rewrites
`image_url`, flags the product and publishes it; the product page and the Lighters listing both
show the new photo while the product next to it is untouched; an ordinary save that does not
touch the picker flags nothing; and with the endpoint pointed at a dead port every page renders
its shipped photos as before.


### Removing the two dead image fields

`Product.featured_image` and `Product.thumbnail` came out once the picker landed: zero of 587
products had either set and nothing read them. Three things had to go with the columns — the
exporter's `hero is None and product.featured_image` fallback (unreachable, and it would no
longer compile), both fields from the list and detail serializers (always `""` on the wire, so
no consumer loses a value), and 1060 keys from `dashboard-seed.json`, since `loaddata` errors on
a field the model no longer has. Migration `0015`. Checked afterwards that the change, add and
changelist pages, `/api/products/`, the detail route, `site.json` and `image-overrides.json` all
return 200, and that `export_products_json` still runs and leaves the 584 hand-curated entries
alone. Committed `0bbb24a`.

Worth knowing: **`export_products_json` rewrites `product-data/products.json` even when it has
zero dashboard entries to write.** Running it just to prove the code path still imports produced
a diff in a file this change had no business touching. Same family as the round-trip reformat
already noted above — treat that command as a write, never as a read.

## 2026-10-21 — Local setup, serve.json, Tripro size variants
- Fresh clone to `C:\dev\Crystal`, branch `sanjeev/maintenance` (at `fe2bed5`), local admin rebuilt (new venv, migrate, `dashboard-seed.json`, new `localadmin`).
- Added `serve.json` (clean URLs off + rewrites): plain `npx serve` redirected `Product.html?p=x` to `/Product` and dropped the query, so every product showed the first one (lighter). Browser-cached 301s need a cleared cache or a new port.
- `product-data/products.json`: grouped `ctp-edk-001` (22 CM) into vg-10 and `ctp-sp-003` (18 CM) into vg-12, reordered sizes. Verified: Tripro listing shows one card per size family; product pages show all size chips.
- Not done: live/dashboard DB not updated; `cl-073/cl-074` left alone; nothing committed or pushed.

## 2026-10-22 — Same-image sizes, highlight casing
- `cns-955` / `cns-956` (Tuff Plus Flat Tawa 280/300 MM) now use `CNS-954/g1.jpg` + `hero.jpg`, so all sizes show the same pan.
- 183 `highlight` lines that were ALL CAPS copies of the product name (182) or a misspelt copy (`clmk-007`) now hold the Title Case name. Edited as text lines (JSON round-trip reformats ~200 bytes). 5 remain caps because the name itself is a code (CKTL-051 etc.).
- Side effect: for those products the line under the code repeats the title. Real one-line descriptions (like CTV-099's "Combines three layers…") still need writing. 7 lowercase highlights starting with a digit (`cwb-043/045`, `cpw-027`, `cns-752..755`) untouched.
- Reverted the highlight-casing change above at the user's request: all `highlight` lines are back to the committed values (diff has no highlight lines). The size grouping (Tripro) and the Tuff Plus tawa image change stay. Not applied: replacing name-copy highlights with sentence-case first sentences of `description` (sample shown, user did not proceed).

## 2026-10-22 — Product page: intro line capitalised
`product-page.js`: added `capWords()` and applied it to `#pIntro` (line under the title) and `#ovLead` (overview lead) for every product, both on first render and on a size-chip switch. Each word becomes Capital + lowercase; tokens with a digit (14CM, 250MM) and SS/OTG/BBQ/LED etc. keep their capitals. Data untouched. The long description paragraph (`#ovDesc`) is not changed. Verified on ctp-tp-001 and against 10 sample products.

## 2026-10-22 — Highlight casing on listing cards (all pages)
The previous fix only covered Product.html; the user meant the description line on the product cards. `product-image-sync.js` now runs `tidyHighlights()` on every products.json response (after the dashboard overrides, so added products are included, and even when the dashboard feed is unreachable): each word Capital + lowercase, digit-bearing tokens and SS/OTG/BBQ/LED etc. kept. Script version bumped to `?v=20261022a` on all 64 pages so browsers drop the cached copy. Data in products.json untouched. Verified: Tripro and All-Products have no all-caps card text left. Known quirk: "Ss" stays "Ss" inside product names (name is not touched) and S.S/SS in highlights is uppercased.

## 2026-10-22 — Chopping boards grouped
`mka-079` (S.S Counter Top Large Chopping Board) and `mka-080` (X-Large) now share `vg-43` with size labels "L" / "XL" (changed from "Large" at the user's request). Listing shows one card (Large); the product page shows both size chips. Local `products.json` only: the live site and dashboard DB still list them separately, and the live slugs (`ss-counter-top-large-chopping-board`, `ss-counter-top-x-large-chopping-board`) were not checked or changed.

## 2026-10-22 — Pushed to main
Committed everything above as `62da39e` and pushed to `origin/main` (rebased onto 14 teammate commits first). The only conflicts were the `product-image-sync.js?v=` tag on 64 pages (upstream `20261021c` vs ours); kept `20261022a`. Production auto-deploys from main within ~5 minutes (deploy/README.md). Not pushed: the dashboard-side data (live admin DB still has the old size groups and images).

## 2026-10-22 — Catalogue page: Crystal card cover
Added `brand-images/crystal-catalogue-cover-2026-27.png` (the 2026-27 Crystal catalogue cover, 398x369; replaced the first 2024 cover I added) as the top image of the Crystal card on `Catalogue.html` (`.brand-card .cover`, square, `height:auto` so the width/height attributes don't override the aspect ratio). Other three brand cards have no image yet. Local only, not committed; the dashboard "catalogue" downloads feed is untouched. Checked by measurement (image loads, 4 cards equal height 367px at 1024 wide); the browser pane's screenshots were unreliable, so not eyeballed.
- Removed the Crystalina, SparkMate and ValMate cards from `Catalogue.html` at the user's request; only the Crystal card (with the 2026-27 cover) remains. Page still says "Four brands, one catalogue" and "Pick a brand…" (left as written; to revisit). Their `Brand-*.html` pages, nav links and the dashboard downloads feed are untouched. Local only, not committed.
- `downloads/Crystal-Product-Catalogue-2026-27.pdf` replaced with the user's updated file (`Crystal-Product-Catalogue-2026-27 (1)_removed.pdf`, 22.5 MB, was 26.3 MB), same filename so the Download buttons on Catalogue.html need no edit. Could not open it to check its pages (no PDF renderer here). Note: the page asks the dashboard for a newer catalogue PDF on load, so a catalogue uploaded in the live dashboard would still take precedence over this file. Not committed.

## 2026-10-22 — About: "50+ years of excellence" seal
`About.html` (section#vmv, Vision / Mission / Values): added `about-assets/years-of-excellence-badge.webp` (381x381) at the top of the right-hand text column, above the heading. It sits outside the three panels, so it stays put while the text changes on scroll; `.ab-mv-panel` moved to grid row 2 to make room. An IntersectionObserver snippet (end of the page) hides it at first (`.is-pre`) and lets it rise in once the section scrolls into view; reduced-motion and no-IntersectionObserver browsers just see it. Measured at 1440 (badge above the heading, same left edge, 107px) and 800 (88px, above the text, no horizontal overflow) and ran the reveal code against a stubbed observer. NOT seen animating: the browser pane was hidden, so transitions and observers did not run there. Local only, not committed.
- Seal follow-up: raised the badge (`position:relative; top:-clamp(18px,2.4vw,44px)` in About.html, so the text does not move) and removed its white background: `years-of-excellence-badge.webp` is now a transparent-corner RGBA (circular antialiased mask, lossless, 146 KB; original kept outside the repo). Verified the served file has alpha 0 in the corners and no white fringe on the ring; at 1440 the badge is 34px higher with 56px to the heading and 74px clear of the section top (not clipped); at 800 it is 19px higher, 33px above the heading, no horizontal overflow. Still not seen animating (pane hidden). Not committed.
- Seal on phones: at <=990px (single-column layout) the badge's lift is removed (`top:0`); with the lift it sat 2px under the leadership photo, now 20px below it and 14px above the heading (measured at 390 wide, no horizontal overflow). Desktop and two-column tablet keep the lift. Not committed.

## 2026-10-27 — Gifting page from CRYSTAL_ALL_COMBOS_MRP.pptx
New page `Gifting.html` (http://localhost:4568/Gifting): one card per product code from the Diwali Gift Set 2026 deck, **Enquire only** (no Buy Now, no product-page link). Enquire uses the existing `enq-add` button, so items go into the same `crystalEnquiry` cart and the existing Enquiry.html / Submit Enquiry form (tested: 3 clicks -> badge 3, 2 lines with image and SKU on Enquiry.html).
- Data: `product-data/gifting.json` (55 products, 6 ranges: Nonstick, S.S. Cookware, Triply, Teak Wood, Appliances, Cooktops; each has sku, name, features, outer pack, mrp, hero, gallery). MRP and outer pack are stored but NOT shown on cards (the site shows no prices on cards).
- Photos: `gifting-photos/<code>/hero.webp` (+ `g1.webp`), 80 files, 2.2 MB, cut from the deck's media (full-page catalogue shots were cropped per product). `category-banners/gifting.{jpg,webp}` hero banner.
- Page: built from Cookware-Tripro.html's chrome (header, search, footer, reveal script) with a new hero, range chips, sort and grid; second photo shows on hover. Not in the main menu yet; reach it at /Gifting.
- One slide with several codes became one card per code (slides 27, 29, 31, 48-51): 44 product slides -> 55 cards.
- Deck inconsistencies resolved (tell the client): Cooktop codes follow the product page / site data, price follows burner count: Magnite 2B = CGBS-016 Rs 6,895, 3B = CGBS-017 Rs 8,995 (deck had 016/017 swapped); Ignite 3B = CGBS-012 Rs 6,895, 4B = CGBS-013 Rs 8,995 (deck had 012/013 swapped). Black kettle is CKTL-058 per the slide (the catalogue page image says CKTL-056). Typos fixed: Aucepan, Canddy, Lazy Sus, Oranganiser.
- Not done: nav/menu link, per-set detail pages, MRP display, committing. Verified by DOM measurement; animations not seen (pane hidden).
- Gifting added to the menu on every page (65 root pages incl. Gifting.html + `home-v3-src/shell-donor.html`, so a home rebuild keeps it): desktop nav, mobile menu and footer Quick Links, right after Catalogue. With six items the "Knowledge Centre" label wrapped to two lines and Contact spilled out of the nav pill below ~1330px, so every page also gets a small `<style id="nav-fit">` before `</head>`: nowrap on top-level nav links, 12px side padding under 1400px, and the burger menu from 1279px down (was 1199px). Measured: 1280 no wrap and Contact inside the pill; 1270 burger; no horizontal overflow. NOT committed or pushed (user asked to hold).

## 2026-10-27 — Gifting cards show the combo as a collage
Cards whose deck slide had 2-3 pictures (the set + its gift box / in-use photo) now show them together on one white square (`hero.webp` 1000x1000, layout chosen per product so each picture keeps its proportions): 23 of 55 (CNS-895/894/892/896/989/794, CTV-090/091/092/096-099, CPW-097/098/032/033/026, CBFST-09, CMG-500, CMG-550PU, CIND-94, CGIRF-044). The other 32 have a single picture in the deck (many are crops from catalogue pages), so they stay as they were. The hover-swap second image is gone with this (nothing left to swap). `gifting-photos/` regenerated (2.1 MB). Not committed.
- Gifting grid is now 4 cards per row on desktop (>=1200px), 3 under 1200px, then the existing 2 (<=880px) and 1 (<=480px). One CSS variable change in Gifting.html (`.grid { --gcols: 4 }`). Measured at 1440 (4 cols of 262px, no overflow) and 1100 (3 cols). Not committed.

## 2026-10-27 — Pulled main (language switcher)
Fast-forwarded to `7f70132` (Vivek: language switcher on every page, `lang-switch.js`). My uncommitted Gifting/menu work was stashed, main fast-forwarded, stash popped with no conflicts (upstream only added one `<script src="lang-switch.js?v=2" defer>` line per page). Added the same line to `Gifting.html`. Re-measured the header at 1280 with the new switcher: no wrapped menu labels, Contact inside the pill, no horizontal overflow. Still uncommitted: Gifting page, menu links, nav-fit CSS, 4-per-row grid.

## 2026-10-27 — Social icons showing on top of the logo
Cause: the closed mobile menu is parked above the screen (`translateY(-100%)`), but on pages where it did not scroll (About, Catalogue, home...) its content overflowed downward when taller than the window. With Gifting added the stack is 7 items plus the social row, so on a short window (reproduced at 1100x620 on About: menu content 748px in a 620px box) the Instagram/Facebook row from the menu appeared at x=54..122, y=56..128, on top of the logo. Fix, in the shared `<style id="nav-fit">` block on all 66 pages: `.mobile-menu {overflow-y:auto}`, `.mobile-menu:not(.open) {visibility:hidden; transition ... visibility 0s linear .45s}` and `justify-content: safe center` from 901px up. Verified: closed menu hidden at load (0 icons in view), open shows the menu, scrolls when tall, and with transitions disabled open/closed toggle visible/hidden correctly (the hidden browser pane does not run transitions, so the slide animation itself was not watched). Not committed.

## 2026-10-27 — Multi-code slides are one combo card each (correction)
The user pointed out that the four teak wood cutlery holders are one combo, not four products. Slides that list several codes now give ONE card per slide instead of one per code: 55 -> 44 cards. The 7 combo cards: Teak Wood Platter Tray (CPW-029/030), Teakwood Cutlery Holder Combo (CPW-025/011/012/013), Teakwood Napkin Holder & Large Tissue Box (CPW-017/028), Imperia Cooktops (CGBS-031/032), Lexa Cooktops (021/022), Magnite Cooktops (016/017/018), Ignite Cooktops (011/012/013). Each card image is a collage of its models (2-4 pictures, `gifting-photos/<first-code>-combo/hero.webp`); `sku` shows all codes ("CPW-025 / CPW-011 / ..."), one Enquire adds the whole combo as one line to the enquiry list (id `gift-cpw-025-cpw-011-cpw-012-cpw-013`). `product-data/gifting.json` keeps the per-code detail (code, name, outer, mrp) under `models`. Tested: Teak Wood chip shows 10 of 44, the Enquire click puts the combo in the cart with its image and all four codes. Not committed.

## 2026-10-27 — Gifting controlled from the admin dashboard
New Django app `crystal/backend/gifting` (registered in settings + `api/gifting.json` in config/urls.py), modelled on `awards`/`banners`:
- Admin (sidebar, right after Category banners): **Gift sets** (name, range, code(s), features one-per-line, outer pack, MRP, picture upload or shipped path, order, show/hide, inline "models in this combo", bulk show/hide actions), **Ranges** (the filter buttons: label, order, show/hide) and **Page wording** (single row: hero small line/heading with `*word*` red accent/lead/bullets, "Browse" heading + sentence, bottom banner heading + text, and a "Show the MRP on each card" switch, off by default). The hero banner picture stays in Category banners (page Gifting.html).
- Feed `/api/gifting.json` (cache 60 s): `configured`, `settings`, `sections`, `products` (same shape as `product-data/gifting.json`). Uploads come back as absolute /media/ URLs, shipped pictures as relative paths.
- Seeding: data migration `0002_seed_gift_sets` (so the normal VPS deploy, which runs `migrate`, fills it) plus `manage.py seed_gifting`; both read `product-data/gifting.json` and only run when no gift set exists, so they never overwrite edits and do nothing where that file is not beside the dashboard (e.g. a standalone Railway service).
- `Gifting.html` now asks the dashboard first (live: `/api/gifting.json`; on localhost: http://localhost:8000; railway host: the railway API) and falls back to `product-data/gifting.json` if the dashboard is unreachable or has nothing configured. Dashboard wording is applied only where it differs from what the page ships, so the headings' reveal animation is untouched by default. MRP line appears only when the switch is on.
- Tested locally: 6 ranges / 44 sets / 18 combo models seeded; admin list shows 44 rows with thumbnails and bulk actions; edit form shows picture preview and the models inline; a real admin save of a set's Features showed up in the API at once; shell edits (new combo, hidden set, renamed range, heading with accent, bullets, MRP switch) all showed on the page; an uploaded picture was served from /media/gift-sets/. Test data was removed again. Added `gift-sets/` to .gitignore.
- Not done: no admin control of the fixed page chrome (menu/footer); a standalone Railway dashboard would start empty (add sets by hand); nothing committed or pushed.

## 2026-11-05 — Pulled main (14 commits) with the Gifting work uncommitted
Fast-forwarded to `adf2e1d` (Vivek: media library, festival themes, super-admin access control, enquiry emails, section ordering...). My uncommitted Gifting/menu/admin work was stashed, main fast-forwarded and the stash popped. Conflicts and how they were resolved: 63 pages + `shell-donor.html` all the same shape (upstream bumped `product-image-sync.js?v=` to 20261029a; I kept their newer line and re-added my `<style id="nav-fit">` block); `.gitignore`, `docs/memory.md` kept both sides; `config/settings.py`: sidebar order now `"products","banners","gifting",...,"medialib"` and both icon sets kept. `Gifting.html` (untracked, so untouched by the merge) brought level with the other pages: `content-sync.js?v=20261029b`, `product-image-sync.js?v=20261029a`, `festival-theme.js?v=2 defer`. `migrate` applied the new migrations locally (access, content 0010, enquiry 0002, medialib, products 0018/0019, themes 0001-0003). Gifting still works: 44 cards from `/api/gifting.json`, 4 per row, no overflow.
- Header regression found while checking: on desktop >=1400px the Contact button stuck out ~40px past the nav pill (pill is fixed at ~1100px; six items at 16px padding no longer fit). The tighter 11px link padding is now unconditional (it was only under 1400px) in the shared `nav-fit` block on all 65 pages + `shell-donor.html`. Measured: 1440 and 1280 -> Contact 10px inside the pill, nothing wraps.
- Still uncommitted: Gifting page + admin app + menu links + nav-fit; nothing pushed.

## 2026-11-05 — 404 page
New `404.html` (built from the shared chrome of Gifting.html: header, search, footer, language/festival scripts): large red "404", "Page not found", a short line, buttons (Go to Home, Browse Products, Contact Us) and a row of popular pages (Cookware, Kitchenware, Cleaning Aid, Electric Appliances, Gifting, Catalogue, Knowledge Centre). `<base href="/">` so it works for ANY missing address (/foo/bar/baz) - every link, image and script resolves from the site root; `noindex,follow`, no canonical. Not in `seo/defaults.py` or the pages registry, so the SEO tools and sitemap never touch it.
- Local: `npx serve` (serve.json untouched) returns this page with HTTP 404 for unknown paths; tested /this-page-does-not-exist and /foo/bar/baz (title, logo, links, no overflow, no broken images). `/404` itself answers 200 (clean-URL rule `/:page` -> `.html`), same as nginx `$uri.html` will.
- Production: needs nginx told to use it. `deploy/add-404-page.sh` (idempotent: snippet `crystal-404.conf` = `error_page 404 /404.html; location = /404.html { internal; }`, included after each `root` line, nginx -t, reload or restore backup, prints a check) - RUN ONCE ON THE VPS AFTER THE DEPLOY THAT CONTAINS 404.html. `vps-setup.sh` template has the same two lines for fresh servers; README section added. Dashboard (/admin, /api) errors are untouched (no proxy_intercept_errors). Not committed.

## 2026-11-12 — A switched-off feature is off on /admin/ and on the website
Request: when the super admin switches a feature off in Super admin control it must disappear from the everyday dashboard (/admin/) and from the public site, not only from other admins' sidebars.
- **Everyday dashboard, all accounts:** `access/rules.py hidden_for()` now returns the hidden sets for super admins too when the request is on /admin/ (not /admin/super/); `access/middleware.py` marks those requests (`user._crx_everyday`) and no longer exempts super admins from URL blocking (a blocked super admin is redirected to /admin/ with a message pointing at /admin/super/). New `access/perms.py` (`HiddenAwarePerms`, used from `core/admin_site.py each_context`) makes the home's `{% if perms.x.y %}` cards/quick links honour the switches for super admins (they pass every Django permission test). The Super admin dashboard (/admin/super/) still shows and opens everything, so a switch can always be flipped back. Per-admin switches are unchanged.
- **Website:** new feed `GET /api/features.json` -> `{"off": [...]}` (switches for ALL admins only, kinds app/model; `access/views.py`, route in config/urls.py, cache 60 s). New `features-sync.js` (one `<script src="features-sync.js?v=1">` after content-sync.js on every page incl. `shell-donor.html` and `Article.html`, the blog-post template): `gifting` (app `gifting` or item `gifting.giftset`) hides the Gifting links in nav/mobile/footer and turns /Gifting into the site's 404 page; `blog` (`blog` / `blog.blog`) hides Blog/Knowledge Centre links and turns Blog, Article and /blog/... into 404; `awards` (`awards` / `awards.award`) hides the Awards strip on About. Answer cached in localStorage; a cached "this page is off" is held (page hidden, max 1.5 s) until the dashboard confirms, so a feature switched back on is never stuck. Hiding is an attribute, so switching on needs no reload. If the dashboard is unreachable the last known answer stands, with none the page is untouched.
- **At the source:** `/api/theme.json` answers `{"theme": null}` when `themes` is off and `/api/banners.json` answers `{}` when `banners` is off (pages keep their shipped banner).
- Not mapped (no separate public face, or switching them off would break the site): products/brands/categories, enquiry, content/pages, SEO, media library, downloads (Catalogue keeps its shipped PDF), core. Switching those off only hides them on /admin/.
- Tests: `access/tests.py` updated (the old "super admin unaffected" assertion now says the opposite on /admin/ and checks /admin/super/ still opens it) + 2 new tests (website feed, theme feed; a switch for one admin does not switch the site off). `manage.py test access` -> 23 OK. Control-panel help text rewritten.
- Verified locally with all four switched off (gifting, awards, blog, themes): features.json lists them; theme feed null, banners {}; menu/footer links for Gifting and Knowledge Centre hidden on a normal page; /Gifting and /Blog show "Page not found"; About's awards section hidden; /admin/ sidebar for the super admin lost Gifting, Awards, Blog, Festival themes while Products etc. stayed, direct URLs (/admin/gifting/giftset/ ...) redirect, /admin/super/ shows them all and opens them (200); switching back on restored everything even with a stale cached answer. Test switches removed afterwards (0 hidden rows).
- NOT pushed. Needs a deploy; nothing to run on the server (no migration, `/api` already proxied).

## 2026-11-12 — Language list removed from the phone menu
The language picker (globe at the right end of the red support bar, all screen sizes) was also drawn a second time at the bottom of the phone menu (a "Language" heading and 16 pills). Removed that copy from `lang-switch.js` (the code that built `.mm-lang` and its CSS); the top globe is untouched and still lists the 16 languages. `lang-switch.js?v=2` -> `?v=3` on all 66 pages + `shell-donor.html` so browsers drop the cached copy. Verified at 390px: the open menu has no language buttons, the globe is at x=354,y=0 with its 16 options. Not committed.
- Phone menu close button: `.mm-close` sat at `top:24px`, half under (and over) the fixed red support bar, and the first menu item started right below it. In the shared `<style id="nav-fit">` on all 66 pages + `shell-donor.html`: `.mm-close { top: 46px }` and `.mobile-menu { padding-top: 112px }` up to 900px. Measured at 390px with the menu open: bar 0-27px, close button 46-96px (clear of the bar), first item at 112px (clear of the button). Not committed.

## 2026-11-16 — Admin sidebar top: "Crystal Cook" cut off, signed-in user faded
In `crystal/backend/static/admin/crystal_theme.css` (sidebar section):
- Brand: the logo is a wide wordmark (105px), not a round badge, so logo + bold "Crystal Cook" (122px) needed 263px in a 250px sidebar and the end of the name was clipped. Now `.brand-link` is a one-line flex row (gap 6px, padding 12px), logo `max-height:26px; max-width:84px`, name `font-size:.95rem` with ellipsis as a safety net. Measured at 1280px: logo 30-113px, name 127-219px, sidebar edge 250px, not clipped.
- Signed-in user (`.user-panel`): the light sidebar kept the dark theme's pale grey name (rgb 194,199,208 on rgb 235,235,235) and a white `fa-inverse` icon, so it nearly vanished. Name is now the theme ink colour (semi-bold), the icon Crystal red at 1.5rem.
- Both apply to /admin/ and /admin/super/ (same stylesheet). Not committed.

## 2026-11-16 - www -> non-www redirect (SEO duplicate URLs)
- Problem: `www.crystalcook.com/<page>` and `crystalcook.com/<page>` both returned 200 (duplicate pages for search). Canonical tag already points to non-www.
- Added `deploy/redirect-www.sh`: separate nginx conf.d file, 301 www -> apex on 80 and 443, expands the certificate if it lacks www, tests/reloads/rolls back. Run once on the VPS.
- Status: script written, NOT yet run on the server (needs SSH).
