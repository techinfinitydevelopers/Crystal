/* ==========================================================================
   ARTICLE TABLE OF CONTENTS  (Article.html + every baked /blog/<slug> page)
   Reads the headings of the article body (#artBody) and builds a list in
   <aside class="art-aside">: one click jumps to a section, and the section
   being read is highlighted while scrolling. Styles live in blog-toc.css.

   - h2 are the main entries; h3 are listed under them (as smaller entries)
     only if the article has them.
   - The body is either already in the page (baked post) or arrives later from
     the blog API, so the list is rebuilt whenever the body changes.
   - Fewer than two headings -> no list, no column (the CSS centres the text).
   - Headings that have no id get one made from their text.
   ========================================================================== */
(function () {
  "use strict";

  var body = document.getElementById("artBody");
  var aside = document.querySelector(".art-aside");
  var layout = document.getElementById("artLayout");
  if (!body || !aside || !layout) return;

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="3.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="3.5" cy="18" r="1" fill="currentColor" stroke="none"/></svg>';
  var CHEV = '<svg class="toc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  var items = [];   /* [{el, link}] in page order */
  var ticking = false;
  var lastKey = "";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function slugify(s) {
    return String(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9ऀ-ॿ]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "section";
  }

  function headings() {
    var h2 = [].slice.call(body.querySelectorAll("h2"));
    var all = [].slice.call(body.querySelectorAll("h2, h3"));
    /* an article written with only h3 headings still gets a list */
    var list = h2.length ? all : all.filter(function (h) { return h.tagName === "H3"; });
    return list.filter(function (h) { return h.textContent.replace(/\s+/g, " ").trim() !== ""; });
  }

  function ensureId(h, used) {
    if (h.id && !used[h.id]) { used[h.id] = 1; return h.id; }
    var base = slugify(h.textContent), id = base, n = 2;
    while (used[id] || (document.getElementById(id) && document.getElementById(id) !== h)) id = base + "-" + n++;
    h.id = id; used[id] = 1;
    return id;
  }

  function build() {
    var hs = headings();
    var key = hs.map(function (h) { return h.tagName + h.textContent; }).join("|");
    if (key === lastKey) return;
    lastKey = key;

    if (hs.length < 2) {
      aside.hidden = true; aside.innerHTML = ""; items = [];
      layout.classList.add("no-toc");
      return;
    }
    layout.classList.remove("no-toc");

    var used = {}, hasH2 = hs.some(function (h) { return h.tagName === "H2"; });
    var rows = hs.map(function (h) {
      var id = ensureId(h, used);
      var sub = hasH2 && h.tagName === "H3";
      return { el: h, id: id, sub: sub, text: h.textContent.replace(/\s+/g, " ").trim() };
    });

    aside.innerHTML =
      '<nav class="toc" aria-label="Table of contents">' +
        '<button type="button" class="toc-head" aria-expanded="false" aria-controls="tocList">' +
          '<span class="toc-ico">' + ICON + '</span><span class="toc-title">Table of Contents</span>' + CHEV +
        '</button>' +
        '<ol class="toc-list" id="tocList">' + rows.map(function (r) {
          return '<li><a href="#' + esc(r.id) + '"' + (r.sub ? ' class="sub"' : "") + '>' + esc(r.text) + '</a></li>';
        }).join("") + '</ol>' +
      '</nav>';
    aside.hidden = false;

    var nav = aside.querySelector(".toc"), head = aside.querySelector(".toc-head");
    var links = [].slice.call(aside.querySelectorAll(".toc-list a"));
    items = rows.map(function (r, i) { return { el: r.el, link: links[i] }; });

    /* phone / tablet: the head toggles the list; on desktop it is inert */
    head.addEventListener("click", function () {
      if (!mobile()) return;
      var open = nav.classList.toggle("open");
      head.setAttribute("aria-expanded", open ? "true" : "false");
    });

    links.forEach(function (a, i) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var el = items[i].el;
        el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        if (history.replaceState) history.replaceState(null, "", "#" + el.id);
        setActive(i);
        if (mobile()) { nav.classList.remove("open"); head.setAttribute("aria-expanded", "false"); }
      });
    });

    spy();
  }

  function mobile() { return window.innerWidth < 1025; }

  function setActive(idx) {
    items.forEach(function (it, i) {
      var on = i === idx;
      if (it.link.classList.contains("on") !== on) it.link.classList.toggle("on", on);
      if (on) it.link.setAttribute("aria-current", "location"); else it.link.removeAttribute("aria-current");
    });
  }

  /* the section being read = the last heading that has reached the reading line
     just under the fixed header; at the very bottom of the page, the last one */
  function spy() {
    ticking = false;
    if (!items.length) return;
    var line = 150, idx = -1, i;
    for (i = 0; i < items.length; i++) {
      if (items[i].el.getBoundingClientRect().top <= line) idx = i; else break;
    }
    var atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atEnd && items[items.length - 1].el.getBoundingClientRect().top < window.innerHeight) idx = items.length - 1;
    setActive(idx);
  }

  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);

  /* the body can be replaced after load (the blog API answers late) */
  var timer = null;
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(build, 60); })
    .observe(body, { childList: true, subtree: true, characterData: true });

  function init() {
    build();
    /* a link like /blog/slug#some-heading: jump once the ids exist */
    if (location.hash && items.length) {
      var t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (t) setTimeout(function () { t.scrollIntoView(); }, 50);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
