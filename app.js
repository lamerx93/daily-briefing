(() => {
  "use strict";

  /* A timeline. Views are addressed by the hash:
       #/                    the timeline: unread posts, newest edition first, without end
       #/search              search, and the terms of the last few days
       #/saved               posts kept for later
       #/you                 today's goal, the rating, the streak and milestones
       #/history             what has been read, latest first
       #/editions            every edition, newest first
       #/2026-11-24          one day, every post
       #/2026-11-24/slug     one article, as a thread
     Each day is one file in data/. Articles can be added to a day at any hour. */

  const app = document.getElementById("app");
  const bar = document.getElementById("bar");
  const dock = document.getElementById("dock");
  const notice = document.getElementById("notice");
  const fresh = document.getElementById("fresh");
  const toast = document.getElementById("toast");

  const SECTIONS = [
    ["world", "Big world news"],
    ["agents", "AI and agents"],
    ["techniques", "For your requirements"],
    ["field", "In our field"],
    ["market", "Asia market"]
  ];
  const SECTION_NAME = Object.fromEntries(SECTIONS);
  const KIND_NAME = { deepdive: "Deep dive", plain: "Say it simply" };
  // The tags for the few stories that matter most. Each day's file says which, and why.
  const FLAIRS = { major: ["Big deal", "bolt"], act: ["Act on this", "flag"], asked: ["You'll be asked", "thread"] };
  const TABS = [
    ["all", "For you"], ["flair", "Must read"], ["world", "World"], ["agents", "AI"], ["market", "Asia"], ["techniques", "Requirements"], ["field", "Our field"], ["lessons", "Lessons"]
  ];

  /* ---------- small helpers ---------- */

  function el(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else node.setAttribute(k, v === true ? "" : v);
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === null || kid === undefined || kid === false) continue;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return node;
  }

  // Plain text with **bold** spans. Nothing else is interpreted.
  function rich(text) {
    const frag = document.createDocumentFragment();
    String(text || "").split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) frag.append(el("strong", { text: part.slice(2, -2) }));
      else if (part) frag.append(part);
    });
    return frag;
  }

  function safeUrl(url) {
    try {
      const u = new URL(url);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch (e) {
      return null;
    }
  }
  function sourceLinks(list) {
    const out = [];
    (list || []).forEach((s) => {
      const href = safeUrl(s.url);
      if (!href) return;
      if (out.length) out.push(", ");
      out.push(el("a", { href, target: "_blank", rel: "noopener", title: s.title || null }, s.publisher || s.title || "Source"));
    });
    return out;
  }

  function parseDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d, 12);
  }
  const fmt = (opts) => (iso) => new Intl.DateTimeFormat("en-GB", opts).format(parseDate(iso));
  const longDate = fmt({ weekday: "long", day: "numeric", month: "long" });
  const midDate = fmt({ weekday: "short", day: "numeric", month: "short" });
  const shortDate = fmt({ day: "numeric", month: "short" });

  function bodyOf(a) { return Array.isArray(a.body) ? a.body : a.body ? [a.body] : []; }
  function teaser(a) {
    if (a.dek) return a.dek;
    if (a.kind === "plain") return a.stair || a.simple || "";
    const first = bodyOf(a)[0] || "";
    const cut = first.match(/^.{40,170}?[.!?](?=\s|$)/);
    return cut ? cut[0] : first.slice(0, 160);
  }
  function minutes(a) {
    const words = JSON.stringify([a.headline, a.dek, a.body, a.soWhat, a.steps, a.forRequirements, a.example, a.stair, a.simple, a.analogy, a.background,
      a.keyPoints, a.deeper, a.timeline, a.counter, a.watch, a.ask, a.pitfalls]).split(/\s+/).length;
    return Math.max(1, Math.round(words / 220));
  }
  function whereOf(a) { return a.kind === "story" ? SECTION_NAME[a.section] || "News" : KIND_NAME[a.kind] || "Article"; }

  /* ---------- reading record (this device only), one entry per article ---------- */

  const store = {
    all() {
      try {
        const v = JSON.parse(localStorage.getItem("briefing.read.v2") || "[]");
        return new Set(Array.isArray(v) ? v : []);
      } catch (e) {
        return new Set();
      }
    },
    has(date, id) { return this.all().has(date + "/" + id); },
    set(date, id, read) {
      try {
        const set = this.all();
        if (read) set.add(date + "/" + id); else set.delete(date + "/" + id);
        localStorage.setItem("briefing.read.v2", JSON.stringify([...set].sort().slice(-4000)));
        readLog.set(date + "/" + id, read);
        if (read) streak.mark();
      } catch (e) { /* private mode: nothing is kept between visits */ }
    }
  };

  // When each article was read, kept beside the record above: { "2026-12-22/slug": 1766371380000 }.
  // Articles read before this existed have no time, and are never given one.
  const readLog = {
    all() {
      try {
        const v = JSON.parse(localStorage.getItem("briefing.readlog.v1") || "{}");
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
      } catch (e) {
        return {};
      }
    },
    set(key, read) {
      const log = this.all();
      if (read) log[key] = Date.now(); else delete log[key];
      const newest = Object.entries(log).sort((a, b) => b[1] - a[1]).slice(0, 4000);
      localStorage.setItem("briefing.readlog.v1", JSON.stringify(Object.fromEntries(newest)));
    }
  };

  // The days on which something was read, for the run of days in a row.
  function isoOf(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function keptList(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }
  function keepIn(key, value, max) {
    try {
      const set = new Set(keptList(key));
      set.add(value);
      localStorage.setItem(key, JSON.stringify([...set].sort().slice(-max)));
    } catch (e) { /* private mode */ }
  }
  const streak = {
    mark() { keepIn("briefing.days.v1", isoOf(new Date()), 400); },
    // One missed day in any seven is a rest day: it does not count, and it does not break the run.
    count() {
      const set = new Set(keptList("briefing.days.v1"));
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      if (!set.has(isoOf(d))) d.setDate(d.getDate() - 1);
      let n = 0;
      let sinceRest = 7;
      for (;;) {
        if (set.has(isoOf(d))) { n += 1; sinceRest += 1; }
        else {
          const before = new Date(d);
          before.setDate(before.getDate() - 1);
          if (sinceRest < 6 || !set.has(isoOf(before))) break;
          sinceRest = 0;
        }
        d.setDate(d.getDate() - 1);
      }
      return n;
    }
  };
  const answered = {
    has(date, id) { return keptList("briefing.quiz.v1").includes(date + "/" + id); },
    add(date, id) { keepIn("briefing.quiz.v1", date + "/" + id, 400); }
  };
  function unreadCount(date, ids) {
    const set = store.all();
    return (ids || []).filter((id) => !set.has(date + "/" + id)).length;
  }
  function countLine(total, unread) {
    const n = total + (total === 1 ? " article" : " articles");
    if (!unread) return n + ", all read";
    return n + ", " + unread + " unread";
  }

  /* ---------- data ---------- */

  let index = null;
  const days = {};

  async function getJson(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(path + " " + res.status);
    return { data: await res.json(), cached: res.headers.get("x-briefing-cache") === "1" };
  }
  async function loadIndex(force) {
    if (index && !force) return index;
    const got = await getJson("data/index.json");
    index = got.data;
    offline = got.cached || navigator.onLine === false;
    return index;
  }
  const coming = {};   // days on their way, so that no day is fetched twice at once
  async function loadDay(date, force) {
    if (days[date] && !force) return days[date];
    if (coming[date] && !force) return coming[date];
    const p = getJson("data/" + date + ".json").then((got) => { days[date] = got.data; return got.data; });
    coming[date] = p;
    try { return await p; } finally { if (coming[date] === p) delete coming[date]; }
  }
  let offline = false;
  function say(msg) {
    notice.textContent = msg || "";
    notice.hidden = !msg;
  }

  /* ---------- pictures: Hokusai's eight waterfalls, in rotation ---------- */

  const FALLS = [
    ["amida", "The Amida Falls in the far reaches of the Kisokaidō road", 1433],
    ["kirifuri", "Kirifuri Waterfall at Kurokami Mountain in Shimotsuke", 1425],
    ["yoshitsune", "The waterfall where Yoshitsune washed his horse, at Yoshino", 1432],
    ["yoro", "Yōrō Waterfall in Mino Province", 1407],
    ["ono", "Ono Waterfall on the Kisokaidō", 1400],
    ["aoigaoka", "The falls at Aoigaoka in Edo", 1441],
    ["roben", "Rōben Waterfall at Ōyama in Sagami Province", 1417],
    ["kiyotaki", "Kiyotaki Kannon Waterfall at Sakanoshita on the Tōkaidō", 1427]
  ];
  function dayNumber(date) { return Math.round(parseDate(date).getTime() / 86400000); }

  /* ---------- drawing ---------- */

  const ICONS = {
    home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.4 15.4 21 21",
    saved: "M6 3.5h12V21l-6-4.6L6 21z",
    history: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3.2 2",
    you: "M12 12.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM3.5 21c.8-4 4.3-6 8.5-6s7.7 2 8.5 6",
    bolt: "M13 2.5 5 13.5h6l-1 8 8-11h-6z",
    flag: "M6 21V4M6 4.5h12l-2.5 4 2.5 4H6",
    up: "M12 4l8 9h-4.5v7h-7v-7H4z",
    down: "M12 20l-8-9h4.5V4h7v7H20z",
    flame: "M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2.2-4.5.3 1.5 1 2.3 1.8 2.5C10 9 10.5 5.5 12 3z",
    editions: "M4 5.5h16V20H4zM4 10h16M8 3v4M16 3v4",
    thread: "M4 4.5h16v11.5h-8L7 20.5V16H4z",
    check: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.2l2.8 2.8L16.2 9.5",
    share: "M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12v8.5h14V12",
    back: "M20 12H4.5M11 5l-7 7 7 7",
    chevron: "M6 9l6 6 6-6",
    ask: "M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9zM18.5 15.5v5M16 18h5",
    pin: "M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5zM12 13v8"
  };
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "i i-" + name);
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    return svg;
  }
  function avatar(kind) {
    return el("span", { class: "av" }, el("img", { src: "pictures/av-" + kind + ".webp", width: 44, height: 44, alt: "", decoding: "async" }));
  }
  function kindOf(a) { return a.kind === "story" ? a.section || "agents" : a.kind; }
  function lines(v) { return (Array.isArray(v) ? v : v ? [v] : []).filter((x) => typeof x === "string" && x.trim()); }
  function publisher(a) { return a.kind === "story" && a.sources && a.sources[0] ? a.sources[0].publisher || "" : ""; }

  // "12m", "3h", then the date. Articles are stamped in Singapore time.
  function ago(date, time) {
    const then = Date.parse(date + "T" + (time || "07:00") + ":00+08:00");
    const mins = Math.floor((Date.now() - then) / 60000);
    if (!Number.isFinite(mins) || mins < 0) return shortDate(date);
    if (mins < 60) return Math.max(1, mins) + "m";
    if (mins < 24 * 60) return Math.floor(mins / 60) + "h";
    return shortDate(date);
  }

  let toastTimer = 0;
  function flash(msg) {
    toast.textContent = msg;
    toast.hidden = false;
    move(toast, [{ transform: "translate(-50%, 28px) scale(0.85)", opacity: 0 }, { transform: "translate(-50%, 0)", opacity: 1 }], 380, SPRING);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      const out = move(toast, [{ transform: "translate(-50%, 0)", opacity: 1 }, { transform: "translate(-50%, 16px) scale(0.95)", opacity: 0 }], 160);
      if (out) out.onfinish = () => { toast.hidden = true; }; else toast.hidden = true;
    }, 1800);
  }

  /* ---------- motion ---------- */

  // Every movement answers something the reader did, is over in under half a second, never holds
  // up a tap, and is left out altogether when the phone is set to reduce motion.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
  const GLIDE = "cubic-bezier(0.32, 0.72, 0, 1)";
  function move(node, frames, ms, easing, extra) {
    if (!node || !node.animate || calm.matches) return null;
    return node.animate(frames, { duration: ms, easing: easing || GLIDE, ...(extra || {}) });
  }

  // A real tap on the phone's motor. iPhones only allow it when the finger lands on a native
  // switch, so each button carries an invisible one. Its own click stops there, or the button
  // would hear every tap twice.
  const canTick = "switch" in HTMLInputElement.prototype;
  function tick(button) {
    if (!canTick) return button;
    const input = el("input", { type: "checkbox", switch: "", tabindex: "-1" });
    input.addEventListener("click", (e) => e.stopPropagation());
    button.append(el("label", { class: "tick", "aria-hidden": "true" }, input));
    return button;
  }

  // Open or close something in place.
  function unfold(node, open, done) {
    if (node.folding) { node.folding.cancel(); node.folding = null; }
    node.hidden = false;
    const cs = getComputedStyle(node);
    const full = { height: node.offsetHeight + "px", marginTop: cs.marginTop, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, opacity: 1 };
    const none = { height: "0px", marginTop: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 };
    const end = () => { node.style.overflow = ""; node.folding = null; if (!open) node.hidden = true; if (done) done(); };
    const anim = move(node, open ? [none, full] : [full, none], open ? 300 : 220);
    if (!anim) { end(); return; }
    node.style.overflow = "hidden";
    node.folding = anim;
    anim.onfinish = end;
    if (open) [...node.children].slice(0, 8).forEach((c, i) => move(c, [{ transform: "translateY(10px)", opacity: 0 }, { transform: "none", opacity: 1 }], 280, GLIDE, { delay: 40 + i * 35, fill: "backwards" }));
  }

  function burst(from, colour) {
    if (calm.matches || !from) return;
    const r = from.getBoundingClientRect();
    for (let i = 0; i < 10; i += 1) {
      const dot = el("i", { class: "spark", "aria-hidden": "true" });
      dot.style.left = r.left + r.width / 2 + "px";
      dot.style.top = r.top + r.height / 2 + "px";
      dot.style.background = colour || ["var(--accent)", "#e8b84a", "#4d86a8"][i % 3];
      document.body.append(dot);
      const a = i * 0.628 + Math.random() * 0.4;
      const d = 20 + Math.random() * 18;
      const fly = dot.animate([
        { transform: "translate(-50%, -50%) scale(1)" },
        { transform: "translate(calc(-50% + " + Math.cos(a) * d + "px), calc(-50% + " + Math.sin(a) * d + "px)) scale(0.9)", offset: 0.6 },
        { transform: "translate(calc(-50% + " + Math.cos(a) * d * 1.15 + "px), calc(-50% + " + Math.sin(a) * d * 1.15 + "px)) scale(0)" }
      ], { duration: 460 + Math.random() * 160, easing: "cubic-bezier(0.1, 0.8, 0.3, 1)", fill: "both" });
      fly.onfinish = () => dot.remove();
    }
  }

  // How each icon answers when its button is pressed.
  function zing(button, how) {
    const i = button && button.querySelector(".i");
    if (!i) return;
    if (how === "up" || how === "down") {
      const s = how === "up" ? -1 : 1;
      move(i, [{ transform: "none" }, { transform: "translateY(" + s * 10 + "px) scale(1.2)", offset: 0.35 }, { transform: "translateY(" + s * -3 + "px) scale(0.92)", offset: 0.7 }, { transform: "none" }], 420, "ease-out");
    } else if (how === "draw") {
      const p = i.firstElementChild;
      p.setAttribute("pathLength", "100");
      move(p, [{ strokeDasharray: "100 100", strokeDashoffset: "100" }, { strokeDasharray: "100 100", strokeDashoffset: "0" }], 420, "ease-out");
      move(i, [{ transform: "scale(0.7)" }, { transform: "scale(1.25)", offset: 0.6 }, { transform: "none" }], 420, "ease-out");
    } else {
      move(i, [{ transform: "scale(0.6)" }, { transform: "none" }], 420, SPRING);
    }
  }
  function shake(node) {
    move(node, [0, -8, 7, -5, 3, 0].map((x) => ({ transform: "translateX(" + x + "px)" })), 360, "ease-out");
  }

  // Run a number up to its new value.
  function count(node, from, to, write) {
    if (calm.matches || from === to) { node.textContent = write(to); return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 600));
      node.textContent = write(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    node.textContent = write(from);
    requestAnimationFrame(step);
  }

  // Posts settle into place as they are scrolled to, and only what is on screen is ever animated:
  // a long timeline would stutter otherwise. They stay readable throughout, so a fast flick never
  // meets a blank page.
  const risen = new WeakSet();
  const riser = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const n = e.target;
      if (!e.isIntersecting) return;
      riser.unobserve(n);
      if (risen.has(n)) return;
      risen.add(n);
      if (e.boundingClientRect.top > window.innerHeight * 0.55 && window.scrollY > lastTop) {
        move(n, [{ transform: "translateY(36px) scale(0.97)", opacity: 0.3 }, { transform: "none", opacity: 1 }], 480);
      }
    });
    lastTop = window.scrollY;
  }) : null;
  let lastTop = 0;
  function rise(nodes) {
    if (riser && !calm.matches) nodes.forEach((n) => { if (n.matches && n.matches(".post")) riser.observe(n); });
  }
  // The posts already on screen, one after another.
  function cascade() {
    [...app.children].filter((n) => n.getBoundingClientRect().top < window.innerHeight).slice(0, 7).forEach((n, i) =>
      move(n, [{ transform: "translateY(26px)", opacity: 0 }, { transform: "none", opacity: 1 }], 420, GLIDE, { delay: i * 45, fill: "backwards" }));
  }

  // Going from one view to the next: forward slides in over the old page, Back uncovers it, and the
  // section's picture travels with the article. Phones without view transitions get a plain slide.
  let turning = null;
  function pictureOf(key) {
    const n = key && app.querySelector('[data-key="' + key + '"] .av');
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return r.top > 40 && r.bottom < window.innerHeight - 40 ? n : null;
  }
  async function turn(kind, key, swap) {
    if (kind === "none" || calm.matches || document.hidden) { swap(); return; }
    if (!document.startViewTransition) {
      swap();
      move(app, [{ transform: kind === "fwd" ? "translateX(60px)" : kind === "back" ? "translateX(-40px)" : "translateY(10px)", opacity: 0 }, { transform: "none", opacity: 1 }], 260);
      return;
    }
    const root = document.documentElement;
    const was = pictureOf(key);
    let now = null;
    root.dataset.turn = kind;
    if (was) was.style.viewTransitionName = "picture";
    const t = document.startViewTransition(() => {
      if (was) was.style.viewTransitionName = "";
      swap();
      now = was && pictureOf(key);
      if (now) now.style.viewTransitionName = "picture";
      const from = kind === "fwd" ? 36 : kind === "back" ? -28 : 0;
      if (from) move(bar.querySelector("h1, .ttl"), [{ transform: "translateX(" + from + "px)", opacity: 0 }, { transform: "none", opacity: 1 }], 320);
    });
    turning = t;
    t.ready.catch(() => {});
    t.finished.catch(() => {}).then(() => {
      if (now) now.style.viewTransitionName = "";
      if (turning === t) { turning = null; delete root.dataset.turn; }
    });
    await t.updateCallbackDone;
  }

  // Folding lists open and close softly too.
  document.addEventListener("click", (e) => {
    const s = e.target.closest && e.target.closest("summary");
    const box = s && s.parentElement;
    const inner = s && s.nextElementSibling;
    if (!inner || calm.matches) return;
    e.preventDefault();
    if (box.open && !box.classList.contains("closing")) {
      box.classList.add("closing");
      unfold(inner, false, () => { box.open = false; inner.hidden = false; box.classList.remove("closing"); });
    } else {
      box.classList.remove("closing");
      box.open = true;
      unfold(inner, true);
    }
  });

  /* ---------- kept for later, and already seen (this device only) ---------- */

  const saved = {
    has(key) { return keptList("briefing.saved.v1").includes(key); },
    toggle(key) {
      const list = keptList("briefing.saved.v1");
      const next = list.includes(key) ? list.filter((k) => k !== key) : [key, ...list];
      try { localStorage.setItem("briefing.saved.v1", JSON.stringify(next.slice(0, 500))); } catch (e) { /* private mode */ }
      return next.includes(key);
    }
  };
  // A post that has rested on screen drops below the ones not seen yet, next time the timeline is built.
  const watcher = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      clearTimeout(e.target.seenTimer);
      if (e.isIntersecting) e.target.seenTimer = setTimeout(() => {
        keepIn("briefing.seen.v1", e.target.dataset.key, 1500);
        watcher.unobserve(e.target);
      }, 1500);
    });
  }, { threshold: 0.6 }) : null;

  /* ---------- points, the daily goal and the rating (this device only) ---------- */

  // Points come only from reading and answering, once each: never from opening the app or scrolling.
  const PAY = { thread: 10, facts: 3, right: 15, tried: 5, word: 2 };
  const RATINGS = [["CCC", 0], ["B", 50], ["BB", 200], ["BBB", 450], ["A", 900], ["AA", 1800], ["AAA", 3500]];
  const BADGES = [
    ["week", "7 days running", 7, () => streak.count()],
    ["threads25", "25 threads finished", 25, (p) => p.threads],
    ["right10", "10 questions right", 10, (p) => p.right],
    ["words30", "30 words learned", 30, (p) => p.words],
    ["month", "30 days running", 30, () => streak.count()],
    ["threads100", "100 threads finished", 100, (p) => p.threads]
  ];
  const play = {
    get() {
      let p = null;
      try { p = JSON.parse(localStorage.getItem("briefing.play.v1") || "null"); } catch (e) { /* start again */ }
      if (p && typeof p === "object" && p.got) return p;
      // The first time, everything already read is paid for, but not towards today.
      p = { total: 0, threads: 0, right: 0, words: 0, goal: 50, days: {}, got: {}, badges: {} };
      store.all().forEach((key) => { p.got["thread:" + key] = 1; p.total += PAY.thread; p.threads += 1; });
      this.put(p);
      return p;
    },
    put(p) { try { localStorage.setItem("briefing.play.v1", JSON.stringify(p)); } catch (e) { /* private mode */ } },
    has(what, key) { return !!this.get().got[what + ":" + key]; },
    today(p) { return (p || this.get()).days[isoOf(new Date())] || 0; },
    rating(total) {
      let at = 0;
      RATINGS.forEach((r, i) => { if (total >= r[1]) at = i; });
      const next = RATINGS[at + 1] || null;
      return { name: RATINGS[at][0], next: next && next[0], left: next ? next[1] - total : 0, share: next ? (total - RATINGS[at][1]) / (next[1] - RATINGS[at][1]) : 1 };
    }
  };

  // Pay for one thing, once, and show it at once. `from` is what was tapped, if anything was.
  function award(what, key, pts, from) {
    const p = play.get();
    if (p.got[what + ":" + key]) return 0;
    const iso = isoOf(new Date());
    const was = p.days[iso] || 0;
    const rated = play.rating(p.total).name;
    p.got[what + ":" + key] = 1;
    p.total += pts;
    p.days[iso] = was + pts;
    if (what === "thread") p.threads += 1;
    if (what === "word") p.words += 1;
    if (what === "quiz" && pts === PAY.right) p.right += 1;
    streak.mark();
    const won = BADGES.filter(([id, , need, count]) => !p.badges[id] && count(p) >= need);
    won.forEach(([id]) => { p.badges[id] = Date.now(); });
    play.put(p);
    pop("+" + pts, from);
    const now = play.rating(p.total).name;
    if (now !== rated) cheer("Upgraded to " + now, now === "BBB" ? "You're investment grade." : now === "AAA" ? "Top of the stack." : play.rating(p.total).left + " points to the next one.");
    else if (was < p.goal && p.days[iso] >= p.goal) cheer("Today's goal is done", streak.count() > 1 ? streak.count() + " days running. Anything more is a bonus." : "Anything more is a bonus.");
    else if (won.length) cheer(won[0][1], "New milestone.");
    meter();
    return pts;
  }

  function pop(text, from) {
    const r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : null;
    const node = el("span", { class: "pop", "aria-hidden": "true", text });
    node.style.left = (r ? Math.min(window.innerWidth - 60, r.left + 8) : window.innerWidth / 2 - 20) + "px";
    node.style.top = (r ? r.top - 6 : window.innerHeight * 0.6) + "px";
    document.body.append(node);
    setTimeout(() => node.remove(), 1100);
  }
  let cheerTimer = 0;
  function cheer(title, text) {
    document.querySelectorAll(".cheer").forEach((n) => n.remove());
    const node = el("div", { class: "cheer", role: "status" }, el("b", { text: title }), el("span", { text }));
    for (let i = 0; i < 18; i += 1) {
      const bit = el("i", { "aria-hidden": "true" });
      bit.style.setProperty("--x", Math.round(Math.cos(i * 0.349) * (90 + (i % 4) * 28)) + "px");
      bit.style.setProperty("--y", Math.round(Math.sin(i * 0.349) * (70 + (i % 3) * 30)) + "px");
      bit.style.setProperty("--r", i * 47 + "deg");
      node.append(bit);
    }
    node.addEventListener("click", () => node.remove());
    document.body.append(node);
    clearTimeout(cheerTimer);
    cheerTimer = setTimeout(() => node.remove(), 3200);
  }

  function ring(share, cls) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 36 36");
    svg.setAttribute("class", "ring " + (cls || ""));
    svg.setAttribute("aria-hidden", "true");
    ["track", "fill"].forEach((name) => {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", 18); c.setAttribute("cy", 18); c.setAttribute("r", 15);
      c.setAttribute("class", name);
      svg.append(c);
    });
    svg.style.setProperty("--share", Math.min(1, share));
    return svg;
  }
  // The streak and today's ring at the top of the timeline.
  let metered = null;   // the points last shown
  function meter() {
    const box = bar.querySelector(".meter");
    if (!box) return;
    const p = play.get();
    const run = streak.count();
    const got = play.today(p);
    box.setAttribute("aria-label", got + " of " + p.goal + " points today" + (run > 1 ? ", " + run + " days running" : "") + ". Your progress");
    let r = box.querySelector(".ring");
    const from = metered === null ? got : metered;
    if (!r) { r = ring(from / p.goal); box.append(el("span", { class: "run" }), r, el("span", { class: "pts" })); }
    box.querySelector(".run").replaceChildren(...(run > 1 ? [icon("flame"), String(run)] : []));
    // Points earned since it was last on screen run up in front of the reader.
    count(box.querySelector(".pts"), from, got, (n) => n + "/" + p.goal);
    if (got > from) move(box, [{ transform: "none" }, { transform: "scale(1.14)", offset: 0.4 }, { transform: "none" }], 520, "ease-out");
    metered = got;
    requestAnimationFrame(() => requestAnimationFrame(() => r.style.setProperty("--share", Math.min(1, got / p.goal))));
    r.classList.toggle("is-full", got >= p.goal);
  }

  /* ---------- votes, which tune the order of the timeline ---------- */

  // What a vote is about: the section, the country a market headline opens with, and the names in the story.
  function traits(a) {
    const out = [];
    if (a.kind === "story") out.push(SECTION_NAME[a.section] || "");
    else out.push(KIND_NAME[a.kind] || "");
    const land = a.section === "market" && String(a.headline).match(/^([A-Z][A-Za-z ]{2,18}):/);
    if (land) out.push(land[1]);
    (a.background || []).slice(0, 4).forEach((b) => { if (b && b.name) out.push(b.name); });
    return [...new Set(out.filter(Boolean))];
  }
  const votes = {
    all() {
      try {
        const v = JSON.parse(localStorage.getItem("briefing.votes.v1") || "{}");
        return v && typeof v === "object" ? v : {};
      } catch (e) {
        return {};
      }
    },
    of(key) { const v = this.all()[key]; return v ? v.v : 0; },
    set(key, a, v) {
      const all = this.all();
      if (v) all[key] = { v, t: traits(a) }; else delete all[key];
      try { localStorage.setItem("briefing.votes.v1", JSON.stringify(Object.fromEntries(Object.entries(all).slice(-600)))); } catch (e) { /* private mode */ }
    },
    clear() { try { localStorage.removeItem("briefing.votes.v1"); } catch (e) { /* private mode */ } },
    tastes() {
      const w = {};
      Object.values(this.all()).forEach((x) => (x.t || []).forEach((t) => { w[t] = (w[t] || 0) + x.v; }));
      return w;
    }
  };
  // Places a post moves up (or down, when negative). Never more than four, so nothing is buried.
  function pull(a, tastes) {
    const sum = traits(a).reduce((n, t) => n + Math.max(-2, Math.min(2, tastes[t] || 0)), 0);
    return Math.max(-4, Math.min(4, sum));
  }
  function reasonFor(a, tastes) {
    const best = traits(a).map((t) => [t, tastes[t] || 0]).sort((x, y) => y[1] - x[1])[0];
    return best && best[1] >= 2 ? "Because you upvote " + best[0] : null;
  }

  /* ---------- words, which come back until they stick ---------- */

  const words = {
    all() {
      try {
        const v = JSON.parse(localStorage.getItem("briefing.words.v1") || "{}");
        return v && typeof v === "object" ? v : {};
      } catch (e) {
        return {};
      }
    },
    // Known words return after two weeks, then a month and longer. New ones return in three days.
    mark(t, knew) {
      const all = this.all();
      const k = t.term.toLowerCase();
      const n = knew ? ((all[k] && all[k].n) || 0) + 1 : 0;
      all[k] = { term: t.term, meaning: t.meaning, n, due: Date.now() + (knew ? 14 * n : 3) * 86400000 };
      try { localStorage.setItem("briefing.words.v1", JSON.stringify(all)); } catch (e) { /* private mode */ }
    },
    due() { return Object.values(this.all()).filter((w) => w.due < Date.now()).sort((a, b) => a.due - b.due); }
  };
  function wordPost(t, back) {
    const k = t.term.toLowerCase();
    const rounds = (words.all()[k] || {}).n || 0;
    const answer = el("div", { class: "answer", hidden: true });
    const show = tick(el("button", { type: "button", class: "btn", text: "Show the answer" }));
    show.addEventListener("click", () => {
      show.remove();
      const done = (knew) => (e) => {
        words.mark(t, knew);
        award("word", k + (back ? "/" + rounds + "/" + isoOf(new Date()) : ""), PAY.word, e.currentTarget);
        if (knew) burst(e.currentTarget);
        pair.replaceChildren(el("p", { class: "foot", text: knew ? "Good. You'll see it again in a couple of weeks." : "It will come back in three days." }));
      };
      const yes = tick(el("button", { type: "button", class: "btn", text: "Knew it" }));
      const no = tick(el("button", { type: "button", class: "btn", text: "New to me" }));
      yes.addEventListener("click", done(true));
      no.addEventListener("click", done(false));
      const pair = el("div", { class: "duo" }, yes, no);
      answer.append(el("p", null, rich(t.meaning)), pair);
      unfold(answer, true);
      move(word, [{ transform: "perspective(500px) rotateX(-80deg)", opacity: 0 }, { transform: "none", opacity: 1 }], 480, SPRING);
    });
    const word = el("p", { class: "say loud term", text: t.term });
    return el("article", { class: "post plainpost", "data-key": "word/" + k },
      avatar("plain"),
      el("div", { class: "col" },
        byline("plain", back ? "Do you still know this?" : "Do you know this?", "Word check", ""),
        word, show, answer));
  }

  /* ---------- asking Claude ---------- */

  // Opens a new chat in the Claude app with the question written and ready to send. Everything
  // Claude needs travels in the question, because it cannot read this app's pages.
  const ASKS = [
    ["More detail", "Give me more detail on this story. Read the sources below first, then search for anything newer. Tell me what the summary leaves out, how it works, what is disputed, and what to watch."],
    ["Explain it simply", "Explain this to me in plain language, as if I had to repeat it to someone non-technical in two minutes. Start with one sentence, then an everyday comparison, then the one thing people get wrong."],
    ["What it means for my work", "What does this mean for my work? Read the sources below first. Be specific about what I should do, ask or put in a requirement, and say plainly if it does not matter much."]
  ];
  function askText(date, a, ask) {
    const facts = a.kind === "deepdive" ? (a.steps || []).map((s) => s.title)
      : a.kind === "plain" ? [a.simple] : lines(a.keyPoints).length ? lines(a.keyPoints) : bodyOf(a).slice(0, 2);
    const src = (a.sources || []).filter((s) => safeUrl(s.url)).slice(0, 5);
    return [
      ask,
      "",
      "From my daily briefing, " + longDate(date) + " " + date.slice(0, 4) + ": " + a.headline,
      a.kind === "plain" ? a.stair || "" : a.dek || "",
      ...facts.filter(Boolean).map((f) => "- " + f),
      ...(src.length ? ["", "Sources:", ...src.map((s) => "- " + (s.publisher || s.title || "Source") + ": " + safeUrl(s.url))] : [])
    ].join("\n").replace(/\*\*/g, "").slice(0, 6000);
  }
  function askLink(date, a, ask, attrs, ...kids) {
    const text = askText(date, a, ask);
    // encodeURIComponent, never "+" for a space: the app shows the plus signs.
    const link = el("a", { href: "https://claude.ai/new?q=" + encodeURIComponent(text), target: "_blank", rel: "noopener", ...attrs }, kids);
    link.addEventListener("click", () => {
      // A spare copy, in case the chat opens empty.
      try { navigator.clipboard.writeText(text).then(() => flash("Question copied too"), () => {}); } catch (e) { /* no clipboard here */ }
    });
    return link;
  }
  function askRow(date, a) {
    return el("section", { class: "asks", "aria-label": "Ask Claude" },
      el("p", null, icon("ask"), el("b", { text: "Ask Claude" })),
      el("div", { class: "chips" }, ASKS.map(([name, ask]) => askLink(date, a, ask, { class: "chip" }, name))));
  }

  /* ---------- the back row ---------- */

  // The jokes. Always in their own voice and their own box, so nobody mistakes one for a fact.
  // The first rides under the post; any others wait inside the thread.
  function quipsOf(a) { return good(a.quips).filter((q) => typeof q === "string" && q.trim()); }
  function quipNode(text, cls) {
    return el("div", { class: "quip " + (cls || "") }, el("img", { src: "pictures/av-back.webp", width: 28, height: 28, alt: "", loading: "lazy", decoding: "async" }),
      el("p", null, el("b", { text: "Back row " }), rich(text)));
  }

  /* ---------- flair ---------- */

  function flairOf(a) { return a.flair && FLAIRS[a.flair.kind] ? a.flair.kind : ""; }
  // The tag, which opens the list of every tagged story, and the reason it was given.
  function flairLine(a, bare) {
    const kind = flairOf(a);
    if (!kind) return null;
    const [name, sign] = FLAIRS[kind];
    const tag = el("button", { type: "button", class: "flair", "data-flair": kind }, icon(sign), name);
    tag.addEventListener("click", () => { if (route.view === "feed") pick("flair"); else { tab = "flair"; feedKept = null; scrolls["/"] = 0; go("/"); } });
    return el("div", { class: "flairline", "data-flair": kind }, tag, a.flair.why && !bare ? el("p", { text: a.flair.why }) : null);
  }

  /* ---------- a post ---------- */

  function actions(date, a, big) {
    const key = date + "/" + a.id;
    const button = (cls, name, fn, label) => {
      const b = tick(el("button", { type: "button", class: "act " + cls, "aria-label": label || null }, icon(name)));
      b.addEventListener("click", fn);
      return b;
    };
    const vote = (v) => (e) => {
      const now = votes.of(key) === v ? 0 : v;
      votes.set(key, a, now);
      sync();
      const node = e.currentTarget.closest(".post");
      zing(e.currentTarget, now ? (v > 0 ? "up" : "down") : "");
      if (now === 1) { burst(e.currentTarget.querySelector(".i")); flash("More like this"); }
      if (now === -1 && node && route.view === "feed") {
        const undo = el("button", { type: "button", class: "more", text: "Undo" });
        const gone = el("p", { class: "daybreak" }, el("i", { text: "You'll see less like this" }), undo);
        undo.addEventListener("click", () => {
          votes.set(key, a, 0);
          node.hidden = false;
          gone.replaceWith(node);
          sync();
          unfold(node, true);
        });
        unfold(node, false, () => { if (node.isConnected && votes.of(key) === -1) { node.replaceWith(gone); move(gone, [{ opacity: 0 }, { opacity: 1 }], 200); } });
      }
    };
    const read = button("act-read", "check", () => {
      const on = !store.has(date, a.id);
      store.set(date, a.id, on);
      sync();
      zing(read, on ? "draw" : "");
      if (on) burst(read.querySelector(".i"));
    });
    if (big) read.querySelector(".i").after(el("span"));
    const keep = button("act-save", "saved", () => {
      const on = saved.toggle(key);
      flash(on ? "Saved for later" : "Removed from saved");
      sync();
      zing(keep, on ? "down" : "");
      if (on) {
        burst(keep.querySelector(".i"));
        dock.classList.remove("away");
        setTimeout(() => zing(dock.querySelector('[data-view="saved"]'), "up"), 160);
      }
    });
    const send = big ? button("act-share", "share", async () => {
      const url = location.origin + location.pathname + "#/" + key;
      try {
        if (navigator.share) await navigator.share({ title: a.headline, url });
        else { await navigator.clipboard.writeText(url); flash("Link copied"); }
      } catch (e) { /* closed without sharing */ }
    }, "Share") : null;
    return el("div", { class: "acts" },
      el("span", { class: "votes" }, button("act-up", "up", vote(1), "Upvote: more like this"), button("act-down", "down", vote(-1), "Downvote: less like this")),
      big ? null : el("a", { class: "act act-thread", href: "#/" + key, "aria-label": "Open the thread, " + minutes(a) + " minute read" }, icon("thread"), el("span", { text: minutes(a) + " min" })),
      big ? null : askLink(date, a, ASKS[0][1], { class: "act act-ask", "aria-label": "Ask Claude for more detail" }, icon("ask")),
      keep, read, send);
  }

  function byline(kind, name, detail, when) {
    return el("p", { class: "by" }, el("b", { text: name }), detail ? el("span", { class: "from", text: detail }) : null, when ? el("span", { class: "when", text: when }) : null);
  }

  function posterCard(a) {
    const n = Math.max(...a.poster.map((l) => l.length));
    const box = el("div", { class: "media poster", "aria-hidden": "true" }, a.poster.map((l) => el("span", { text: l })));
    box.style.setProperty("--n", n);
    return box;
  }
  function numberCard(num) {
    return el("div", { class: "media num" }, el("p", { class: "big", text: num.value }), el("p", null, rich(num.caption)));
  }

  // What sits under the words: the figure, the outline of a lesson, or the lead's poster.
  function mediaOf(a) {
    if (a.kind === "deepdive") return el("ol", { class: "media outline" }, (a.steps || []).map((s) => el("li", { text: s.title })));
    if (a.kind === "plain") return a.simple ? el("div", { class: "media quote" }, el("p", null, rich(a.simple))) : null;
    if (a.number && a.number.value) return numberCard(a.number);
    if (a.lead && a.poster && a.poster.length === 2) return posterCard(a);
    return null;
  }

  function post(date, a, opts) {
    const o = opts || {};
    const key = date + "/" + a.id;
    const points = a.kind === "story" ? lines(a.keyPoints) : [];
    let more = null;
    let list = null;
    if (points.length && !o.short) {
      list = el("ul", { class: "points", hidden: true }, points.map((p) => el("li", null, rich(p))));
      more = tick(el("button", { type: "button", class: "more", "aria-expanded": "false" }, el("span", { text: "Show more" })));
      more.addEventListener("click", () => {
        const open = more.getAttribute("aria-expanded") !== "true";
        if (open) award("facts", key, PAY.facts, more);   // before the button moves
        more.setAttribute("aria-expanded", String(open));
        more.firstElementChild.textContent = open ? "Show less" : "Show more";
        unfold(list, open);
      });
    }
    return el("article", { class: "post", "data-key": key, "data-flair": o.bare ? null : flairOf(a) || null },
      o.why ? el("p", { class: "why" }, icon("pin"), o.why) : null,
      avatar(kindOf(a)),
      el("div", { class: "col" },
        byline(kindOf(a), whereOf(a), publisher(a), o.when || ago(date, a.time)),
        flairLine(a, o.bare),
        el("h2", null, el("a", { class: "open", href: "#/" + key, text: a.headline })),
        o.bare ? null : el("p", { class: "say" }, rich(a.kind === "plain" ? a.stair || a.simple : teaser(a))),
        list, more,
        o.short ? null : mediaOf(a),
        !o.short && quipsOf(a).length ? quipNode(quipsOf(a)[0]) : null,
        o.reply ? el("p", { class: "topreply" }, el("b", { text: "The other side " }), rich(a.counter)) : null,
        actions(date, a)));
  }

  // The lesson's question, answered in the timeline like a poll.
  function pollBody(date, a) {
    const quiz = a.quiz;
    const explain = el("p", { class: "explain", role: "status" });
    const buttons = quiz.options.map((opt, i) => {
      const b = tick(el("button", { type: "button" }, el("span", { text: opt })));
      b.addEventListener("click", () => {
        buttons.forEach((other, j) => {
          other.disabled = true;
          if (j === quiz.answer) { other.dataset.state = "right"; other.append(icon("check")); zing(other, "draw"); }
        });
        if (i !== quiz.answer) { b.dataset.state = "wrong"; shake(b); }
        else { move(b, [{ transform: "scale(0.96)" }, { transform: "none" }], 420, SPRING); burst(b.querySelector(".i")); }
        explain.replaceChildren(el("b", { text: i === quiz.answer ? "Correct. " : "Not this one. " }), rich(quiz.explanation));
        unfold(explain, true);
        answered.add(date, a.id);
        const right = i === quiz.answer;
        award("quiz", date + "/" + a.id, right ? PAY.right : PAY.tried, b);
      });
      return b;
    });
    return [el("p", { class: "say ask", text: quiz.question }), el("div", { class: "poll" }, buttons), explain];
  }
  function quizPost(date, a) {
    return el("article", { class: "post plainpost", "data-key": date + "/" + a.id + "/quiz" },
      avatar("quiz"),
      el("div", { class: "col" },
        byline("quiz", "Check yourself", "One question", ago(date, a.time)),
        pollBody(date, a),
        el("p", { class: "foot" }, el("a", { href: "#/" + date + "/" + a.id, text: "From the lesson: " + a.headline }))));
  }
  function linePost(day) {
    return el("article", { class: "post plainpost", "data-key": day.date + "/line/line" },
      avatar("line"),
      el("div", { class: "col" },
        byline("line", "A line for the room", "Say this today", ""),
        el("p", { class: "say loud", text: "“" + day.line.line + "”" }),
        day.line.backup ? el("details", { class: "media quote backup" }, el("summary", null, el("span", { text: "If challenged" }), icon("chevron")), el("p", null, rich(day.line.backup))) : null));
  }

  // Bring every post on screen into line with the reading record.
  function sync(root) {
    const read = store.all();
    (root || app).querySelectorAll("[data-key]").forEach((node) => {
      const key = node.dataset.key;
      const isRead = read.has(key);
      const isSaved = saved.has(key);
      node.classList.toggle("is-read", isRead);
      const r = node.querySelector(".act-read");
      if (r) {
        r.setAttribute("aria-pressed", String(isRead));
        r.setAttribute("aria-label", isRead ? "Read. Mark as unread" : "Mark as read");
        const label = r.querySelector("span");
        if (label) label.textContent = isRead ? "Read" : "Mark read";
      }
      const mine = votes.of(key);
      [[".act-up", 1], [".act-down", -1]].forEach(([sel, v]) => {
        const b = node.querySelector(sel);
        if (b) b.setAttribute("aria-pressed", String(mine === v));
      });
      const s = node.querySelector(".act-save");
      if (s) {
        s.setAttribute("aria-pressed", String(isSaved));
        s.setAttribute("aria-label", isSaved ? "Saved. Remove" : "Save for later");
      }
    });
    meter();
  }

  /* ---------- routing ---------- */

  function parseRoute() {
    const h = location.hash.replace(/^#\/?/, "");
    if (h === "editions" || h === "search" || h === "saved" || h === "history" || h === "you") return { view: h, key: "/" + h };
    const m = h.match(/^(\d{4}-\d{2}-\d{2})(?:\/([a-z0-9-]+))?$/);
    if (!m) return { view: "feed", key: "/" };
    return m[2] ? { view: "article", date: m[1], id: m[2], key: "/" + m[1] + "/" + m[2] } : { view: "day", date: m[1], key: "/" + m[1] };
  }
  let swReg = null;
  let reloadDue = false;
  let route = null;
  let rendering = 0;
  const scrolls = {};
  const trail = [];      // the views walked through, so Back steps back through them
  let tab = "all";
  let feedDays = 0;      // how many editions the timeline has unrolled so far
  let feedKept = null;   // the timeline as it was left, so coming back lands on the same post
  let scrolled = false;  // whether the reader has moved this view

  function go(path) {
    if (location.hash === "#" + path || (path === "/" && !location.hash)) show();
    else location.hash = path;
  }
  function goBack() {
    if (trail.length > 1) history.back();
    else go("/");
  }

  async function show() {
    if (reloadDue) { reloadDue = false; location.reload(); return; }
    const next = parseRoute();
    if (route) scrolls[route.key] = window.scrollY;
    if (route && route.view === "feed" && next.view !== "feed") {
      feedKept = [...app.childNodes];
      peek = glimpse();
    }
    const mine = ++rendering;
    const back = trail.length > 1 && trail[trail.length - 2] === next.key;
    const same = route && route.key === next.key;
    try {
      await loadIndex();
      let nodes;
      let restore = back || same;
      let spot = null;
      if (next.view === "feed") {
        if (feedKept) { nodes = tidy(feedKept); spot = landing(nodes); restore = true; }
        else nodes = await feed();
        feedKept = null;
      } else if (next.view === "editions") nodes = editions();
      else if (next.view === "search") nodes = await searchView();
      else if (next.view === "saved") nodes = await savedView();
      else if (next.view === "you") nodes = youView();
      else if (next.view === "history") nodes = await historyView();
      else {
        const day = await loadDay(next.date);
        if (next.view === "day") nodes = dayView(day);
        else {
          let art = (day.articles || []).find((a) => a.id === next.id);
          if (!art) {
            // It may have been published since this day was last loaded.
            const again = await loadDay(next.date, true).catch(() => day);
            art = (again.articles || []).find((a) => a.id === next.id);
            if (!art) { if (mine === rendering) location.replace("#/" + next.date); return; }
            await loadIndex(true).catch(() => {});
          }
          nodes = article(days[next.date] || day, art);
        }
      }
      if (mine !== rendering) { if (next.view === "feed") feedKept = nodes; return; }
      const left = route;
      const carried = under ? "seamless" : leaving ? "swiped" : "";
      const deep = next.view === "article" || next.view === "day";
      const kind = !left || same || carried ? "none" : back ? "back" : deep ? "fwd" : "side";
      const about = back ? left && left.key.slice(1) : next.key.slice(1);
      await turn(kind, about, () => {
      if (mine !== rendering) { if (next.view === "feed") feedKept = nodes; return; }
      if (back) trail.pop();
      else if (!same) trail.push(next.key);
      route = next;
      settle();
      app.className = "v-" + next.view + (carried === "swiped" ? " arrive" : "");
      app.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
      chrome();
      sync();
      watch();
      scrolled = false;
      window.scrollTo(0, restore ? scrolls[next.key] || 0 : 0);
      if (spot) window.scrollBy(0, spot.node.getBoundingClientRect().top - spot.top);
      lastY = window.scrollY;
      dock.classList.remove("away");
      if (!same && next.view === "you") lively();
      onScroll();
      });
      if (mine !== rendering) return;
      if (next.view === "feed" && (!left || (same && !window.scrollY && !quiet))) cascade();
      quiet = false;
      say(offline ? "You're offline. This is what was saved on this phone." : "");
      keepRecent();
    } catch (err) {
      if (mine !== rendering) return;
      if (next.view !== "feed" && index) { location.replace("#/"); return; }
      app.replaceChildren(empty("The briefing couldn't load", "Connect to the internet and open it again."));
    }
  }

  // The timeline comes back as it was left, less whatever has been read or answered since. Those posts are
  // hidden, not dropped, so one marked unread again returns to its place. A day with nothing left
  // loses its heading too, and when that day is the newest the "up to date" note takes its place.
  function tidy(kept) {
    const read = store.all();
    const quizzes = new Set(keptList("briefing.quiz.v1").map((k) => k + "/quiz"));
    const nodes = kept.filter((n) => n.nodeType === 1);
    const groups = [[]];
    nodes.forEach((n) => {
      if (n.matches(".done, .feed-end")) return;
      if (n.matches("a.daybreak")) groups.push([]);
      groups[groups.length - 1].push(n);
    });
    const counts = (n) => n.matches(".post") && /^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+(\/quiz)?$/.test(n.dataset.key || "");
    const alive = groups.map((group) => {
      group.forEach((n) => { n.hidden = n.matches(".post") && (read.has(n.dataset.key) || quizzes.has(n.dataset.key)); });
      const some = group.some((n) => counts(n) && !n.hidden);
      if (!some) group.forEach((n) => { n.hidden = true; });
      // "Seen earlier, still unread" goes when nothing is left under it.
      group.forEach((n, i) => { if (n.matches("p.seen-earlier")) n.hidden = !group.slice(i + 1).some((m) => !m.hidden); });
      return some;
    });
    let done = nodes.find((n) => n.matches(".done"));
    if (!done && tab === "all" && !alive[0] && groups[0].some(counts)) { done = upToDate(); nodes.unshift(done); }
    if (done) done.hidden = alive[0];
    return nodes;
  }
  // Which post to line up on return, and where. It is the one that was at the top of the screen or,
  // if that has gone, the next one still there, clear of the bar.
  function landing(nodes) {
    if (!peek) return null;
    const first = peek.nodes[0];
    const at = nodes.indexOf(first);
    if (at < 0) return null;
    const done = nodes[0].matches(".done") && !nodes[0].hidden ? nodes[0] : null;
    if (done && first !== done && !nodes.slice(0, at + 1).some((n) => n.matches("a.daybreak"))) return { node: done, top: peek.start };
    const node = nodes.slice(at).find((n) => !n.hidden);
    return node ? { node, top: node === first ? peek.top : Math.max(peek.top, peek.line) } : null;
  }
  function watch() {
    if (!watcher) return;
    watcher.disconnect();
    if (riser) { riser.disconnect(); lastTop = Infinity; rise([...app.querySelectorAll(".post")]); }
    if (route.view === "feed") app.querySelectorAll(".post").forEach((n) => watcher.observe(n));
  }

  // Keep the last week available offline.
  let kept = false;
  function keepRecent() {
    if (kept || !index) return;
    kept = true;
    (index.days || []).slice(0, 7).forEach((d) => { if (!days[d.date]) loadDay(d.date).catch(() => {}); });
  }

  /* ---------- the bar above and the bar below ---------- */

  // The line under the chosen tab slides from the last one.
  let inked = null;
  function ink(set) {
    const strip = bar.querySelector(".tabs");
    const on = strip.querySelector('[aria-selected="true"] span');
    const line = el("i", { class: "ink", "aria-hidden": "true" });
    strip.append(line);
    const at = { set, x: on.parentElement.offsetLeft + on.offsetLeft - (on.offsetParent === strip ? on.parentElement.offsetLeft : 0), w: on.offsetWidth };
    line.style.width = at.w + "px";
    line.style.transform = "translateX(" + at.x + "px)";
    if (inked && inked.set === set && inked.x !== at.x) {
      move(line, [{ transform: "translateX(" + inked.x + "px)", width: inked.w + "px" }, { transform: "translateX(" + at.x + "px)", width: at.w + "px" }], 340);
    }
    inked = at;
  }

  function chrome() {
    const v = route.view;
    bar.className = v === "feed" || v === "you" || v === "history" ? "has-tabs" : "";
    if (v === "feed") {
      bar.replaceChildren(
        el("div", { class: "top" }, el("h1", { text: "Briefing" }), el("a", { class: "meter", href: "#/you" })),
        el("div", { class: "tabs", role: "tablist", "aria-label": "Topics" }, TABS.map(([id, name]) => {
          const b = tick(el("button", { type: "button", role: "tab", "aria-selected": String(id === tab) }, el("span", { text: name })));
          b.addEventListener("click", () => pick(id));
          return b;
        })));
      const on = bar.querySelector('[aria-selected="true"]');
      const strip = bar.querySelector(".tabs");
      if (on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
      ink("feed");
    } else if (v === "you" || v === "history") {
      bar.replaceChildren(
        el("div", { class: "top" }, el("h1", { class: "ttl", text: "You" })),
        el("nav", { class: "tabs", "aria-label": "You" }, [["you", "Progress"], ["history", "Read history"]].map(([id, name]) =>
          el("a", { href: "#/" + id, "aria-selected": String(id === v) }, el("span", { text: name })))));
      ink("you");
    } else {
      const title = { editions: "Editions", search: "Search", saved: "Saved", day: route.date ? longDate(route.date) : "", article: "Thread" }[v];
      const b = tick(el("button", { type: "button", class: "back", "aria-label": "Back" }, icon("back")));
      b.addEventListener("click", goBack);
      const root = v === "editions" || v === "search" || v === "saved";
      bar.replaceChildren(el("div", { class: "top" }, root ? null : b, el(v === "article" ? "p" : "h1", { class: "ttl", text: title })));
      if (v === "article") bar.append(el("i", { class: "prog" }));
    }
    const a = v === "article" && (days[route.date].articles || []).find((x) => x.id === route.id);
    document.title = a ? a.headline : v === "feed" ? "Daily Briefing" : "Briefing, " + bar.querySelector(".ttl").textContent;
    const spot = v === "day" ? "editions" : v === "article" ? "" : v === "history" ? "you" : v;
    dock.querySelectorAll("a").forEach((l) => {
      if (l.dataset.view === spot) l.setAttribute("aria-current", "page"); else l.removeAttribute("aria-current");
    });
  }
  dock.querySelectorAll("a").forEach((l) => {
    l.prepend(icon(l.dataset.view === "feed" ? "home" : l.dataset.view));
    l.addEventListener("click", (e) => {
      zing(l, "pop");
      // A second tap goes to the top, and from there picks up anything new.
      if (!route || route.view !== l.dataset.view) return;
      e.preventDefault();
      if (window.scrollY > 10) window.scrollTo({ top: 0, behavior: "smooth" });
      else if (route.view === "feed") refresh();
    });
  });

  let mix = 0;   // how far posts may be shuffled the next time the timeline is built
  function idsNow() { return new Set(((index && index.days) || []).slice(0, 3).flatMap((d) => d.ids.map((id) => d.date + "/" + id))); }
  // Pulling down: anything new, and otherwise the same posts in a fresh order.
  async function refresh() {
    const had = idsNow();
    mix = 5;
    await rebuild();
    const n = [...idsNow()].filter((k) => !had.has(k)).length;
    flash(n ? n + (n === 1 ? " new post" : " new posts") : offline ? "You're offline" : "Nothing new yet, so here's a fresh mix");
  }
  async function rebuild() {
    fresh.hidden = true;
    feedKept = null;
    scrolls["/"] = 0;
    window.scrollTo(0, 0);
    await loadIndex(true).catch(() => {});
    (index && index.days || []).slice(0, 2).forEach((d) => { delete days[d.date]; });
    await show();
    window.scrollTo(0, 0);
  }
  let quiet = false;   // set when a tab change brings its own movement
  async function pick(id, far) {
    if (id === tab && !far) { window.scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" }); return; }
    const place = (x) => TABS.findIndex(([t]) => t === x);
    const way = Math.sign(place(id) - place(tab)) || 1;
    quiet = true;
    tab = id;
    feedKept = null;
    scrolls["/"] = 0;
    window.scrollTo(0, 0);
    // The tab answers the tap at once, whatever the posts are doing.
    const buttons = bar.querySelectorAll(".tabs button");
    if (route && route.view === "feed" && buttons.length) {
      buttons.forEach((b, i) => b.setAttribute("aria-selected", String(TABS[i][0] === id)));
      bar.querySelectorAll(".ink").forEach((n) => n.remove());
      ink("feed");
      app.classList.add("waiting");
    }
    try { await show(); } finally { app.classList.remove("waiting"); }
    if (tab !== id) return;
    move(app, [{ transform: "translateX(" + way * (far ? window.innerWidth * 0.5 : 56) + "px)", opacity: 0 }, { transform: "none", opacity: 1 }], 280);
  }

  /* ---------- the timeline ---------- */

  // The order a day is read in. Anything published after the morning set comes first, then the
  // lead, then the sections taken in turn so no two neighbours look alike. The lesson, its
  // question, the line for the room and the plain term are dealt in between.
  // `tuned` applies the votes, and a shuffle when one was asked for.
  function sequence(day, tuned) {
    const arts = day.articles || [];
    const stories = arts.filter((a) => a.kind === "story");
    const first = stories.reduce((t, a) => (a.time < t ? a.time : t), "99:99");
    const late = stories.filter((a) => !a.lead && a.time > first).sort((x, y) => (x.time < y.time ? 1 : x.time > y.time ? -1 : 0));
    // The turn starts after the lead's own section, so the second post never looks like the first.
    const lead = stories.find((a) => a.lead);
    const at = lead ? SECTIONS.findIndex(([id]) => id === lead.section) + 1 : 0;
    const rest = [...SECTIONS.slice(at), ...SECTIONS.slice(0, at)].map(([id]) => stories.filter((a) => a.section === id && !a.lead && !late.includes(a)));
    const turn = [];
    for (let i = 0; rest.some((r) => r[i]); i += 1) rest.forEach((r) => { if (r[i]) turn.push(r[i]); });
    if (tuned) {
      const tastes = votes.tastes();
      const place = new Map(turn.map((a, i) => [a, i - pull(a, tastes) - (flairOf(a) ? 3 : 0) + Math.random() * mix]));
      turn.sort((x, y) => place.get(x) - place.get(y));
      turn.forEach((a) => { reasons.set(a, reasonFor(a, tastes)); });
    }
    const items = [
      ...late.map((a) => ({ type: "article", a, why: "New since the morning" })),
      ...stories.filter((a) => a.lead).map((a) => ({ type: "article", a, why: "Top story" })),
      ...turn.map((a) => ({ type: "article", a, why: tuned ? reasons.get(a) : null }))];
    const dive = arts.find((a) => a.kind === "deepdive");
    const plain = arts.find((a) => a.kind === "plain");
    const put = (at, item) => items.splice(Math.min(at, items.length), 0, item);
    if (plain) put(9, { type: "article", a: plain });
    if (day.line && day.line.line) put(7, { type: "line" });
    if (dive) put(5, { type: "article", a: dive });
    if (dive && dive.quiz && Array.isArray(dive.quiz.options)) put(3, { type: "quiz", a: dive });
    return items;
  }
  const reasons = new Map();
  function inTab(it) {
    if (tab === "all") return true;
    if (tab === "flair") return it.type === "article" && !!flairOf(it.a);
    if (tab === "lessons") return it.type === "quiz" || (it.type === "article" && it.a.kind !== "story");
    return it.type === "article" && it.a.kind === "story" && it.a.section === tab;
  }
  function draw(day, it) {
    if (it.type === "quiz") return quizPost(day.date, it.a);
    if (it.type === "line") return linePost(day);
    if (it.type === "word") return wordPost(it.t, it.back);
    return post(day.date, it.a, { why: it.why, reply: it.reply });
  }

  // One day's posts: only what is still unread, with anything already seen moved to the end.
  function dayPosts(day, heading) {
    const date = day.date;
    const read = store.all();
    const seen = new Set(keptList("briefing.seen.v1"));
    const voted = votes.all();
    const down = (id) => voted[date + "/" + id] && voted[date + "/" + id].v < 0;
    const open = sequence(day, true).filter((it) => inTab(it) && (
      it.type === "article" ? !read.has(date + "/" + it.a.id) && !down(it.a.id)
        : it.type === "quiz" ? !answered.has(date, it.a.id) : true));
    if (!open.some((it) => it.type !== "line")) return [];
    const keyOf = (it) => date + "/" + (it.type === "line" ? "line/line" : it.a.id + (it.type === "quiz" ? "/quiz" : ""));
    // Every third post that has an objection carries it, the way a good reply rides along.
    open.filter((it) => it.type === "article" && it.a.kind === "story" && it.a.counter && !quipsOf(it.a).length && !it.a.lead && !(it.a.number && it.a.number.value))
      .forEach((it, i) => { it.reply = i % 3 === 1; });
    const unseen = open.filter((it) => !seen.has(keyOf(it)));
    if (tab === "all") {
      // Up to two word checks, dealt in at a different place each time. Words that are due come first.
      const known = words.all();
      const due = heading ? [] : words.due().map((t) => ({ type: "word", t, back: true }));
      const news = (day.terms || []).filter((t) => t && t.term && !known[t.term.toLowerCase()]).map((t) => ({ type: "word", t }));
      news.sort(() => Math.random() - 0.5);
      const deck = [...due, ...news].slice(0, unseen.length > 5 ? 2 : unseen.length ? 1 : 0);
      deck.forEach((w, i) => { unseen.splice(Math.min(unseen.length, 2 + i * 6 + Math.floor(Math.random() * 3)), 0, w); });
    }
    const rest = open.filter((it) => seen.has(keyOf(it)));
    return [
      heading ? el("a", { class: "daybreak", href: "#/" + date }, el("b", { text: longDate(date) }), el("span", { text: "See the whole day" })) : null,
      unseen.map((it) => draw(day, it)),
      unseen.length && rest.length ? el("p", { class: "daybreak seen-earlier" }, el("b", { text: "Seen earlier, still unread" })) : null,
      rest.map((it) => draw(day, it))
    ].flat().filter(Boolean);
  }

  function empty(title, text) {
    return el("div", { class: "empty" }, el("h2", { text: title }), el("p", { text }));
  }
  function upToDate() {
    return el("div", { class: "done" }, empty("You're up to date", "Everything from today is read. Earlier posts follow."));
  }
  // The index says what each day holds, so a day with nothing left for this tab is passed over
  // without being loaded. An index from before that was recorded passes over nothing.
  function spent(d) {
    if (!Array.isArray(d.kinds) || !Array.isArray(d.flair)) return false;
    const read = store.all();
    const voted = votes.all();
    return !d.ids.some((id, i) => {
      const kind = d.kinds[i];
      const story = !!SECTION_NAME[kind];
      if (tab === "flair" ? !d.flair.includes(id) : tab === "lessons" ? story : tab !== "all" && kind !== tab) return false;
      const key = d.date + "/" + id;
      return (!read.has(key) && !(voted[key] && voted[key].v < 0)) || (kind === "deepdive" && !answered.has(d.date, id));
    });
  }
  function feedEnd() {
    if (feedDays < (index.days || []).length) return el("p", { class: "feed-end", text: "Loading older posts" });
    return el("div", { class: "feed-end" }, tab === "flair"
      ? empty("That's every must-read", "Stories you've read leave this list. New ones show up here.")
      : empty("All caught up", "New posts arrive through the day, Singapore time."));
  }

  // The first screen never waits for more than one day to arrive. growFeed adds the rest underneath.
  async function feed() {
    const list = index.days || [];
    const out = [];
    let count = 0;
    let waited = false;
    feedDays = 0;
    while (feedDays < list.length && count < 8) {
      const d = list[feedDays];
      if ((feedDays > 0 || tab !== "all") && spent(d)) { feedDays += 1; continue; }
      if (!days[d.date]) {
        if (waited || count) break;
        waited = true;
      }
      const day = await loadDay(d.date).catch(() => null);
      const nodes = day ? dayPosts(day, feedDays > 0) : [];
      if (feedDays === 0 && day && tab === "all" && !nodes.length) {
        out.push(upToDate());
      }
      out.push(...nodes);
      count += nodes.length;
      feedDays += 1;
    }
    out.push(feedEnd());
    mix = 0;
    return out;
  }

  // Near the end of the timeline, the edition before the last one shown is added underneath.
  let growing = false;
  async function growFeed() {
    const list = (index && index.days) || [];
    if (growing || !route || route.view !== "feed" || feedDays >= list.length) return;
    const end = app.querySelector(".feed-end");
    if (!end || end.getBoundingClientRect().top > window.innerHeight * 2.5) return;
    while (feedDays < list.length && spent(list[feedDays])) feedDays += 1;
    if (feedDays >= list.length) { end.replaceWith(feedEnd()); return; }
    growing = true;
    const mine = rendering;
    let ok = false;
    // The next few days are fetched together, not one after another.
    list.slice(feedDays, feedDays + 6).filter((d) => !days[d.date] && !spent(d)).slice(0, 3).forEach((d) => { loadDay(d.date).catch(() => {}); });
    try {
      const day = await loadDay(list[feedDays].date);
      if (mine === rendering) {
        feedDays += 1;
        const nodes = dayPosts(day, true);
        end.before(...nodes);
        end.replaceWith(feedEnd());
        sync();
        rise(nodes);
        if (watcher) nodes.filter((n) => n.matches(".post")).forEach((n) => watcher.observe(n));
        ok = true;
      }
    } catch (e) { end.textContent = "Older posts need a connection."; }
    growing = false;
    // Also when another tab was opened meanwhile: that one has been waiting its turn.
    if (ok || mine !== rendering) growFeed();
  }

  // The unread articles that follow this one: later in its own day, then earlier in it, then older days.
  function nextUnread(date, id, want) {
    const read = store.all();
    const voted = votes.all();
    const from = (day) => sequence(day).filter((it) => it.type === "article" && !((voted[day.date + "/" + it.a.id] || {}).v < 0) && !(day.date === date && it.a.id === id) && !read.has(day.date + "/" + it.a.id)).map((it) => ({ date: day.date, a: it.a }));
    const out = [];
    if (days[date]) {
      const order = sequence(days[date]).filter((it) => it.type === "article").map((it) => it.a.id);
      const at = order.indexOf(id);
      const mine = from(days[date]);
      out.push(...mine.filter((x) => order.indexOf(x.a.id) > at), ...mine.filter((x) => order.indexOf(x.a.id) < at));
    }
    for (const d of (index.days || [])) {
      if (out.length >= want) break;
      if (d.date !== date && days[d.date]) out.push(...from(days[d.date]));
    }
    return out.slice(0, want);
  }

  /* ---------- one article, as a thread ---------- */

  function good(list, ...need) { return (Array.isArray(list) ? list : []).filter((x) => x && need.every((k) => x[k])); }

  // The replies under an article. Each one is short; what is long opens in place.
  function threadParts(a) {
    const paras = (v) => lines(v).map((p) => el("p", null, rich(p)));
    const bullets = (v) => el("ul", { class: "points" }, lines(v).map((p) => el("li", null, rich(p))));
    const out = [];
    const add = (title, body, opts) => { if (body && (!Array.isArray(body) || body.length)) out.push({ title, body: [body].flat(), ...(opts || {}) }); };
    if (a.kind === "story") {
      if (a.soWhat) add("So what for you", el("p", null, rich(a.soWhat)), { tone: "key" });
      add("What happened", paras(a.body), { show: 2 });
      good(a.deeper, "title", "body").forEach((d) => add(d.title, paras(d.body), { show: 1 }));
      if (a.counter) add("The other side", el("p", null, rich(a.counter)));
      const t = good(a.timeline, "date", "event");
      if (t.length) add("How we got here", el("ol", { class: "when-list" }, t.map((x) => el("li", null, el("b", { text: x.date }), el("span", null, rich(x.event))))), { closed: true });
      if (lines(a.ask).length) add("Questions to ask", bullets(a.ask));
      if (lines(a.watch).length) add("What to watch", bullets(a.watch), { closed: true });
      if (a.number && a.number.rows && a.number.rows.length) add("Inside the number", slip(a.number));
    } else if (a.kind === "deepdive") {
      good(a.steps, "title", "body").forEach((s) => add(s.title, paras(s.body)));
      if (a.example && good(a.example.rows, "actor", "text").length) add(a.example.title || "One run, step by step",
        el("ol", { class: "trace" }, a.example.rows.map((r) => el("li", { "data-state": r.state || null }, el("b", { text: r.actor }), el("span", { text: r.text })))));
      if (lines(a.forRequirements).length) add("What to put in the requirement", bullets(a.forRequirements), { tone: "key" });
      const p = good(a.pitfalls, "title", "body");
      if (p.length) add("Where it goes wrong", el("ul", { class: "points" }, p.map((x) => el("li", null, el("b", { text: x.title + ". " }), rich(x.body)))));
      if (a.quiz && Array.isArray(a.quiz.options)) add("Check yourself", pollBody(drawing, a));
      const f = good(a.further, "url").filter((x) => safeUrl(x.url));
      if (f.length) add("Read further", el("ul", { class: "points" }, f.map((x) => el("li", null,
        el("a", { href: safeUrl(x.url), target: "_blank", rel: "noopener" }, x.title || x.publisher), x.title && x.publisher ? ", " + x.publisher + ". " : ". ", x.why ? rich(x.why) : null))), { closed: true });
    } else {
      if (a.simple) add("In plain words", el("p", null, rich(a.simple)));
      if (a.analogy) add("Think of it like this", el("p", null, rich(a.analogy)));
      if (a.jargon) add("How an insider says it", el("p", null, rich(a.jargon)));
    }
    const who = good(a.background, "name", "about");
    if (who.length) add("Who and what", el("dl", { class: "who" }, who.map((b) => el("div", null, el("dt", { text: b.name }),
      el("dd", null, rich(b.about), b.source && sourceLinks([b.source]).length ? [" ", el("span", { class: "src" }, "From ", sourceLinks([b.source]), ".")] : null)))), { closed: true });
    return out;
  }
  let drawing = "";   // the day of the article being drawn
  function slip(num) {
    return el("div", null,
      num.unit ? el("p", { class: "src", text: num.unit }) : null,
      el("dl", { class: "slip" }, num.rows.map((r) => el("div", null, el("dt", { text: r.label }), el("dd", { text: r.value }))),
        num.total ? el("div", { class: "sum" }, el("dt", { text: "Total" }), el("dd", { text: num.total })) : null),
      num.source ? el("p", { class: "src" }, "From ", sourceLinks([num.source]), ".") : null);
  }

  function reply(part) {
    const hiddenFrom = part.show || part.body.length;
    const body = el("div", { class: "reply-body", hidden: !!part.closed }, part.body);
    const extra = part.body.slice(hiddenFrom);
    if (extra.length) {
      extra.forEach((n) => { n.hidden = true; });
      const more = tick(el("button", { type: "button", class: "more", text: "Show more" }));
      more.addEventListener("click", () => { more.remove(); extra.forEach((n) => unfold(n, true)); });
      body.append(more);
    }
    const head = tick(el("button", { type: "button", class: "reply-head", "aria-expanded": String(!part.closed) }, el("span", { text: part.title }), icon("chevron")));
    head.addEventListener("click", () => {
      const open = head.getAttribute("aria-expanded") !== "true";
      head.setAttribute("aria-expanded", String(open));
      unfold(body, open);
    });
    return el("section", { class: "reply" + (part.tone ? " is-" + part.tone : "") }, el("h2", null, head), body);
  }

  // In a thread the first joke follows the opening parts, and the next comes near the end.
  function withQuips(parts, quips) {
    const out = [...parts];
    if (quips[1]) out.splice(Math.max(3, out.length - 1), 0, quipNode(quips[1], "in-thread"));
    if (quips[0]) out.splice(Math.min(2, out.length), 0, quipNode(quips[0], "in-thread"));
    return out;
  }

  function article(day, a) {
    const date = day.date;
    drawing = date;
    const src = good(a.sources, "url").filter((s) => safeUrl(s.url));
    const dek = a.kind === "plain" ? a.stair : a.dek;
    const next = nextUnread(date, a.id, 3);
    const points = a.kind === "story" ? lines(a.keyPoints) : [];
    return [
      el("article", { class: "focus", "data-key": date + "/" + a.id },
        el("header", { class: "who-row" }, avatar(kindOf(a)),
          el("p", { class: "by" }, el("b", { text: whereOf(a) }), publisher(a) ? el("span", { class: "from", text: publisher(a) }) : null)),
        flairLine(a),
        el("h1", { text: a.headline }),
        dek ? el("p", { class: "say" }, rich(dek)) : null,
        a.number && a.number.value ? numberCard(a.number) : null,
        points.length ? el("ul", { class: "points" }, points.map((p) => el("li", null, rich(p)))) : null,
        el("p", { class: "stamp", text: (a.time ? a.time + ", " : "") + longDate(date) + ", " + minutes(a) + " min read" }),
        actions(date, a, true),
        askRow(date, a)),
      el("div", { class: "replies" }, withQuips(threadParts(a).map(reply), quipsOf(a))),
      askRow(date, a),
      src.length ? el("section", { class: "sources" }, el("h2", { text: "Sources" }), src.map((s) =>
        el("a", { class: "linkcard", href: safeUrl(s.url), target: "_blank", rel: "noopener" }, el("span", { text: s.publisher || "" }), el("b", { text: s.title || s.url })))) : null,
      el("section", { class: "nextup", id: "end" },
        el("div", { class: "won", role: "status", hidden: true }),
        el("h2", { text: next.length ? "Next for you" : "All caught up" }),
        next.map((x) => post(x.date, x.a, { short: true })))
    ];
  }

  /* ---------- one day ---------- */

  function dayView(day) {
    const date = day.date;
    const ids = (day.articles || []).map((a) => a.id);
    const list = index.days || [];
    const at = list.findIndex((d) => d.date === date);
    const f = FALLS[((dayNumber(date) % 8) + 8) % 8];
    const step = (label, d) => d ? el("a", { class: "btn", href: "#/" + d.date, text: label }) : null;
    return [
      el("header", { class: "profile" },
        el("img", { class: "banner", src: "pictures/" + f[0] + ".webp", width: 1000, height: f[2], alt: f[1] + ", a colour woodblock print by Katsushika Hokusai" }),
        el("p", { text: countLine(ids.length, unreadCount(date, ids)) })),
      sequence(day).map((it) => draw(day, it)),
      day.terms && day.terms.length ? termList("Terms used this day", day.terms) : null,
      el("div", { class: "pair" }, step("Older day", list[at + 1]), step("Newer day", list[at - 1]))
    ];
  }
  function termList(title, terms) {
    return el("section", { class: "terms" }, el("h2", { text: title }), terms.map((t) =>
      el("details", null, el("summary", null, el("span", { text: t.term }), icon("chevron")), el("p", null, rich(t.meaning)))));
  }

  /* ---------- every edition ---------- */

  function editions() {
    const list = index.days || [];
    return [
      el("div", { class: "days" }, list.map((d) => {
        const u = unreadCount(d.date, d.ids);
        const f = FALLS[((dayNumber(d.date) % 8) + 8) % 8];
        return el("a", { class: "day-row" + (u ? "" : " is-read"), href: "#/" + d.date },
          el("img", { class: "av", src: "pictures/" + f[0] + ".webp", width: 44, height: 44, alt: "", loading: "lazy", decoding: "async" }),
          el("span", { class: "col" }, el("span", { class: "by" }, el("b", { text: midDate(d.date) }), el("span", { class: "from", text: countLine(d.ids.length, u) })), el("span", { class: "say", text: d.headline })));
      })),
      el("section", { class: "about" }, notifyBlock(),
        el("p", { class: "legal", text: "Written from public sources. Each article links to where it came from. Prints: Katsushika Hokusai, A Tour of Waterfalls in Various Provinces, about 1832, The Metropolitan Museum of Art, public domain." }),
        versionLine())
    ];
  }

  // Which version of the app this phone is running, read from the saved copy.
  function versionLine() {
    const p = el("p", { class: "legal version" });
    if (!("caches" in window)) return p;
    caches.keys().then((keys) => {
      const v = keys.map((k) => (k.match(/^briefing-shell-v(\d+)$/) || [])[1]).filter(Boolean).map(Number).sort((a, b) => b - a)[0];
      if (v) p.textContent = "Version " + v + ".";
    }).catch(() => {});
    return p;
  }

  /* ---------- saved ---------- */

  async function savedView() {
    const keys = keptList("briefing.saved.v1");
    const found = await Promise.all(keys.map(async (key) => {
      const [date, id] = key.split("/");
      const day = await loadDay(date).catch(() => null);
      const a = day && (day.articles || []).find((x) => x.id === id);
      return a ? post(date, a) : null;
    }));
    const posts = found.filter(Boolean);
    return posts.length ? posts : [empty("Nothing saved yet", "Tap the bookmark on any post to keep it here.")];
  }

  /* ---------- progress ---------- */

  // The first look at the page: bars fill, the calendar lights up, the total runs up.
  function lively() {
    app.querySelectorAll(".track i").forEach((n, i) => move(n, [{ transform: "scaleX(0)" }, { transform: "none" }], 700, GLIDE, { delay: 120 + i * 50, fill: "backwards" }));
    app.querySelectorAll(".cal i").forEach((n, i) => move(n, [{ transform: "scale(0)" }, { transform: "none" }], 320, SPRING, { delay: 80 + i * 14, fill: "backwards" }));
    move(app.querySelector(".grade"), [{ transform: "scale(0.6) rotate(-6deg)" }, { transform: "none" }], 520, SPRING);
    const r = app.querySelector(".today .ring");
    if (r && !calm.matches) {
      const share = r.style.getPropertyValue("--share");
      r.style.setProperty("--share", 0);
      requestAnimationFrame(() => requestAnimationFrame(() => r.style.setProperty("--share", share)));
    }
  }

  function youView() {
    const p = play.get();
    const got = play.today(p);
    const rate = play.rating(p.total);
    const run = streak.count();
    const count = (n, one, many) => n + " " + (n === 1 ? one : many);

    const goals = el("div", { class: "goals", role: "group", "aria-label": "Daily goal" }, [[20, "Light"], [50, "Steady"], [100, "Keen"]].map(([n, name]) => {
      const b = tick(el("button", { type: "button", class: "chip", "aria-pressed": String(p.goal === n) }, name + ", " + n));
      b.addEventListener("click", () => { const q = play.get(); q.goal = n; play.put(q); show(); });
      return b;
    }));

    // Five weeks, Monday first, deeper colour for more points.
    const cells = [];
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    const today = isoOf(d);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 28);
    const read = new Set(keptList("briefing.days.v1"));
    for (let i = 0; i < 35; i += 1) {
      const iso = isoOf(d);
      const pts = p.days[iso] || 0;
      const level = iso > today ? "future" : pts >= p.goal ? 3 : pts >= p.goal / 2 ? 2 : pts || read.has(iso) ? 1 : 0;
      cells.push(el("i", { "data-level": String(level), "data-today": iso === today ? "" : null, title: shortDate(iso) + (pts ? ", " + pts + " points" : "") }));
      d.setDate(d.getDate() + 1);
    }

    const tastes = Object.entries(votes.tastes()).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    const likes = tastes.filter(([, n]) => n > 0).slice(0, 5).map(([t]) => t);
    const fewer = tastes.filter(([, n]) => n < 0).slice(-5).reverse().map(([t]) => t);
    const reset = el("button", { type: "button", class: "btn", text: "Start again" });
    reset.addEventListener("click", () => { votes.clear(); feedKept = null; flash("Votes cleared"); show(); });

    return [
      el("section", { class: "today" }, ring(got / p.goal, "big" + (got >= p.goal ? " is-full" : "")),
        el("div", null, el("h2", { text: got >= p.goal ? "Goal done" : (p.goal - got) + " points to go" }), el("p", { text: got + " of " + p.goal + " points today" })), goals),
      el("section", { class: "rating" }, el("p", { class: "grade", text: rate.name }),
        el("div", null, el("h2", { text: "Your rating" }), el("p", { text: rate.next ? rate.left + " points to " + rate.next : "The top rating" }),
          el("div", { class: "track" }, (() => { const f = el("i"); f.style.width = Math.round(rate.share * 100) + "%"; return f; })()),
          el("p", { text: count(p.total, "point", "points") + " in all" }))),
      el("section", { class: "block" }, el("h2", { text: run > 1 ? run + " days running" : "Your last five weeks" }),
        el("div", { class: "cal", role: "img", "aria-label": "Days read in the last five weeks" }, cells),
        el("p", { class: "legal", text: "One day off a week doesn't break a run." })),
      el("section", { class: "block" }, el("h2", { text: "Milestones" }),
        el("ul", { class: "marks" }, BADGES.map(([id, name, need, n]) => {
          const at = p.badges[id] ? need : Math.min(need, n(p));
          const f = el("i");
          f.style.width = Math.round((at / need) * 100) + "%";
          return el("li", { "data-done": p.badges[id] ? "" : null }, el("p", null, el("b", { text: name }), el("span", { text: p.badges[id] ? shortDate(isoOf(new Date(p.badges[id]))) : at + " of " + need })), el("div", { class: "track" }, f));
        }))),
      el("section", { class: "block" }, el("h2", { text: "What your votes have taught it" }),
        likes.length || fewer.length ? [likes.length ? el("p", null, el("b", { text: "More: " }), likes.join(", ")) : null, fewer.length ? el("p", null, el("b", { text: "Less: " }), fewer.join(", ")) : null, reset]
          : el("p", { text: "Nothing yet. Vote posts up or down and the timeline reorders itself around them." })),
      el("section", { class: "block" }, el("h2", { text: "How points work" }),
        el("ul", { class: "points" }, ["Finish a thread: " + PAY.thread, "Open the key facts with Show more: " + PAY.facts, "Get a question right: " + PAY.right + ", or " + PAY.tried + " for trying", "Check a word: " + PAY.word].map((t) => el("li", { text: t }))))
    ];
  }

  /* ---------- what has been read ---------- */

  const HISTORY_PAGE = 30;
  async function historyView() {
    const log = readLog.all();
    const keys = [...store.all()];
    if (!keys.length) return [empty("Nothing read yet", "Reach the end of a thread, or tap Mark read on a post, and it is listed here.")];
    // Latest first. Those read before times were kept come last, newest article first.
    const timed = keys.filter((k) => log[k]).sort((a, b) => log[b] - log[a]);
    const rest = keys.filter((k) => !log[k]).sort().reverse();
    const all = [...timed, ...rest];

    const today = isoOf(new Date());
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const yesterday = isoOf(y);
    const groupOf = (k) => (log[k] ? isoOf(new Date(log[k])) : "earlier");
    const nameOf = (g) => g === "earlier" ? "Read earlier, time not recorded" : g === today ? "Today" : g === yesterday ? "Yesterday" : longDate(g);
    const sizes = {};
    all.forEach((k) => { sizes[groupOf(k)] = (sizes[groupOf(k)] || 0) + 1; });
    const clock = (t) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(t));

    const out = el("div");
    const more = el("button", { type: "button", class: "btn", text: "Show older" });
    let shown = 0;
    let last = "";
    async function page() {
      more.disabled = true;
      const batch = all.slice(shown, shown + HISTORY_PAGE);
      const loaded = await Promise.all(batch.map((k) => loadDay(k.split("/")[0]).catch(() => null)));
      batch.forEach((k, i) => {
        const [date, id] = k.split("/");
        const a = loaded[i] && (loaded[i].articles || []).find((x) => x.id === id);
        if (!a) return;
        const g = groupOf(k);
        if (g !== last) {
          out.append(el("p", { class: "daybreak" }, el("b", { text: nameOf(g) }), el("i", { text: sizes[g] + " read" })));
          last = g;
        }
        out.append(post(date, a, { short: true, bare: true, when: log[k] ? "read " + clock(log[k]) : shortDate(date) }));
      });
      shown += batch.length;
      more.disabled = false;
      more.parentElement.hidden = shown >= all.length;
      if (route && route.view === "history") sync();
    }
    const foot = el("div", { class: "pair" }, more);
    more.addEventListener("click", page);
    await page();

    const since = Date.now() - 7 * 86400000;
    const stat = (n, label) => el("div", null, el("dt", { text: label }), el("dd", { text: n }));
    return [
      el("dl", { class: "stats" },
        stat(sizes[today] || 0, "today"),
        timed.length === all.length || timed.some((k) => log[k] < since) ? stat(timed.filter((k) => log[k] >= since).length, "last 7 days") : null,
        stat(all.length, "in all"),
        streak.count() > 1 ? stat(streak.count(), "days running") : null),
      out, foot
    ];
  }

  /* ---------- notifications from the app itself ---------- */

  // The public half of the signing key. The private half never leaves the publisher.
  const PUSH_KEY = "BPI6fuQU1S1JhjG-7kLawU8UBAdnICZ0UDrvM3hly0lpmaKS7f4Cv_zHDC7iKkMJQbnJ2-Y9W_jDlxlZGS0Ys1k";

  function keyBytes(b64) {
    const pad = "=".repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  function notifyBlock() {
    const box = el("div", { class: "notify" }, el("h3", { text: "Notifications" }));
    const status = el("p", { role: "status" });
    const actions = el("div", { class: "notify-actions" });
    box.append(status, actions);
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

    function showCode(sub) {
      const code = JSON.stringify(sub.toJSON());
      const area = el("textarea", { class: "code", readonly: true, rows: 4, "aria-label": "Setup code" });
      area.value = code;
      const copy = el("button", { class: "btn", type: "button", text: "Copy setup code" });
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(code);
          copy.textContent = "Copied";
        } catch (e) {
          area.focus();
          area.select();
          copy.textContent = "Select all, then copy";
        }
      });
      status.textContent = "Notifications are on for this phone. The setup code below is needed once, by whoever publishes the briefing.";
      actions.replaceChildren(copy, area);
    }

    async function refresh() {
      if (!supported) {
        status.textContent = "Notifications work when the briefing is opened from its Home Screen icon.";
        return;
      }
      if (Notification.permission === "denied") {
        status.textContent = "Notifications are blocked for this app. Allow them in the iPhone's Settings, under Notifications.";
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { showCode(sub); return; }
      status.textContent = "Get a notification when a new article is published.";
      const on = el("button", { class: "btn", type: "button", text: "Turn on notifications" });
      on.addEventListener("click", async () => {
        on.disabled = true;
        try {
          const perm = await Notification.requestPermission();
          if (perm !== "granted") { refresh(); return; }
          const made = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUSH_KEY) });
          showCode(made);
        } catch (err) {
          on.disabled = false;
          status.textContent = "That didn't work: " + (err && err.message ? err.message : "unknown error") + ". Close the app fully, open it again and retry.";
        }
      });
      actions.replaceChildren(on);
    }
    refresh().catch(() => { status.textContent = "Notifications aren't available right now."; });
    return box;
  }

  /* ---------- search across every edition ---------- */

  let lastSearch = "";
  let corpus = null;
  let corpusFor = 0;
  async function loadCorpus() {
    const list = ((index && index.days) || []).slice(0, 180);
    const size = list.reduce((n, d) => n + d.ids.length, 0);
    if (corpus && corpusFor === size) return corpus;
    const loaded = await Promise.all(list.map((d) => loadDay(d.date).catch(() => null)));
    const docs = [];
    loaded.filter(Boolean).forEach((day) => (day.articles || []).forEach((a) => {
      docs.push({
        date: day.date, id: a.id, kind: kindOf(a), where: whereOf(a), title: a.headline,
        text: [a.dek, bodyOf(a), a.soWhat, (a.steps || []).map((s) => s.title + ". " + s.body), a.forRequirements,
          ((a.example || {}).rows || []).map((r) => r.text), a.jargon, a.stair, a.simple, a.analogy, (a.background || []).map((b) => b.name + ". " + b.about),
          a.keyPoints, (a.deeper || []).map((d) => [d.title + ".", d.body]), (a.timeline || []).map((t) => t.date + ": " + t.event), a.counter, a.ask, a.watch,
          (a.pitfalls || []).map((p) => p.title + ". " + p.body)].flat(Infinity).filter(Boolean).join(" ")
      });
    }));
    corpus = docs;
    corpusFor = size;
    return docs;
  }

  function snippet(doc, terms) {
    const hay = doc.text;
    const low = hay.toLowerCase();
    let at = -1;
    terms.forEach((t) => { const i = low.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; });
    if (at < 0) return rich(hay.slice(0, 120) + (hay.length > 120 ? "…" : ""));
    const from = Math.max(0, hay.lastIndexOf(" ", Math.max(0, at - 50)));
    const cut = hay.slice(from, from + 150).trim();
    const frag = document.createDocumentFragment();
    const re = new RegExp("(" + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "ig");
    cut.split(re).forEach((part, i) => frag.append(i % 2 ? el("strong", { text: part }) : part));
    if (from > 0) frag.prepend("…");
    if (from + 150 < hay.length) frag.append("…");
    return frag;
  }

  async function searchView() {
    const input = el("input", { type: "search", id: "q", placeholder: "Search every edition", autocomplete: "off", enterkeyhint: "search", "aria-label": "Search every edition" });
    input.value = lastSearch;
    const status = el("p", { class: "status", role: "status" });
    const list = el("div", { class: "hits" });
    let run = 0;

    // With nothing typed: the words worth knowing from the last few days.
    const recent = await Promise.all((index.days || []).slice(0, 4).map((d) => loadDay(d.date).catch(() => null)));
    const met = new Set();
    const terms = recent.filter(Boolean).flatMap((d) => d.terms || []).filter((t) => {
      const k = t.term.toLowerCase();
      if (met.has(k)) return false;
      met.add(k);
      return true;
    }).slice(0, 14);
    const idle = terms.length ? termList("Words to know this week", terms) : null;

    async function search() {
      lastSearch = input.value;
      const words = input.value.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
      const mine = ++run;
      if (!words.length) { list.replaceChildren(...(idle ? [idle] : [])); status.textContent = ""; return; }
      const docs = await loadCorpus();
      if (mine !== run) return;
      const hits = docs
        .map((d) => {
          const title = d.title.toLowerCase();
          const body = d.text.toLowerCase();
          if (!words.every((t) => title.includes(t) || body.includes(t))) return null;
          return { d, score: words.filter((t) => title.includes(t)).length };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score || (a.d.date < b.d.date ? 1 : -1))
        .slice(0, 40);
      status.textContent = hits.length ? hits.length + (hits.length === 1 ? " result" : " results") : "Nothing found for that. Try one word.";
      list.replaceChildren(...hits.map(({ d }) => el("article", { class: "post", "data-key": d.date + "/" + d.id },
        avatar(d.kind),
        el("div", { class: "col" },
          el("p", { class: "by" }, el("b", { text: d.where }), el("span", { class: "when", text: shortDate(d.date) })),
          el("h2", null, el("a", { class: "open", href: "#/" + d.date + "/" + d.id, text: d.title })),
          el("p", { class: "say" }, snippet(d, words))))));
      sync();
    }
    input.addEventListener("input", search);
    await search();
    return [el("div", { class: "searchbox" }, icon("search"), input), status, list];
  }

  /* ---------- scrolling ---------- */

  let ticking = false;
  let lastY = 0;
  let tall = Infinity;   // the height of the page, kept so that scrolling never has to measure it
  if ("ResizeObserver" in window) new ResizeObserver((e) => { tall = e[0].contentRect.height + 150; }).observe(app);
  function onScroll() {
    ticking = false;
    if (!route) return;
    // The bar at the foot steps aside while reading down, and returns on the way up.
    const y = window.scrollY;
    if (Math.abs(y - lastY) > 8) {
      const away = y > lastY && y > 160 && y + window.innerHeight < tall - 120;
      if (away !== dock.classList.contains("away")) dock.classList.toggle("away", away);
      lastY = y;
    }
    if (route.view === "feed") growFeed();
    if (route.view !== "article") return;
    const end = document.getElementById("end");
    if (!end) return;
    const top = end.getBoundingClientRect().top;
    const prog = bar.querySelector(".prog");
    const span = Math.max(1, top + window.scrollY - window.innerHeight);
    if (prog) prog.style.transform = "scaleX(" + Math.min(1, Math.max(0, window.scrollY / span)).toFixed(3) + ")";
    // Reaching the end marks the article read and pays for it.
    const key = route.date + "/" + route.id;
    if (scrolled && top < window.innerHeight * 0.85 && finished !== key) {
      finished = key;
      if (!store.has(route.date, route.id)) { store.set(route.date, route.id, true); sync(); }
      const got = award("thread", key, PAY.thread);
      const box = app.querySelector(".won");
      if (got && box) {
        const p = play.get();
        const now = play.today(p);
        const r = ring((now - got) / p.goal, "big");
        box.replaceChildren(r, el("p", null, el("b", { text: "Thread finished, +" + got }), el("span", { text: now >= p.goal ? now + " points today. Goal done." : now + " of " + p.goal + " points today" })));
        unfold(box, true);
        burst(r);
        requestAnimationFrame(() => requestAnimationFrame(() => r.style.setProperty("--share", Math.min(1, now / p.goal))));
      }
    }
  }
  let finished = "";
  window.addEventListener("scroll", () => {
    if (window.scrollY > 40) scrolled = true;
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });

  /* ---------- swiping sideways ---------- */

  // On Home, a swipe turns to the next or the previous tab. Everywhere else, a swipe to the right
  // goes back: the page follows the finger, with the timeline waiting underneath when that is where
  // it leads. Letting go past a third of the way, or with a flick, finishes it. The phone's own
  // edge swipe, where it has one, cancels these touches, so the two never both fire.
  const arrow = document.getElementById("swipe");
  arrow.append(icon("back"));
  let swipe = null;
  let leaving = 0;
  let under = null;
  function slide(px) {
    app.style.transform = px ? "translateX(" + px + "px)" : "";
    arrow.style.setProperty("--go", under || px < 0 ? 0 : Math.min(1, px / (window.innerWidth * 0.33)));
    if (under) under.style.setProperty("--p", Math.min(1, px / window.innerWidth));
  }
  // The few posts that were on screen when the timeline was left. Only these are laid out under a
  // swipe, so a long timeline costs no more than a short one.
  let peek = null;
  function glimpse() {
    const seen = [...app.children].filter((n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; });
    if (!seen.length) return null;
    return {
      nodes: seen,
      top: seen[0].getBoundingClientRect().top,
      line: bar.getBoundingClientRect().bottom,   // where the first post can start and be seen
      start: app.getBoundingClientRect().top + (parseFloat(getComputedStyle(app).paddingTop) || 0) + window.scrollY
    };
  }
  function lift() {
    if (!feedKept || !peek || calm.matches || trail[trail.length - 2] !== "/") return;
    feedKept = tidy(feedKept);
    const spot = landing(feedKept);
    if (!spot) return;
    const page = el("main", { class: "v-feed" }, feedKept.slice(feedKept.indexOf(spot.node)).filter((n) => !n.hidden).slice(0, peek.nodes.length + 3));
    under = el("div", { class: "under", "aria-hidden": "true" }, page);
    under.style.setProperty("--y", spot.top + "px");
    sync(page);
    document.body.append(under);
    app.classList.add("over");
  }
  // Put the page back where it belongs.
  function settle() {
    clearTimeout(leaving);
    leaving = 0;
    if (under) { under.remove(); under = null; }
    app.classList.remove("sliding", "over");
    slide(0);
  }
  function letBack() {
    app.classList.add("sliding");
    slide(0);
    setTimeout(() => { if (!swipe && !leaving) settle(); }, 240);
  }
  window.addEventListener("touchstart", (e) => {
    swipe = null;
    if (!route || leaving || e.touches.length !== 1) return;
    if (e.target.closest && e.target.closest("input[type=search], textarea, .dock, .tabs")) return;
    if (String(window.getSelection() || "")) return;
    const t = e.touches[0];
    swipe = { hash: location.hash, tabs: route.view === "feed", x: t.clientX, y: t.clientY, on: false, px: 0, lastX: t.clientX, lastT: e.timeStamp, speed: 0 };
  }, { passive: true });
  window.addEventListener("touchmove", (e) => {
    if (!swipe) return;
    if (e.touches.length !== 1) { swipe = null; settle(); return; }
    const t = e.touches[0];
    const dx = t.clientX - swipe.x;
    const dy = Math.abs(t.clientY - swipe.y);
    if (!swipe.on) {
      if (Math.abs(dx) < 10 && dy < 10) return;
      if ((dx < 10 && !swipe.tabs) || Math.abs(dx) < dy * 1.5) { swipe = null; return; }   // scrolling, or going the other way
      settle();
      swipe.on = true;
      pullFrom = null;
      showPull(0);
      app.classList.remove("arrive");
      if (!swipe.tabs) lift();
    }
    const dt = e.timeStamp - swipe.lastT;
    if (dt > 0) swipe.speed = (t.clientX - swipe.lastX) / dt;
    swipe.lastX = t.clientX;
    swipe.lastT = e.timeStamp;
    if (swipe.tabs) {
      const at = TABS.findIndex(([id]) => id === tab) + (dx < 0 ? 1 : -1);
      swipe.to = TABS[at] ? TABS[at][0] : null;
      swipe.px = (dx - Math.sign(dx) * 10) * (swipe.to ? 1 : 0.25);   // past the last tab it only gives a little
    } else swipe.px = Math.max(0, dx - 10);
    slide(swipe.px);
  }, { passive: true });
  window.addEventListener("touchend", (e) => {
    const s = swipe;
    swipe = null;
    if (!s || !s.on) return;
    if (location.hash !== s.hash) { settle(); return; }   // the phone already went back
    const held = e.timeStamp - s.lastT > 120;   // paused before letting go, so not a flick
    const way = Math.sign(s.px);
    const far = Math.abs(s.px) > window.innerWidth * 0.33 && s.speed * way > -0.2;
    const flick = Math.abs(s.px) > 36 && s.speed * way > 0.4 && !held;
    if ((!far && !flick) || (s.tabs && !s.to)) { letBack(); return; }
    app.classList.add("sliding");
    slide(way * window.innerWidth);
    // If the other page never comes, this one is put back.
    leaving = setTimeout(settle, 1500);
    setTimeout(() => {
      if (location.hash !== s.hash) return;
      if (s.tabs) pick(s.to, true); else goBack();
    }, under ? 190 : 140);
  }, { passive: true });
  window.addEventListener("touchcancel", () => {
    if (swipe && swipe.on) { swipe = null; letBack(); }
    swipe = null;
  }, { passive: true });

  /* ---------- pull down for more ---------- */

  const puller = document.getElementById("pull");
  puller.append(ring(0));
  let pullFrom = null;
  let pulled = 0;
  function showPull(px) {
    pulled = px;
    puller.style.setProperty("--pull", px + "px");
    puller.firstElementChild.style.setProperty("--share", Math.min(1, px / 64));
    puller.classList.toggle("on", px > 6);
  }
  window.addEventListener("touchstart", (e) => {
    pullFrom = route && route.view === "feed" && window.scrollY <= 0 && e.touches.length === 1 && !puller.classList.contains("busy") ? e.touches[0].clientY : null;
  }, { passive: true });
  window.addEventListener("touchmove", (e) => {
    if (pullFrom === null) return;
    if (window.scrollY > 0) { pullFrom = null; showPull(0); return; }
    const was = pulled;
    showPull(Math.max(0, Math.min(80, (e.touches[0].clientY - pullFrom) * 0.5)));
    if (was < 64 && pulled >= 64) move(puller.firstElementChild, [{ transform: "rotate(-90deg) scale(1.5)" }, { transform: "rotate(-90deg)" }], 360, SPRING);
  }, { passive: true });
  async function letGo() {
    if (pullFrom === null) return;
    pullFrom = null;
    if (pulled < 64) { showPull(0); return; }
    puller.classList.add("busy");
    showPull(64);
    try { await Promise.all([refresh(), new Promise((r) => setTimeout(r, 450))]); } catch (e) { /* offline: what was here stays */ }
    puller.classList.remove("busy");
    showPull(0);
  }
  window.addEventListener("touchend", letGo, { passive: true });
  window.addEventListener("touchcancel", () => { pullFrom = null; showPull(0); }, { passive: true });

  /* ---------- keeping up with new articles ---------- */

  // Coming back to the app picks up anything published since, without moving the page under a thumb.
  async function checkForNew() {
    try {
      const before = JSON.stringify(index);
      const had = idsNow();
      await loadIndex(true);
      if (JSON.stringify(index) === before) return;
      corpus = null;
      (index.days || []).slice(0, 2).forEach((d) => { delete days[d.date]; });
      if (!route) return;
      const n = [...idsNow()].filter((k) => !had.has(k)).length;
      fresh.textContent = n > 0 ? n + (n === 1 ? " new post" : " new posts") : "New posts";
      if (route.view === "feed" && window.scrollY < 200) rebuild();
      else if (route.view === "editions") show();
      else fresh.hidden = false;
    } catch (e) { /* offline: keep what is on screen */ }
  }
  fresh.addEventListener("click", () => {
    fresh.hidden = true;
    tab = "all";
    if (route && route.view === "feed") { rebuild(); return; }
    feedKept = null;
    scrolls["/"] = 0;
    go("/");
  });

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  window.addEventListener("hashchange", show);
  window.addEventListener("online", () => { offline = false; say(""); checkForNew(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    checkForNew();
    // An app left open in the background never navigates, so ask for a newer version here.
    if (swReg) swReg.update().catch(() => {});
  });
  // A new version takes over as soon as it has installed: the page reloads itself once,
  // waiting until an article being read is left.
  if ("serviceWorker" in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.register("sw.js").then((reg) => { swReg = reg; }).catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded) return;
      if (route && route.view === "article") { reloadDue = true; return; }
      reloaded = true;
      location.reload();
    });
    // A tapped notification asks the open app to go to its article.
    navigator.serviceWorker.addEventListener("message", async (event) => {
      if (!event.data || event.data.type !== "open") return;
      const hash = String(event.data.hash || "#/");
      const m = hash.match(/^#\/(\d{4}-\d{2}-\d{2})/);
      try {
        await loadIndex(true);
        if (m) delete days[m[1]];
      } catch (e) { /* offline: open what is saved */ }
      go(hash.replace(/^#/, ""));
    });
  }

  show();
})();
