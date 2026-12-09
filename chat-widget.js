/* ==========================================================================
   CHAT BUTTON  (every page)
   A small round button in the bottom-right corner. Click it and a short form
   opens -- name, phone, question -- and the team calls back. Sent to the same
   place as the Contact page (POST /api/enquiry/message/: stored in the
   dashboard under Website messages, emailed to the sales team). No email is
   asked for; the phone number is how the team replies.

   Self-contained: this one file adds its own styles and markup, so a page only
   needs <script src="chat-widget.js" defer></script>.
   ========================================================================== */
(function () {
  "use strict";
  if (window.__ccw) return;
  window.__ccw = true;

  var BASE = location.hostname.endsWith(".up.railway.app") ? "https://crystal-production-eb2e.up.railway.app" : "";
  var API = BASE + "/api/enquiry/message/";
  var PHONE_TEXT = "022-49702803";

  /* ------------------------------------------------------------------ styles */
  var css = [
    ".ccw, .ccw * { box-sizing: border-box; }",
    ".ccw { --ccw-red: #ED3338; --ccw-red-deep: #c0282c; --ccw-ink: #1A1A1A; --ccw-line: #E4E4E7;",
    "  position: fixed; right: 20px; bottom: 20px; z-index: 9990; font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;",
    "  color: var(--ccw-ink); -webkit-font-smoothing: antialiased; }",

    /* the button */
    ".ccw-fab { position: relative; display: grid; place-items: center; width: 56px; height: 56px; padding: 0; border: 0; border-radius: 50%;",
    "  background: linear-gradient(135deg, var(--ccw-red) 0%, var(--ccw-red-deep) 100%); color: #fff; cursor: pointer;",
    "  box-shadow: 0 12px 28px -10px rgba(237,51,56,.75), 0 4px 10px -4px rgba(0,0,0,.25), inset 0 1px 0 rgba(255,255,255,.28);",
    "  transition: transform .25s cubic-bezier(.2,.8,.2,1), box-shadow .25s; -webkit-tap-highlight-color: transparent; }",
    ".ccw-fab:hover { transform: translateY(-2px) scale(1.05); box-shadow: 0 16px 32px -10px rgba(237,51,56,.85), 0 6px 12px -4px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.3); }",
    ".ccw-fab:active { transform: scale(.96); }",
    ".ccw-fab:focus-visible { outline: 3px solid #fff; outline-offset: 0; box-shadow: 0 0 0 6px var(--ccw-red); }",
    ".ccw-fab::before { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--ccw-red); opacity: 0; pointer-events: none; animation: ccw-ring 2.6s ease-out 1.2s 3; }",
    "@keyframes ccw-ring { 0% { transform: scale(1); opacity: .55; } 80%, 100% { transform: scale(1.7); opacity: 0; } }",
    ".ccw-ic { position: absolute; width: 26px; height: 26px; transition: transform .3s cubic-bezier(.2,.8,.2,1), opacity .2s; }",
    ".ccw-ic.close { opacity: 0; transform: rotate(-90deg) scale(.6); }",
    ".ccw.open .ccw-ic.chat { opacity: 0; transform: rotate(90deg) scale(.6); }",
    ".ccw.open .ccw-ic.close { opacity: 1; transform: none; }",
    ".ccw-dot { position: absolute; top: 2px; right: 2px; width: 13px; height: 13px; border-radius: 50%; background: #2DBE60; border: 2px solid #fff; }",
    ".ccw.open .ccw-dot, .ccw.seen .ccw-dot { display: none; }",

    /* hover label (desktop) */
    ".ccw-tip { position: absolute; right: 68px; bottom: 12px; padding: 7px 12px; border-radius: 999px; background: var(--ccw-ink); color: #fff; font-size: 13px; font-weight: 500;",
    "  white-space: nowrap; opacity: 0; transform: translateX(6px); pointer-events: none; transition: opacity .2s, transform .2s; }",
    ".ccw-fab:hover + .ccw-tip, .ccw-fab:focus-visible + .ccw-tip { opacity: 1; transform: none; }",
    ".ccw.open .ccw-tip { display: none; }",

    /* the panel */
    ".ccw-panel { position: absolute; right: 0; bottom: 70px; width: 356px; max-width: calc(100vw - 28px); max-height: calc(100vh - 110px); display: flex; flex-direction: column;",
    "  background: #fff; border-radius: 18px; overflow: hidden; box-shadow: 0 30px 70px -20px rgba(0,0,0,.45), 0 0 0 1px rgba(0,0,0,.06);",
    "  opacity: 0; visibility: hidden; transform: translateY(14px) scale(.97); transform-origin: bottom right;",
    "  transition: opacity .22s, transform .28s cubic-bezier(.2,.8,.2,1), visibility 0s .28s; }",
    ".ccw.open .ccw-panel { opacity: 1; visibility: visible; transform: none; transition-delay: 0s; }",
    ".ccw-head { display: flex; align-items: center; gap: 12px; padding: 16px 16px 16px 18px; color: #fff;",
    "  background: linear-gradient(135deg, var(--ccw-red) 0%, var(--ccw-red-deep) 100%); }",
    ".ccw-av { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: rgba(255,255,255,.18); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.55); }",
    ".ccw-av svg { width: 22px; height: 22px; }",
    ".ccw-ht { flex: 1; min-width: 0; }",
    ".ccw-ht b { display: block; font-size: 16px; font-weight: 700; line-height: 1.25; letter-spacing: -.005em; }",
    ".ccw-ht span { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: 12.5px; opacity: .92; }",
    ".ccw-ht span::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #7CF0A6; }",
    ".ccw-x { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #fff; cursor: pointer; transition: background .2s; }",
    ".ccw-x:hover { background: rgba(255,255,255,.18); }",
    ".ccw-x:focus-visible { outline: 2px solid #fff; }",
    ".ccw-x svg { width: 18px; height: 18px; }",

    ".ccw-body { padding: 16px 16px 14px; overflow-y: auto; overscroll-behavior: contain; background: #fff; }",
    ".ccw-hello { margin: 0 0 14px; padding: 11px 14px; border-radius: 14px 14px 14px 4px; background: #F3F4F6; font-size: 14px; line-height: 1.5; color: #2b2b2e; }",
    ".ccw-f { margin-bottom: 10px; }",
    ".ccw-f label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }",
    ".ccw-f input, .ccw-f textarea { display: block; width: 100%; padding: 12px 14px; border: 1.5px solid var(--ccw-line); border-radius: 10px; background: #fff; color: var(--ccw-ink);",
    "  font: inherit; font-size: 14.5px; line-height: 1.4; transition: border-color .2s, box-shadow .2s; -webkit-appearance: none; appearance: none; }",
    ".ccw-f textarea { min-height: 88px; resize: none; }",
    ".ccw-ph { display: flex; align-items: stretch; border: 1.5px solid var(--ccw-line); border-radius: 10px; background: #fff; transition: border-color .2s, box-shadow .2s; }",
    ".ccw-ph:focus-within { border-color: var(--ccw-red); box-shadow: 0 0 0 3px rgba(237,51,56,.14); }",
    ".ccw-f.err .ccw-ph { border-color: var(--ccw-red); background: #FFF6F6; }",
    ".ccw-cc { flex: none; display: flex; align-items: center; padding: 0 11px 0 13px; border-right: 1.5px solid var(--ccw-line); border-radius: 8px 0 0 8px; background: #F3F4F6; font-size: 14.5px; font-weight: 600; color: #3a3a40; }",
    ".ccw-ph input { border: 0 !important; box-shadow: none !important; background: transparent !important; border-radius: 0 10px 10px 0; letter-spacing: .04em; }",
    ".ccw-f input::placeholder, .ccw-f textarea::placeholder { color: #8b8b93; }",
    ".ccw-f input:focus, .ccw-f textarea:focus { outline: none; border-color: var(--ccw-red); box-shadow: 0 0 0 3px rgba(237,51,56,.14); }",
    ".ccw-f.err input, .ccw-f.err textarea { border-color: var(--ccw-red); background: #FFF6F6; }",
    ".ccw-m { display: none; margin-top: 5px; font-size: 12px; line-height: 1.35; color: var(--ccw-red-deep); }",
    ".ccw-f.err .ccw-m { display: block; }",
    ".ccw-hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }",
    ".ccw-send { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; margin-top: 4px; padding: 13px 16px; border: 0; border-radius: 10px; cursor: pointer;",
    "  background: linear-gradient(135deg, var(--ccw-red) 0%, var(--ccw-red-deep) 100%); color: #fff; font: inherit; font-size: 14.5px; font-weight: 600; letter-spacing: .01em;",
    "  box-shadow: 0 10px 22px -12px rgba(237,51,56,.9); transition: transform .2s, box-shadow .2s, opacity .2s; }",
    ".ccw-send:hover { transform: translateY(-1px); box-shadow: 0 14px 26px -12px rgba(237,51,56,.95); }",
    ".ccw-send:focus-visible { outline: 3px solid var(--ccw-ink); outline-offset: 2px; }",
    ".ccw-send[disabled] { opacity: .7; cursor: default; transform: none; }",
    ".ccw-send svg { width: 16px; height: 16px; }",
    ".ccw-fail { min-height: 0; margin: 8px 0 0; font-size: 12.5px; line-height: 1.45; color: var(--ccw-red-deep); }",
    ".ccw-fail:empty { display: none; }",
    ".ccw-foot { margin: 12px 0 0; text-align: center; font-size: 12.5px; color: #6b6b73; }",
    ".ccw-foot a { color: var(--ccw-ink); font-weight: 600; text-decoration: none; white-space: nowrap; }",
    ".ccw-foot a:hover { color: var(--ccw-red); }",

    /* sent */
    ".ccw-ok { display: none; padding: 34px 22px 30px; text-align: center; }",
    ".ccw.sent .ccw-ok { display: block; }",
    ".ccw.sent .ccw-form, .ccw.sent .ccw-hello { display: none; }",
    ".ccw-tick { display: grid; place-items: center; width: 58px; height: 58px; margin: 0 auto 14px; border-radius: 50%; background: #E9F8EF; color: #1E9E4F; }",
    ".ccw-tick svg { width: 28px; height: 28px; }",
    ".ccw-ok h4 { margin: 0 0 6px; font-size: 17px; font-weight: 700; }",
    ".ccw-ok p { margin: 0 0 16px; font-size: 14px; line-height: 1.55; color: #4a4a52; }",
    ".ccw-again { padding: 9px 16px; border: 1.5px solid var(--ccw-line); border-radius: 999px; background: #fff; color: var(--ccw-ink); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; transition: border-color .2s, color .2s; }",
    ".ccw-again:hover { border-color: var(--ccw-red); color: var(--ccw-red); }",

    /* phones: a bottom sheet, 16px inputs so iOS does not zoom on focus */
    "@media (max-width: 520px) {",
    "  .ccw { right: 14px; bottom: 14px; }",
    "  .ccw-fab { width: 52px; height: 52px; }",
    "  .ccw-tip { display: none; }",
    "  .ccw-panel { position: fixed; left: 10px; right: 10px; bottom: 76px; width: auto; max-width: none; max-height: calc(100vh - 96px); max-height: calc(100dvh - 96px); }",
    "  .ccw-f input, .ccw-f textarea { font-size: 16px; }",
    "}",

    /* get out of the way of full-screen overlays and print */
    "body:has(.mobile-menu.open) .ccw, body:has(.search-ov.open) .ccw, body:has(.fbar.drawer-open) .ccw { display: none; }",
    "@media print { .ccw { display: none; } }",
    "@media (prefers-reduced-motion: reduce) { .ccw *, .ccw-fab::before { animation: none !important; transition-duration: .01ms !important; } }"
  ].join("\n");

  var style = document.createElement("style");
  style.id = "ccw-style";
  style.textContent = css;

  /* ------------------------------------------------------------------ markup */
  var ICON_CHAT =
    '<svg class="ccw-ic chat" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M12 3.2c-4.97 0-9 3.5-9 7.8 0 2.2 1.05 4.2 2.75 5.6-.2 1.3-.85 2.5-1.75 3.4a.6.6 0 0 0 .5 1c2.1-.2 3.9-1 5.2-1.9.74.18 1.5.28 2.3.28 4.97 0 9-3.5 9-7.8S16.97 3.2 12 3.2Z" fill="currentColor"/>' +
    '<circle cx="8.2" cy="11" r="1.25" fill="#D92B31"/><circle cx="12" cy="11" r="1.25" fill="#D92B31"/><circle cx="15.8" cy="11" r="1.25" fill="#D92B31"/></svg>';
  var ICON_CLOSE =
    '<svg class="ccw-ic close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';
  var ICON_AV =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="2.8" y="12.5" width="3.6" height="5.6" rx="1.6" fill="currentColor" stroke="none"/><rect x="17.6" y="12.5" width="3.6" height="5.6" rx="1.6" fill="currentColor" stroke="none"/>' +
    '<path d="M19.4 18.1c0 1.6-1.9 2.6-4.4 2.6h-1.2"/></svg>';
  var ICON_X =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';
  var ICON_SEND =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  var ICON_TICK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  var html =
    '<button type="button" class="ccw-fab" aria-label="Chat with us" aria-expanded="false" aria-controls="ccw-panel">' +
      ICON_CHAT + ICON_CLOSE + '<span class="ccw-dot"></span></button>' +
    '<span class="ccw-tip" aria-hidden="true">Ask us anything</span>' +
    '<div class="ccw-panel" id="ccw-panel" role="dialog" aria-label="Send us a question">' +
      '<div class="ccw-head"><span class="ccw-av">' + ICON_AV + '</span>' +
        '<div class="ccw-ht"><b>Have a question?</b><span>We reply within one business day</span></div>' +
        '<button type="button" class="ccw-x" aria-label="Close chat">' + ICON_X + '</button></div>' +
      '<div class="ccw-body">' +
        '<p class="ccw-hello">Ask about a product, size or bulk order. Leave your number and our team will get back to you.</p>' +
        '<form class="ccw-form" novalidate>' +
          '<div class="ccw-f"><label for="ccw-n">Your name</label><input id="ccw-n" name="name" type="text" placeholder="Your name" autocomplete="name" maxlength="80" required>' +
            '<span class="ccw-m">Please enter your name.</span></div>' +
          '<div class="ccw-f"><label for="ccw-p">Mobile number (10 digits)</label><div class="ccw-ph"><span class="ccw-cc" aria-hidden="true">+91</span>' +
            '<input id="ccw-p" name="phone" type="tel" inputmode="numeric" placeholder="98765 43210" autocomplete="tel-national" maxlength="12" aria-describedby="ccw-pe" required></div>' +
            '<span class="ccw-m" id="ccw-pe">Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9).</span></div>' +
          '<div class="ccw-f"><label for="ccw-q">Your question</label><textarea id="ccw-q" name="message" placeholder="Your question: product, size, bulk order…" maxlength="1500" required></textarea>' +
            '<span class="ccw-m">Tell us a little about what you need.</span></div>' +
          '<div class="ccw-hp" aria-hidden="true"><label for="ccw-w">Leave this empty</label><input id="ccw-w" name="website" type="text" tabindex="-1" autocomplete="off"></div>' +
          '<button type="submit" class="ccw-send"><span class="ccw-sl">Send message</span>' + ICON_SEND + '</button>' +
          '<p class="ccw-fail" role="alert"></p>' +
        '</form>' +
        '<div class="ccw-ok" role="status"><span class="ccw-tick">' + ICON_TICK + '</span><h4>Message sent</h4><p class="ccw-thanks"></p>' +
          '<button type="button" class="ccw-again">Ask another question</button></div>' +
        '<p class="ccw-foot">Prefer to talk? Call <a href="tel:+912249702803">' + PHONE_TEXT + '</a></p>' +
      '</div>' +
    '</div>';

  /* -------------------------------------------------------------- validation */
  /* The digits of what was typed or pasted, as a 10-digit Indian mobile:
     a leading 91 or 0 (from +91 / 0 prefixes) is dropped. */
  function tenDigits(v) {
    var d = String(v || "").replace(/\D/g, "");
    if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2);
    else if (d.length === 11 && d.charAt(0) === "0") d = d.slice(1);
    return d;
  }
  /* exactly 10 digits, starting 6-9, and not one digit repeated (9999999999) */
  function validPhone(v) {
    var d = tenDigits(v);
    return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1{9}$/.test(d);
  }
  function check(el) {
    var v = el.value.trim(), ok;
    if (el.name === "name") ok = v.length >= 2 && /[A-Za-zऀ-ॿ]/.test(v);
    else if (el.name === "phone") ok = validPhone(v);
    else ok = v.length >= 5;
    el.closest(".ccw-f").classList.toggle("err", !ok);
    return ok;
  }

  /* -------------------------------------------------------------------- init */
  function init() {
    if (document.getElementById("ccw-style") || document.querySelector(".ccw")) return;
    document.head.appendChild(style);
    var root = document.createElement("div");
    root.className = "ccw";
    try { if (sessionStorage.getItem("ccw-seen")) root.className += " seen"; } catch (e) { /* storage may be blocked */ }
    root.innerHTML = html;
    document.body.appendChild(root);

    var fab = root.querySelector(".ccw-fab");
    var form = root.querySelector(".ccw-form");
    var fields = form.querySelectorAll("input[name=name], input[name=phone], textarea");
    var send = root.querySelector(".ccw-send");
    var sl = root.querySelector(".ccw-sl");
    var fail = root.querySelector(".ccw-fail");

    function setOpen(on) {
      root.classList.toggle("open", on);
      fab.setAttribute("aria-expanded", on ? "true" : "false");
      fab.setAttribute("aria-label", on ? "Close chat" : "Chat with us");
      if (on) {
        root.classList.add("seen");
        try { sessionStorage.setItem("ccw-seen", "1"); } catch (e) { /* ignore */ }
        if (!root.classList.contains("sent")) {
          setTimeout(function () { var first = form.querySelector(".ccw-f.err input, input[name=name]"); if (first && window.innerWidth > 520) first.focus(); }, 260);
        }
      }
    }
    fab.addEventListener("click", function () { setOpen(!root.classList.contains("open")); });
    root.querySelector(".ccw-x").addEventListener("click", function () { setOpen(false); fab.focus(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && root.classList.contains("open")) { setOpen(false); fab.focus(); }
    });

    fields.forEach(function (el) {
      el.addEventListener("blur", function () { if (el.value.trim() !== "") check(el); });
      el.addEventListener("input", function () { if (el.closest(".ccw-f").classList.contains("err")) check(el); });
    });
    /* digits only, shown as 98765 43210; a pasted +91 / 0 prefix is dropped */
    form.elements.phone.addEventListener("input", function () {
      var d = tenDigits(this.value).slice(0, 10);
      this.value = d.length > 5 ? d.slice(0, 5) + " " + d.slice(5) : d;
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (form.elements.website.value) return;           /* a bot filled the hidden field */
      var ok = true;
      fields.forEach(function (el) { if (!check(el)) ok = false; });
      if (!ok) { var bad = form.querySelector(".ccw-f.err input, .ccw-f.err textarea"); if (bad) bad.focus(); return; }

      var name = form.elements.name.value.trim();
      fail.textContent = "";
      send.disabled = true; sl.textContent = "Sending…";

      fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "contact",
          name: name,
          phone: "+91 " + tenDigits(form.elements.phone.value),
          subject: "Chat enquiry",
          message: form.elements.message.value.trim(),
          page: location.pathname + location.search
        })
      })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function () {
          root.querySelector(".ccw-thanks").textContent =
            "Thank you, " + name.split(/\s+/)[0] + ". Our team will call you back within one business day.";
          root.classList.add("sent");
          if (typeof window.gtag === "function") {
            try { window.gtag("event", "generate_lead", { event_category: "enquiry", event_label: "chat" }); } catch (x) { /* analytics must never break the form */ }
          }
        })
        .catch(function (x) {
          if (window.console) console.error("Chat enquiry failed:", x);
          fail.textContent = "Sorry, that did not go through. Please try again, or call " + PHONE_TEXT + ".";
        })
        .then(function () { send.disabled = false; sl.textContent = "Send message"; });
    });

    root.querySelector(".ccw-again").addEventListener("click", function () {
      form.reset();
      form.querySelectorAll(".ccw-f.err").forEach(function (f) { f.classList.remove("err"); });
      root.classList.remove("sent");
      var first = form.elements.name; if (first && window.innerWidth > 520) first.focus();
    });
  }

  if (document.body) init();
  else document.addEventListener("DOMContentLoaded", init);
})();
