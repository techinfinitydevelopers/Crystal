/* ==========================================================================
   BLOG SIDEBAR  (Blog.html + Article.html)
   Builds the cards into every <aside data-enq-aside> (on Blog.html a
   "Browse by Topic" card goes first -- see the section further down):
     1. "Free Enquiry" -- sent to the same dashboard endpoint the Contact page
        uses (POST /api/enquiry/message/: stored in the dashboard, emailed to
        sales).
     2. "Most Popular" -- up to 4 posts, from GET /api/blog/. The ones the
        team gave a "Most Popular position" (1-4) in the dashboard are shown
        in that order; if none are picked, the most-read posts are shown
        instead (each post carries a `views` count that the blog API bumps
        whenever a reader opens it). Falls back to the three shipped articles
        if the API cannot be reached.
   Styles live in blog-enquiry.css.
   ========================================================================== */
(function () {
  "use strict";

  var BASE = location.hostname.endsWith(".up.railway.app") ? "https://crystal-production-eb2e.up.railway.app" : "";
  var API_MESSAGE = BASE + "/api/enquiry/message/";
  var API_BLOG = BASE + "/api/blog/";

  var POPULAR_MAX = 4; /* matches Blog.POPULAR_SLOTS in the dashboard */

  /* shown only if the blog API cannot be reached */
  var FALLBACK_POSTS = [
    { slug: "built-for-the-way-india-cooks", title: "Built for the Way India Cooks", category: { name: "Cookware" }, views: 0 },
    { slug: "why-triply-cookware-is-a-smart-choice", title: "Why Triply Cookware is a Smart Choice", category: { name: "Buying Guide" }, views: 0 },
    { slug: "everyday-cooking-made-effortless", title: "Everyday Cooking Made Effortless", category: { name: "Home Care" }, views: 0 }
  ];

  var ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H8l-4.2 3.6A.6.6 0 013 20.1V5a2 2 0 012-2h14a2 2 0 012 2z"/><circle cx="8.5" cy="10" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="10" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10" r=".9" fill="currentColor" stroke="none"/></svg>';
  var ICON_FLAME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>';
  var ICON_TOPIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>';
  var ICON_TICK ='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  var uid = 0;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------------------------------------------------------------- enquiry */

  function enquiryMarkup(n) {
    var id = "enq" + n;
    return '' +
      '<section class="enq-card" aria-label="Free enquiry">' +
        '<div class="enq-head"><span class="enq-ico">' + ICON_CHAT + '</span><span class="enq-head-t">Free Enquiry</span></div>' +
        '<div class="enq-body">' +
          '<p class="enq-title">Planning a <em>kitchen upgrade?</em></p>' +
          '<p class="enq-sub">Tell us what you need. We reply within one business day.</p>' +
        '</div>' +
        '<form class="enq-form" novalidate>' +
          '<div class="enq-field enq-wide"><label for="' + id + 'n">Your name <i>*</i></label>' +
            '<input id="' + id + 'n" name="name" type="text" autocomplete="name" placeholder="e.g. Rohan Shah" required>' +
            '<span class="enq-msg">Please enter your name.</span></div>' +
          '<div class="enq-field"><label for="' + id + 'e">Email <i>*</i></label>' +
            '<input id="' + id + 'e" name="email" type="email" autocomplete="email" placeholder="you@example.com" inputmode="email" maxlength="120" required>' +
            '<span class="enq-msg">Enter a valid email, e.g. name@example.com.</span></div>' +
          '<div class="enq-field"><label for="' + id + 'p">Phone <i>*</i></label>' +
            '<input id="' + id + 'p" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="+91 98765 43210" required>' +
            '<span class="enq-msg">Enter a valid phone number, e.g. 98765 43210 (add +country code if outside India).</span></div>' +
          '<p class="enq-error" role="alert"></p>' +
          '<button type="submit" class="enq-submit">Send enquiry <span class="arr">↗</span></button>' +
        '</form>' +
        '<div class="enq-done" role="status" aria-live="polite">' +
          '<div class="enq-tick">' + ICON_TICK + '</div>' +
          '<h3>Enquiry sent!</h3>' +
          '<p class="enq-thanks">Thank you. Our team will get back to you within one business day.</p>' +
          '<button type="button" class="enq-again">Send another</button>' +
        '</div>' +
      '</section>';
  }

  function fieldOf(el) { return el.closest(".enq-field"); }

  /* a real e-mail: something@domain.tld, no spaces, a TLD of 2+ letters */
  function validEmail(v) {
    return /^[^\s@,;<>()"]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/.test(v) && v.length <= 120;
  }

  /* a real phone number: an Indian 10-digit mobile (6-9 first digit, with an
     optional +91 / 91 / 0 in front), or an international number written with
     a leading + and 8-15 digits. Spaces, dashes and brackets are allowed. */
  function validPhone(v) {
    if (!/^\+?[\d\s()\-]+$/.test(v)) return false;
    var intl = v.charAt(0) === "+";
    var d = v.replace(/\D/g, "");
    if (intl) {
      if (d.indexOf("91") === 0 && d.length === 12) return /^[6-9]/.test(d.slice(2));
      return d.length >= 8 && d.length <= 15 && d.charAt(0) !== "0";
    }
    if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2);
    else if (d.length === 11 && d.charAt(0) === "0") d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1{9}$/.test(d);
  }

  function validate(el) {
    var v = el.value.trim(), ok = true;
    if (el.name === "name") ok = v.length >= 2 && /[A-Za-zऀ-ॿ]/.test(v);
    else if (el.name === "email") ok = validEmail(v);
    else if (el.name === "phone") ok = validPhone(v);
    fieldOf(el).classList.toggle("err", !ok);
    return ok;
  }

  function pageTitle() {
    var h = document.getElementById("artTitle");
    var t = (h && h.textContent.trim()) || "";
    return t && t !== "Article" ? t : "";
  }

  function wireEnquiry(aside, source) {
    var card = aside.querySelector(".enq-card");
    var form = aside.querySelector("form");
    var btn = form.querySelector(".enq-submit");
    var err = form.querySelector(".enq-error");
    var fields = form.querySelectorAll("input[name=name], input[name=email], input[name=phone]");

    fields.forEach(function (inp) {
      if (inp.name === "phone") {
        inp.addEventListener("input", function () {
          var c = inp.value.replace(/[^\d\s+()\-]/g, "");
          if (c !== inp.value) inp.value = c;
        });
      }
      inp.addEventListener("blur", function () { if (inp.value.trim() !== "") validate(inp); });
      inp.addEventListener("input", function () { if (fieldOf(inp).classList.contains("err")) validate(inp); });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var valid = true;
      fields.forEach(function (inp) { if (!validate(inp)) valid = false; });
      if (!valid) { var first = form.querySelector(".enq-field.err input"); if (first) first.focus(); return; }

      var name = form.elements.name.value.trim();
      var title = pageTitle();
      var message = "Free enquiry from the blog" + (title ? ' (article: "' + title + '")' : " page") + ".";

      var label = btn.innerHTML;
      err.textContent = "";
      btn.disabled = true; btn.textContent = "Sending…";

      fetch(API_MESSAGE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "contact",
          name: name,
          email: form.elements.email.value.trim(),
          phone: form.elements.phone.value.trim(),
          subject: "Blog enquiry",
          message: message,
          page: location.pathname + location.search
        })
      })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function () {
          aside.querySelector(".enq-thanks").textContent =
            "Thank you, " + name.split(/\s+/)[0] + ". Our team will get back to you within one business day.";
          card.classList.add("sent");
          if (typeof window.gtag === "function") {
            try { window.gtag("event", "generate_lead", { event_category: "enquiry", event_label: source }); } catch (x) { /* analytics must never break the form */ }
          }
        })
        .catch(function (x) {
          if (window.console) console.error("Blog enquiry failed:", x);
          err.textContent = "Sorry, we could not send that just now. Please try again, or call 022-49702803 / email sales@crystalcook.com.";
        })
        .then(function () { btn.disabled = false; btn.innerHTML = label; });
    });

    aside.querySelector(".enq-again").addEventListener("click", function () {
      form.reset();
      form.querySelectorAll(".enq-field.err").forEach(function (f) { f.classList.remove("err"); });
      card.classList.remove("sent");
    });
  }

  /* ------------------------------------------------------------ most popular */

  function popularShell() {
    var sk = "";
    for (var i = 1; i <= 4; i++) {
      sk += '<li class="enq-sk"><a aria-hidden="true" tabindex="-1"><span class="enq-rank">' + i + '</span><span><span class="enq-pop-t"></span><span class="enq-pop-m"></span></span></a></li>';
    }
    return '' +
      '<section class="enq-pop" aria-label="Most popular blogs">' +
        '<div class="enq-head"><span class="enq-ico">' + ICON_FLAME + '</span><span class="enq-head-t">Most Popular</span></div>' +
        '<ol class="enq-pop-list">' + sk + '</ol>' +
      '</section>';
  }

  function currentSlug() {
    if (window.__ARTICLE_ID__) return window.__ARTICLE_ID__;
    var q = new URLSearchParams(location.search).get("id");
    if (q) return q;
    var m = location.pathname.match(/\/blog\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]).replace(/\.html$/, "") : "";
  }

  function hrefFor(slug) {
    return typeof window.blogHref === "function" ? window.blogHref(slug) : "/blog/" + encodeURIComponent(slug);
  }

  function fmtViews(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(n); }

  function renderPopular(list, posts) {
    var skip = currentSlug();
    var all = posts.filter(function (p) { return p && p.slug && p.title && p.slug !== skip; });
    /* Posts the team picked in the dashboard (position 1-4) come first and,
       when there are any, are the whole list. With none picked -- or none
       left once the post being read is taken out -- fall back to the
       most-read posts so the box is never empty. */
    var picked = all
      .filter(function (p) { return p.popular_position >= 1 && p.popular_position <= POPULAR_MAX; })
      .sort(function (a, b) { return a.popular_position - b.popular_position; });
    var top = (picked.length ? picked : all.slice().sort(function (a, b) {
      return (b.views || 0) - (a.views || 0) ||
        String(b.published_at || "").localeCompare(String(a.published_at || ""));
    })).slice(0, POPULAR_MAX);
    if (!top.length) { list.closest(".enq-pop").style.display = "none"; return; }
    list.innerHTML = top.map(function (p, i) {
      var cat = p.category && p.category.name ? esc(p.category.name) : "";
      var meta = cat + (p.views > 0 ? (cat ? " · " : "") + "<b>" + fmtViews(p.views) + " " + (p.views === 1 ? "view" : "views") + "</b>" : "");
      return '<li><a href="' + esc(hrefFor(p.slug)) + '"><span class="enq-rank">' + (i + 1) + '</span>' +
        '<span><span class="enq-pop-t">' + esc(p.title) + '</span>' + (meta ? '<span class="enq-pop-m">' + meta + '</span>' : "") + '</span></a></li>';
    }).join("");
  }

  /* one request for the whole page: Most Popular and Browse by Topic both read it */
  var postsPromise = null;
  function loadPosts() {
    if (!postsPromise) {
      postsPromise = fetch(API_BLOG, { mode: "cors", credentials: "omit" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (data) {
          var posts = Array.isArray(data) ? data : (data && data.results) || [];
          return posts.length ? posts : FALLBACK_POSTS;
        })
        .catch(function () { return FALLBACK_POSTS; });
    }
    return postsPromise;
  }

  function loadPopular(aside) {
    var list = aside.querySelector(".enq-pop-list");
    loadPosts().then(function (posts) { renderPopular(list, posts); });
  }

  /* ---------------------------------------------------------- browse by topic
     Blog.html only. Topics are the blog categories set in the dashboard; each
     count is the number of published posts in it. A topic is a plain link to
     Blog.html?topic=<category slug>, which Blog.html filters on (so it also
     works as a crawlable, shareable URL). Categories with no published post
     are not listed. */

  function slugify(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().replace(/[ -]+/g, "-"); }

  function activeTopic() { return new URLSearchParams(location.search).get("topic") || ""; }

  function topicHref(slug) { return "/Blog" + (slug ? "?topic=" + encodeURIComponent(slug) : ""); }

  function topicsFrom(posts) {
    var map = {};
    posts.forEach(function (p) {
      var c = p && p.category;
      if (!c || !c.name) return;
      var slug = c.slug || slugify(c.name);
      (map[slug] = map[slug] || { slug: slug, name: c.name, n: 0 }).n++;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  function topicCardShell() {
    return '' +
      '<section class="enq-topics" aria-label="Browse by topic">' +
        '<div class="enq-head"><span class="enq-ico">' + ICON_TOPIC + '</span><span class="enq-head-t">Browse by Topic</span></div>' +
        '<ul class="enq-topic-list" aria-busy="true">' +
          '<li class="enq-sk"><a aria-hidden="true" tabindex="-1"><span class="enq-pop-t"></span></a></li>' +
          '<li class="enq-sk"><a aria-hidden="true" tabindex="-1"><span class="enq-pop-t"></span></a></li>' +
          '<li class="enq-sk"><a aria-hidden="true" tabindex="-1"><span class="enq-pop-t"></span></a></li>' +
        '</ul>' +
      '</section>';
  }

  function renderTopics(aside, bar, posts) {
    var topics = topicsFrom(posts), cur = activeTopic();
    var card = aside.querySelector(".enq-topics");
    if (!topics.length) { card.style.display = "none"; bar.style.display = "none"; return; }

    var rows = [{ slug: "", name: "All articles", n: posts.length }].concat(topics);
    card.querySelector(".enq-topic-list").outerHTML = '<ul class="enq-topic-list">' + rows.map(function (t) {
      var on = t.slug === cur;
      return '<li><a href="' + esc(topicHref(t.slug)) + '"' + (on ? ' class="on" aria-current="page"' : "") + '>' +
        '<span class="enq-topic-n">' + esc(t.name) + '</span><span class="enq-count">' + t.n + '</span></a></li>';
    }).join("") + '</ul>';

    /* tablet / phone: the card is far down the page there, so the same topics
       sit above the articles as chips (CSS shows one or the other) */
    var chips = bar.querySelector(".enq-chips");
    chips.innerHTML = rows.map(function (t) {
      var on = t.slug === cur;
      return '<a href="' + esc(topicHref(t.slug)) + '"' + (on ? ' class="on" aria-current="page"' : "") + '>' + esc(t.name) +
        ' <span>' + t.n + '</span></a>';
    }).join("");

    var now = topics.filter(function (t) { return t.slug === cur; })[0];
    var note = bar.querySelector(".enq-filter");
    if (cur) {
      note.innerHTML = 'Showing <b>' + esc(now ? now.name : cur.replace(/-/g, " ")) + '</b> <a href="/Blog">Show all articles</a>';
      note.hidden = false;
    }
  }

  function wireTopics(aside) {
    /* the chips bar goes at the top of the article column */
    var main = document.querySelector(".enq-main");
    var bar = document.createElement("div");
    bar.className = "enq-topics-bar";
    bar.innerHTML = '<nav class="enq-chips" aria-label="Blog topics"></nav><p class="enq-filter" hidden></p>';
    main.insertBefore(bar, main.firstChild);
    loadPosts().then(function (posts) { renderTopics(aside, bar, posts); });
  }

  /* ------------------------------------------------------------------- init */

  function wire(aside) {
    var source = aside.getAttribute("data-source") || "blog";
    var topics = source === "blog-list";
    /* Browse by Topic scrolls away with the page; the enquiry form and Most
       Popular sit in .enq-stick, the part that stays in view. */
    aside.innerHTML = (topics ? topicCardShell() : "") +
      '<div class="enq-stick">' + enquiryMarkup(++uid) + popularShell() + '</div>';
    wireEnquiry(aside, source);
    loadPopular(aside);
    if (topics) wireTopics(aside);
  }

  function init() { document.querySelectorAll("[data-enq-aside]").forEach(wire); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
