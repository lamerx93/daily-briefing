(() => {
  "use strict";

  /* Four views, addressed by the hash:
       #/                    the feed: every unread article, one screen each, newest first, without end
       #/editions            every edition, newest first
       #/2026-11-24          the front page for one day
       #/2026-11-24/slug     one article
     Each day is one file in data/. Articles can be added to a day at any hour. */

  const app = document.getElementById("app");
  const paydown = document.getElementById("paydown");
  const dock = document.getElementById("dock");
  const notice = document.getElementById("notice");
  const navUp = document.getElementById("navUp");
  const navSearch = document.getElementById("navSearch");
  const navEditions = document.getElementById("navEditions");
  const fresh = document.getElementById("fresh");
  const readBtn = document.getElementById("readToggle");
  const sheet = document.getElementById("sheet");
  const sheetTitle = document.getElementById("sheetTitle");
  const sheetBody = document.getElementById("sheetBody");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const SECTIONS = [
    ["agents", "AI and agents"],
    ["techniques", "For your requirements"],
    ["field", "In our field"],
    ["market", "Asia market"]
  ];
  const SECTION_NAME = Object.fromEntries(SECTIONS);
  const KIND_NAME = { deepdive: "Deep dive", plain: "Say it simply" };
  const FIELD = { agents: "", techniques: "on-night", field: "on-surface", market: "on-moss", deepdive: "", plain: "on-night" };
  const INK = { "": "dark", "on-surface": "dark", "on-night": "light", "on-moss": "light" };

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
  // Sources set inside the end of a paragraph, so no stray label sits above the next title.
  function withSources(text, list) {
    const links = sourceLinks(list);
    return el("p", null, rich(text), links.length ? [" ", el("span", { class: "src" }, "From ", links, ".")] : null);
  }

  function parseDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d, 12);
  }
  const fmt = (opts) => (iso) => new Intl.DateTimeFormat("en-GB", opts).format(parseDate(iso));
  const longDate = fmt({ weekday: "long", day: "numeric", month: "long" });
  const midDate = fmt({ weekday: "short", day: "numeric", month: "short" });
  const shortDate = fmt({ day: "numeric", month: "short" });

  function splitLines(text, n) {
    const words = String(text || "").trim().split(/\s+/);
    const total = words.join(" ").length;
    const lines = [];
    let line = [];
    let used = 0;
    words.forEach((w, i) => {
      line.push(w);
      used += w.length + 1;
      const left = words.length - i - 1;
      if (lines.length < n - 1 && used >= (total * (lines.length + 1)) / n - 2 && left >= n - lines.length - 1) {
        lines.push(line.join(" "));
        line = [];
      }
    });
    if (line.length) lines.push(line.join(" "));
    return lines;
  }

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
        if (read) streak.mark();
      } catch (e) { /* private mode: nothing is kept between visits */ }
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
    count() {
      const set = new Set(keptList("briefing.days.v1"));
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      if (!set.has(isoOf(d))) d.setDate(d.getDate() - 1);
      let n = 0;
      while (set.has(isoOf(d))) { n += 1; d.setDate(d.getDate() - 1); }
      return n;
    }
  };
  const answered = {
    has(date, id) { return keptList("briefing.quiz.v1").includes(date + "/" + id); },
    add(date, id) { keepIn("briefing.quiz.v1", date + "/" + id, 400); }
  };
  // "6 of 14 today. 3 days in a row."
  function tally() {
    const today = index && (index.days || [])[0];
    if (!today) return "";
    const total = today.ids.length;
    const run = streak.count();
    return (total - unreadCount(today.date, today.ids)) + " of " + total + " today" + (run > 1 ? ". " + run + " days in a row" : "") + ".";
  }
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
  async function loadDay(date, force) {
    if (days[date] && !force) return days[date];
    const got = await getJson("data/" + date + ".json");
    days[date] = got.data;
    return got.data;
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
  function plate(n) {
    const f = FALLS[((n % 8) + 8) % 8];
    const img = el("img", { src: "pictures/" + f[0] + ".webp", width: 1000, height: f[2], alt: f[1] + ", a colour woodblock print by Katsushika Hokusai", loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => { const fig = img.closest(".plate"); if (fig) fig.hidden = true; });
    return el("figure", { class: "plate", "data-ink": "light" },
      el("div", { class: "frame" }, img),
      el("figcaption", null, el("span", { text: f[1] }), el("span", { text: "Katsushika Hokusai, about 1832" })));
  }

  /* ---------- routing ---------- */

  function parseRoute() {
    const h = location.hash.replace(/^#\/?/, "");
    if (h === "editions") return { view: "home", key: "/editions" };
    const m = h.match(/^(\d{4}-\d{2}-\d{2})(?:\/([a-z0-9-]+))?$/);
    if (!m) return { view: "feed", key: "/" };
    return m[2] ? { view: "article", date: m[1], id: m[2], key: "/" + m[1] + "/" + m[2] } : { view: "day", date: m[1], key: "/" + m[1] };
  }
  let swReg = null;
  let reloadDue = false;
  const depth = { feed: 0, home: 1, day: 2, article: 3 };
  const scrolls = {};
  let route = null;
  let rendering = 0;
  let origin = "feed";   // where the article on screen was opened from: the feed or a front page
  let feedDays = 1;      // how many editions the feed has unrolled so far
  let scrolled = false;  // whether the reader has moved this view

  function go(path) {
    if (location.hash === "#" + path) show();
    else location.hash = path;
  }

  async function show() {
    if (reloadDue) { reloadDue = false; location.reload(); return; }
    const next = parseRoute();
    if (route) scrolls[route.key] = window.scrollY;
    const back = route && (depth[next.view] < depth[route.view] || next.key === route.key);
    const mine = ++rendering;
    // Coming back to the feed from an article lands on whatever follows it.
    const anchor = route && route.view === "article" && next.view === "feed" ? route.date + "/" + route.id : null;
    if (next.view === "article" && route && route.view !== "article") origin = route.view === "day" ? "day" : "feed";
    if (next.view === "article" && !route) origin = "feed";
    closeSheet();
    try {
      await loadIndex();
      let nodes;
      if (next.view === "feed") {
        await fillFeed(anchor);
        if (mine !== rendering) return;
        nodes = feed(anchor);
      } else if (next.view === "home") {
        const first = (index.days || [])[0];
        const today = first ? await loadDay(first.date).catch(() => null) : null;
        if (mine !== rendering) return;
        nodes = home(today);
      } else {
        const day = await loadDay(next.date);
        if (mine !== rendering) return;
        if (next.view === "day") nodes = front(day);
        else {
          let art = (day.articles || []).find((a) => a.id === next.id);
          if (!art) {
            // It may have been published since this day was last loaded.
            const fresh = await loadDay(next.date, true).catch(() => day);
            if (mine !== rendering) return;
            art = (fresh.articles || []).find((a) => a.id === next.id);
            if (!art) { location.replace("#/" + next.date); return; }
            await loadIndex(true).catch(() => {});
          }
          nodes = article(days[next.date] || day, art);
        }
      }
      if (mine !== rendering) return;
      route = next;
      app.className = next.view === "day" ? "front" : next.view;
      // The feed stops on each card; every other view scrolls freely.
      document.documentElement.classList.remove("snap");
      app.replaceChildren(...nodes);
      chrome();
      fresh.hidden = true;
      scrolled = false;
      fitAll();
      const resume = anchor && app.querySelector("[data-resume]");
      window.scrollTo(0, resume ? resume.offsetTop : back && scrolls[next.key] ? scrolls[next.key] : 0);
      if (next.view === "feed") document.documentElement.classList.add("snap");
      buildBar();
      entrances();
      say(offline ? "You're offline. This is what was saved on this phone." : "");
      keepRecent();
    } catch (err) {
      if (next.view !== "feed" && index) { location.replace("#/"); return; }
      const sub = app.querySelector(".hero-sub");
      if (sub) sub.textContent = "The briefing couldn't load. Connect to the internet and open it again.";
    }
  }

  // Keep the last week available offline.
  let kept = false;
  function keepRecent() {
    if (kept || !index) return;
    kept = true;
    (index.days || []).slice(0, 7).forEach((d) => { if (!days[d.date]) loadDay(d.date).catch(() => {}); });
  }

  /* ---------- the bar at the top ---------- */

  function chrome() {
    if (route.view === "feed") {
      navUp.textContent = "Daily Briefing";
      document.title = "Daily Briefing";
    } else if (route.view === "home") {
      navUp.textContent = "Feed";
      document.title = "Every edition";
    } else if (route.view === "day") {
      navUp.textContent = "All editions";
      document.title = "Briefing, " + shortDate(route.date);
    } else {
      navUp.textContent = origin === "day" ? midDate(route.date) : "Feed";
      const a = (days[route.date].articles || []).find((x) => x.id === route.id);
      document.title = a ? a.headline : "Briefing";
    }
    navEditions.hidden = route.view !== "feed";
    readBtn.hidden = route.view !== "article";
    syncRead();
  }
  navUp.addEventListener("click", () => {
    if (!route || route.view === "feed") toTop();
    else if (route.view === "home") go("/");
    else if (route.view === "day") go("/editions");
    else go(origin === "day" ? "/" + route.date : "/");
  });
  navEditions.addEventListener("click", () => go("/editions"));
  function toTop() {
    // A smooth scroll and a snapping page fight each other, so the feed jumps.
    window.scrollTo({ top: 0, behavior: reduced.matches || (route && route.view === "feed") ? "auto" : "smooth" });
  }

  function syncRead() {
    if (!route || route.view !== "article") return;
    const isRead = store.has(route.date, route.id);
    readBtn.setAttribute("aria-pressed", String(isRead));
    readBtn.textContent = isRead ? "Read" : "Mark read";
    const status = app.querySelector(".end .streak");
    if (status) status.textContent = (isRead ? "Marked as read. " : "") + tally();
  }
  readBtn.addEventListener("click", () => {
    if (!route || route.view !== "article") return;
    store.set(route.date, route.id, !store.has(route.date, route.id));
    syncRead();
  });

  /* ---------- the feed: one screen per unread article, newest first, without end ---------- */

  // The order a day is read in. Anything published after the morning set comes first, then the
  // lead, then the four sections taken in turn so no two neighbours look alike. The lesson, its
  // question, the line for the room and the plain term are dealt in between.
  function sequence(day) {
    const arts = day.articles || [];
    const stories = arts.filter((a) => a.kind === "story");
    const first = stories.reduce((t, a) => (a.time < t ? a.time : t), "99:99");
    const late = stories.filter((a) => !a.lead && a.time > first).sort((x, y) => (x.time < y.time ? 1 : x.time > y.time ? -1 : 0));
    const rest = SECTIONS.map(([id]) => stories.filter((a) => a.section === id && !a.lead && !late.includes(a)));
    const turn = [];
    for (let i = 0; rest.some((r) => r[i]); i += 1) rest.forEach((r) => { if (r[i]) turn.push(r[i]); });
    const items = [...late, ...stories.filter((a) => a.lead), ...turn].map((a) => ({ type: "article", a }));
    const dive = arts.find((a) => a.kind === "deepdive");
    const plain = arts.find((a) => a.kind === "plain");
    const put = (at, item) => items.splice(Math.min(at, items.length), 0, item);
    if (plain) put(9, { type: "article", a: plain });
    if (day.line && day.line.line) put(7, { type: "line" });
    if (dive) put(5, { type: "article", a: dive });
    if (dive && dive.quiz && Array.isArray(dive.quiz.options)) put(3, { type: "quiz", a: dive });
    return items;
  }

  // The unread article that follows this one: later in its own day, then earlier in it, then older days.
  function nextUnread(date, id) {
    const set = store.all();
    const open = (day) => sequence(day).filter((it) => it.type === "article" && !set.has(day.date + "/" + it.a.id) && !(day.date === date && it.a.id === id));
    const day = days[date];
    if (day) {
      const seq = sequence(day).filter((it) => it.type === "article");
      const at = seq.findIndex((it) => it.a.id === id);
      const after = seq.slice(at + 1).find((it) => !set.has(date + "/" + it.a.id));
      if (after) return { date, a: after.a };
      const before = open(day)[0];
      if (before) return { date, a: before.a };
    }
    for (const d of (index.days || [])) {
      if (d.date === date || !days[d.date]) continue;
      const hit = open(days[d.date])[0];
      if (hit) return { date: d.date, a: hit.a };
    }
    return null;
  }

  function fieldOf(a) { return a.lead ? "on-moss" : a.kind === "story" ? FIELD[a.section] || "" : FIELD[a.kind] || ""; }

  function card(date, a) {
    const field = fieldOf(a);
    const m = minutes(a);
    let main;
    if (a.kind === "plain") {
      main = [
        el("h2", { class: "card-h", text: a.headline }),
        el("p", { class: "card-dek jargon", text: a.jargon }),
        el("p", { class: "steps-stmt" }, splitLines(a.stair || a.simple, 4).map((line, i) => {
          const span = el("span", { text: line + " " });
          span.style.setProperty("--i", i);
          return span;
        }))];
    } else if (a.kind === "deepdive") {
      main = [
        el("h2", { class: "card-h", text: a.headline }),
        el("p", { class: "card-dek", text: a.dek }),
        el("ol", { class: "card-steps" }, (a.steps || []).slice(0, 5).map((st) => el("li", { text: st.title })))];
    } else {
      const poster = a.lead && a.poster && a.poster.length === 2 ? a.poster : null;
      const points = Array.isArray(a.keyPoints) ? a.keyPoints.slice(0, 3) : [];
      const dek = a.dek || teaser(a);
      const opening = bodyOf(a)[0] || "";
      main = [
        poster ? el("h2", { class: "poster fit", "aria-label": a.headline }, poster.map((l) => el("span", { text: l }))) : el("h2", { class: "card-h", text: a.headline }),
        el("p", { class: "card-dek", text: poster ? a.headline + "." : dek }),
        a.number && a.number.value ? el("div", { class: "card-num" }, el("p", { class: "total", text: a.number.value }), el("p", { class: "note" }, rich(a.number.caption)))
          : points.length ? el("ul", { class: "card-points" }, points.map((p) => el("li", null, rich(p))))
          : poster ? el("p", { class: "card-hook" }, rich(dek))
          : a.dek && opening ? el("p", { class: "card-hook" }, rich(opening)) : null];
    }
    return el("a", { class: "sec card " + field + (a.lead ? " lead-card" : "") + " kind-" + a.kind, href: "#/" + date + "/" + a.id, "data-ink": INK[field], "data-key": date + "/" + a.id },
      el("div", { class: "card-main" }, main),
      el("div", { class: "card-foot" },
        el("span", { class: "small", text: whereOf(a) + ". " + midDate(date) + (a.time ? ", " + a.time : "") + "." }),
        el("span", { class: "btn", text: "Read, " + m + " min" })));
  }

  // The lesson's question, answered where it stands.
  function quizCard(date, a) {
    const quiz = a.quiz;
    const more = el("a", { class: "btn", href: "#/" + date + "/" + a.id, text: "Read the lesson", hidden: true });
    const explain = el("p", { class: "explain", hidden: true }, rich(quiz.explanation));
    const buttons = quiz.options.map((opt, i) => {
      const b = el("button", { type: "button", text: opt });
      b.addEventListener("click", () => {
        buttons.forEach((other, j) => {
          other.disabled = true;
          if (j === quiz.answer) other.dataset.state = "right";
        });
        if (i !== quiz.answer) b.dataset.state = "wrong";
        explain.prepend(el("strong", { text: i === quiz.answer ? "Correct. " : "Not this one. " }));
        explain.hidden = false;
        more.hidden = false;
        answered.add(date, a.id);
      });
      return b;
    });
    return el("section", { class: "sec card on-surface quiz quiz-card", "data-ink": "dark" },
      el("div", { class: "card-main" },
        el("h2", { class: "card-h", text: "Check yourself" }),
        el("p", { class: "question", text: quiz.question }),
        el("div", { class: "answers", "data-ui": true }, el("div", { class: "options" }, buttons), explain)),
      el("div", { class: "card-foot" },
        el("span", { class: "small", text: "From the lesson, " + a.headline + ". " + midDate(date) + "." }),
        more));
  }

  function lineCard(day) {
    return el("section", { class: "sec card line-card", "data-ink": "light" },
      el("div", { class: "card-main" },
        el("h2", { class: "card-h", text: "A line for the room" }),
        el("blockquote", { text: "“" + day.line.line + "”" })),
      el("div", { class: "card-foot" },
        day.line.backup ? el("p", { class: "backup" }, el("strong", { text: "If challenged. " }), rich(day.line.backup)) : null,
        el("span", { class: "small", text: midDate(day.date) + "." })));
  }

  // One day's cards: only what is still unread. `state.after` carries the article just left, so
  // the card that follows it can be marked as the place to land.
  function dayCards(day, state, heading) {
    const date = day.date;
    const set = store.all();
    const total = (day.articles || []).length;
    const left = unreadCount(date, (day.articles || []).map((a) => a.id));
    const out = [];
    sequence(day).forEach((it) => {
      let node = null;
      if (it.type === "article") {
        const key = date + "/" + it.a.id;
        if (!set.has(key)) node = card(date, it.a);
        if (key === state.anchor) state.after = true;
      } else if (it.type === "quiz") {
        if (!answered.has(date, it.a.id)) node = quizCard(date, it.a);
      } else if (it.type === "line" && left) {
        node = lineCard(day);
      }
      if (node && state.after) { node.setAttribute("data-resume", ""); state.after = false; }
      if (node) out.push(node);
    });
    if (!out.length) return out;
    state.cards += out.length;
    if (heading) {
      out.unshift(el("header", { class: "card-day", "data-ink": "light" },
        el("h2", { class: "head", text: longDate(date) }),
        el("p", { text: left + " of " + total + " still to read." }),
        el("a", { class: "btn", href: "#/" + date, text: "Open the front page" })));
    }
    out.push(plate(dayNumber(date)));
    return out;
  }

  // Unroll enough editions to give the reader something to scroll into.
  async function fillFeed(anchor) {
    const list = index.days || [];
    const set = store.all();
    let open = 0;
    let n = 0;
    while (n < list.length && (n < feedDays || open < 6)) {
      open += list[n].ids.filter((id) => !set.has(list[n].date + "/" + id)).length;
      n += 1;
    }
    if (anchor) n = Math.max(n, list.findIndex((d) => d.date === anchor.slice(0, 10)) + 1);
    feedDays = Math.max(1, n);
    await Promise.all(list.slice(0, feedDays).map((d) => loadDay(d.date).catch(() => null)));
  }

  function feedEnd() {
    const more = feedDays < (index.days || []).length;
    return el("footer", { class: "foot feed-end", id: "end", "data-ink": "light" },
      el("div", { class: "top" },
        el("div", { class: "finish" },
          el("h2", { class: "head", text: more ? "Older editions" : "All caught up" }),
          el("p", { text: more ? "Loading the edition before this one." : "Everything published so far has been read. New articles arrive through the day, Singapore time." }),
          el("a", { class: "btn", href: "#/editions", text: "Every edition" }))),
      el("div"),
      el("div", null, el("p", { class: "wordmark fit", text: "Briefing" })));
  }

  function feed(anchor) {
    const list = (index.days || []).slice(0, feedDays);
    const state = { anchor, after: false, cards: 0 };
    const out = [];
    const today = list[0];
    if (today && !unreadCount(today.date, today.ids)) {
      out.push(el("header", { class: "card-day done-day", "data-ink": "light" },
        el("h1", { class: "head", text: "Today is read" }),
        el("p", { text: tally() + " Older editions follow." }),
        el("a", { class: "btn", href: "#/" + today.date, text: "Open today's front page" })));
    }
    list.forEach((d, i) => { if (days[d.date]) out.push(...dayCards(days[d.date], state, i > 0)); });
    out.push(feedEnd());
    return out;
  }

  // Near the end of the feed, the edition before the last one shown is added underneath.
  let growing = false;
  async function growFeed() {
    const list = (index && index.days) || [];
    if (growing || !route || route.view !== "feed" || feedDays >= list.length) return;
    const end = app.querySelector(".feed-end");
    if (!end || end.getBoundingClientRect().top > window.innerHeight * 2.5) return;
    growing = true;
    const mine = rendering;
    try {
      const d = list[feedDays];
      const day = await loadDay(d.date);
      if (mine !== rendering) return;
      feedDays += 1;
      const nodes = dayCards(day, { anchor: null, after: false, cards: 0 }, true);
      end.before(...nodes);
      end.replaceWith(feedEnd());
      fitAll();
      chapters = [...app.querySelectorAll("[data-ink]")];
      plates = [...app.querySelectorAll(".plate img")];
      enter(nodes);
    } catch (e) { /* offline, or the day is not saved: the feed ends here for now */ }
    growing = false;
    growFeed();
  }

  /* ---------- every edition ---------- */

  function footer(extra) {
    return el("footer", { class: "foot", id: "end", "data-ink": "light" },
      el("div", { class: "top" }, extra),
      el("div"),
      el("div", null,
        el("p", { class: "wordmark fit", text: "Briefing" }),
        el("p", { class: "legal", text: "Written from public sources. Each article links to where it came from. Prints: Katsushika Hokusai, A Tour of Waterfalls in Various Provinces, about 1832, The Metropolitan Museum of Art, public domain." }),
        versionLine()));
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

  // The newest unread articles, for the foot of a first screen.
  function latest(day) {
    if (!day) return null;
    const set = store.all();
    const rows = (day.articles || [])
      .map((a, i) => ({ a, i }))
      .filter(({ a }) => !set.has(day.date + "/" + a.id) && !a.lead)
      .sort((x, y) => (x.a.time < y.a.time ? 1 : x.a.time > y.a.time ? -1 : x.i - y.i))
      .slice(0, 3);
    if (!rows.length) return null;
    return el("ul", { class: "inside" }, rows.map(({ a }) =>
      el("li", null, el("a", { href: "#/" + day.date + "/" + a.id }, el("span", { text: (a.time || "") + ", " + whereOf(a) }), el("span", { text: a.headline })))));
  }

  function home(todayDay) {
    const list = index.days || [];
    const today = list[0];
    const out = [];
    if (!today) {
      return [el("header", { class: "hero", "data-ink": "light" },
        el("h1", { class: "poster fit" }, el("span", { text: "Daily" }), el("span", { text: "Briefing" })),
        el("p", { class: "hero-sub", text: "The first edition has not been published yet." }))];
    }
    const unread = unreadCount(today.date, today.ids);
    const poster = today.poster && today.poster.length === 2 ? today.poster : splitLines(today.headline, 2);
    out.push(el("header", { class: "hero", id: "top", "data-ink": "light" },
      el("h1", { class: "poster fit", "aria-label": "Daily Briefing: " + poster.join(" ") }, poster.map((l) => el("span", { text: l }))),
      el("p", { class: "hero-sub", text: today.headline + "." }),
      el("a", { class: "btn", href: "#/" + today.date, text: "Open today's edition" }),
      el("div", { class: "hero-foot" },
        latest(todayDay),
        el("p", { class: "hero-meta", text: "Daily Briefing, " + longDate(today.date) + ". " + countLine(today.ids.length, unread) + "." }))));

    out.push(el("section", { class: "sec editions", id: "editions", "data-ink": "dark" },
      el("div", { class: "grid" },
        el("h2", { class: "head", text: "Every edition" }),
        el("div", { class: "rows" }, list.map((d) => {
          const u = unreadCount(d.date, d.ids);
          return el("a", { class: "day-row", href: "#/" + d.date, "data-read": String(!u) },
            el("span", { class: "when", text: midDate(d.date) }),
            el("span", { class: "what", text: d.headline }),
            el("span", { class: "small", text: countLine(d.ids.length, u) }));
        })))));
    out.push(plate(dayNumber(today.date)));
    out.push(footer([el("div", { class: "finish" },
      el("h2", { class: "head", text: "How it works" }),
      el("p", { text: "New articles are added through the day, Singapore time. Anything you have opened stays on this phone and reads without a connection." })),
      el("div", { class: "cols" }, notifyBlock())]));
    return out;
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

  /* ---------- the front page for one day ---------- */

  function rowMeta(date, a) {
    const read = store.has(date, a.id);
    const m = minutes(a);
    return (a.time || "") + (m > 1 ? ", " + m + " min" : "") + (read ? ", read" : "");
  }
  function link(date, a, cls, ...kids) {
    return el("a", { class: "row " + (cls || ""), href: "#/" + date + "/" + a.id, "data-read": String(store.has(date, a.id)) }, kids);
  }

  function numberBlock(num, title, href) {
    const dots = "·".repeat(80);
    const slip = num.rows && num.rows.length ? el("div", { class: "slip", "data-ui": true },
      num.unit ? el("p", { class: "unit", text: num.unit }) : null,
      el("ul", null,
        num.rows.map((r) => el("li", null, el("span", { text: r.label }), el("span", { class: "dots", "aria-hidden": "true", text: dots }), el("span", { text: r.value }))),
        num.total ? el("li", { class: "sum" }, el("span", { text: "Total" }), el("span", { class: "dots", "aria-hidden": "true", text: dots }), el("span", { text: num.total })) : null)) : null;
    const total = el("p", { class: "total", text: num.value });
    return el("div", { class: "split" },
      el("div", { class: "left" },
        title ? el("h2", { class: "head", text: title }) : null,
        el("p", { class: "note" }, rich(num.caption)),
        href ? el("a", { class: "total-link", href, "aria-label": num.value + ". Read the article" }, total) : total,
        num.source ? el("p", { class: "caption" }, "From ", sourceLinks([num.source]), ".") : null),
      slip);
  }

  function front(day) {
    const date = day.date;
    const arts = day.articles || [];
    const lead = arts.find((a) => a.lead) || arts[0];
    const unread = unreadCount(date, arts.map((a) => a.id));
    const poster = lead.poster && lead.poster.length === 2 ? lead.poster : splitLines(lead.headline, 2);
    const out = [];

    out.push(el("header", { class: "hero", id: "top", "data-ink": "light" },
      el("h1", { class: "poster fit", "aria-label": poster.join(" ") }, poster.map((l) => el("span", { text: l }))),
      el("p", { class: "hero-sub", text: lead.headline + "." }),
      el("a", { class: "btn", href: "#/" + date + "/" + lead.id, text: store.has(date, lead.id) ? "Read the top story again" : "Read the top story" }),
      el("div", { class: "hero-foot" },
        latest(day),
        el("p", { class: "hero-meta", text: longDate(date) + ". " + countLine(arts.length, unread) + "." }))));

    const by = (id) => arts.filter((a) => a.kind === "story" && a.section === id).sort((x, y) => (x.time < y.time ? 1 : x.time > y.time ? -1 : 0));
    const n = dayNumber(date);

    const agents = by("agents");
    if (agents.length) {
      out.push(el("section", { class: "sec lineup", id: "agents", "data-ink": "dark" },
        el("h2", { class: "head", text: SECTION_NAME.agents }),
        agents.map((a) => link(date, a, "",
          el("h3", { class: "title", text: a.headline }),
          el("p", { class: "side small", text: rowMeta(date, a) }),
          el("p", { class: "text", text: teaser(a) })))));
    }

    const tech = by("techniques");
    if (tech.length) {
      out.push(el("section", { class: "sec on-night poster-list", id: "techniques", "data-ink": "light" },
        el("h2", { class: "head", text: SECTION_NAME.techniques }),
        tech.map((a) => link(date, a, "",
          el("h3", { class: "name", text: a.headline }),
          el("div", { class: "desc" }, el("p", { class: "small", text: rowMeta(date, a) }), el("p", { class: "tease", text: teaser(a) }))))));
    }
    out.push(plate(n));

    const lessons = arts.filter((a) => a.kind === "deepdive" || a.kind === "plain");
    if (lessons.length) {
      out.push(el("section", { class: "sec ended lesson", id: "lesson", "data-ink": "dark" },
        el("div", { class: "grid" },
          el("h2", { class: "head", text: "Today's lesson" }),
          el("div", { class: "rows" }, lessons.map((a) => link(date, a, "",
            el("div", { class: "ends" }, el("h3", { class: "title", text: a.headline }), el("span", { class: "small", text: KIND_NAME[a.kind] + ", " + rowMeta(date, a) })),
            el("div", { class: "rt" }, el("p", { text: teaser(a) }))))))));
    }

    const field = by("field");
    if (field.length) {
      out.push(el("section", { class: "sec on-surface ended", id: "field", "data-ink": "dark" },
        el("div", { class: "grid" },
          el("h2", { class: "head", text: SECTION_NAME.field }),
          el("div", { class: "rows" }, field.map((a) => link(date, a, "",
            el("div", { class: "ends" }, el("h3", { class: "title", text: a.headline }), el("span", { class: "small", text: rowMeta(date, a) })),
            el("div", { class: "rt" }, el("p", { text: teaser(a) }))))))));
    }

    const market = by("market");
    if (market.length) {
      const withNum = market.find((a) => a.number && a.number.value);
      out.push(el("section", { class: "sec on-moss figure", id: "market", "data-ink": "light" },
        withNum ? numberBlock(withNum.number, SECTION_NAME.market, "#/" + date + "/" + withNum.id) : el("h2", { class: "head", text: SECTION_NAME.market }),
        el("div", { class: "market-rows" }, market.map((a) => link(date, a, "",
          el("h3", { class: "title", text: a.headline }),
          el("p", { class: "small", text: rowMeta(date, a) }),
          el("p", { class: "tease", text: teaser(a) }))))));
    }

    if (day.line && day.line.line) {
      out.push(el("section", { class: "room", id: "room", "data-ink": "light" },
        el("div", { class: "quote" },
          el("h2", { class: "head", text: "A line for the room" }),
          el("blockquote", { text: "“" + day.line.line + "”" })),
        day.line.backup ? el("div", { class: "who" }, el("p", null, el("strong", { text: "If challenged" }), rich(day.line.backup))) : null));
    }

    if (day.terms && day.terms.length) {
      out.push(el("section", { class: "sec terms", id: "glossary", "data-ink": "dark" },
        el("div", { class: "grid" },
          el("h2", { class: "head", text: "Terms used today" }),
          el("div", { class: "list" }, day.terms.map((g) => el("details", null, el("summary", { text: g.term }), el("p", null, rich(g.meaning))))))));
    }

    const list = index.days || [];
    const at = list.findIndex((d) => d.date === date);
    const step = (label, d) => d ? el("a", { class: "btn", href: "#/" + d.date, text: label }) : null;
    out.push(footer(el("div", { class: "finish" },
      el("h2", { class: "head", text: unread ? unread + " left to read" : "All read" }),
      el("div", { class: "pair" }, step("Older edition", list[at + 1]), step("Newer edition", list[at - 1]), el("a", { class: "btn", href: "#/editions", text: "All editions" })))));
    return out;
  }

  /* ---------- one article ---------- */

  function quizBlock(quiz) {
    const explain = el("p", { class: "explain", hidden: true }, rich(quiz.explanation));
    const buttons = quiz.options.map((opt, i) => {
      const b = el("button", { type: "button", text: opt });
      b.addEventListener("click", () => {
        buttons.forEach((other, j) => {
          other.disabled = true;
          if (j === quiz.answer) other.dataset.state = "right";
        });
        if (i !== quiz.answer) b.dataset.state = "wrong";
        explain.hidden = false;
        explain.prepend(el("strong", { text: i === quiz.answer ? "Correct. " : "Not this one. " }));
      });
      return b;
    });
    return el("section", { class: "sec on-surface quiz", id: "quiz", "data-ink": "dark" },
      el("div", { class: "grid" },
        el("h2", { class: "head", text: "Check yourself" }),
        el("p", { class: "question", text: quiz.question }),
        el("div", { class: "answers", "data-ui": true }, el("div", { class: "options" }, buttons), explain)));
  }

  function backgroundBlock(a) {
    const list = (Array.isArray(a.background) ? a.background : []).filter((b) => b && b.name && b.about);
    if (!list.length) return null;
    return el("section", { class: "sec on-night background", id: "background", "data-ink": "light" },
      el("div", { class: "grid" },
        el("h2", { class: "head", text: "Background" }),
        el("dl", { class: "bg-list" }, list.map((b) =>
          el("div", null, el("dt", { class: "title", text: b.name }),
            el("dd", null, rich(b.about), b.source && sourceLinks([b.source]).length ? [" ", el("span", { class: "src" }, "From ", sourceLinks([b.source]), ".")] : null))))));
  }

  function article(day, a) {
    const date = day.date;
    const arts = day.articles || [];
    const field = a.kind === "story" ? FIELD[a.section] || "" : FIELD[a.kind] || "";
    const ink = INK[field];
    const out = [];
    const meta = whereOf(a) + ". " + longDate(date) + (a.time ? ", " + a.time : "") + ". A " + minutes(a) + " minute read.";

    const paras = bodyOf(a);
    const story = a.kind === "story";
    out.push(el("header", { class: "sec art-head " + (story ? "" : "solo " + field), id: "top", "data-ink": story ? "dark" : ink },
      el("div", { class: "grid" },
        el("h1", { class: "art-h1", text: a.headline }),
        a.kind === "plain" ? el("p", { class: "dek jargon", text: a.jargon }) : a.dek ? el("p", { class: "dek", text: a.dek }) : null,
        el("p", { class: "small meta", text: meta }),
        story && lines(a.keyPoints).length ? el("ul", { class: "brief", "aria-label": "In brief" }, lines(a.keyPoints).map((p) => el("li", null, rich(p)))) : null,
        story ? el("div", { class: "body" }, paras.map((p, i) => i === paras.length - 1 ? withSources(p, a.sources) : el("p", null, rich(p)))) : null)));

    if (story) {
      // Depth, for the reader who wants more than what happened: the mechanics, the history, the doubt.
      const deeper = (Array.isArray(a.deeper) ? a.deeper : []).filter((d) => d && d.title && d.body);
      if (deeper.length) {
        out.push(el("section", { class: "sec on-surface deeper", id: "deeper", "data-ink": "dark" },
          el("div", { class: "grid" },
            el("h2", { class: "head", text: "Go deeper" }),
            el("div", { class: "parts" }, deeper.map((d) => el("div", { class: "part" },
              el("h3", { class: "title", text: d.title }),
              lines(d.body).map((p) => el("p", null, rich(p)))))))));
      }
      const timeline = (Array.isArray(a.timeline) ? a.timeline : []).filter((t) => t && t.date && t.event);
      if (timeline.length) {
        out.push(el("section", { class: "sec history", id: "history", "data-ink": "dark" },
          el("div", { class: "grid" },
            el("h2", { class: "head", text: "How we got here" }),
            el("ol", { class: "when-list", "data-ui": true }, timeline.map((t) =>
              el("li", null, el("span", { class: "who", text: t.date }), el("span", null, rich(t.event))))))));
      }
      out.push(backgroundBlock(a));
      if (a.counter) {
        out.push(el("section", { class: "sec on-moss matters other", id: "other", "data-ink": "light" },
          el("div", { class: "grid" }, el("h2", { class: "head", text: "The other side" }), el("p", null, rich(a.counter)))));
      }
      if (a.soWhat) {
        const list = (title, items) => items.length ? el("div", { class: "reqs" },
          el("h3", { class: "title", text: title }),
          el("ul", null, items.map((r) => el("li", null, rich(r))))) : null;
        out.push(el("section", { class: "sec on-surface matters", id: "matters", "data-ink": "dark" },
          el("div", { class: "grid" }, el("h2", { class: "head", text: "So what" }), el("p", null, rich(a.soWhat))),
          list("Questions to ask", lines(a.ask)),
          list("What to watch", lines(a.watch))));
      }
      if (a.number && a.number.value) {
        out.push(el("section", { class: "sec on-moss figure", id: "number", "data-ink": "light" }, numberBlock(a.number, "The number")));
      }
    } else if (a.kind === "deepdive") {
      out.push(el("section", { class: "sec dive", id: "steps", "data-ink": "dark" },
        el("h2", { class: "head", text: "Step by step" }),
        el("ol", { class: "bar", "data-ui": true }, (a.steps || []).map((st) =>
          el("li", null, el("h3", { class: "title", text: st.title }), el("p", null, rich(st.body))))),
        a.example && a.example.rows && a.example.rows.length ? el("div", { class: "run" },
          el("h3", { class: "title", text: a.example.title || "One run, step by step" }),
          el("ol", { class: "trace", "data-ui": true }, a.example.rows.map((r) =>
            el("li", { "data-state": r.state || null }, el("span", { class: "who", text: r.actor }), el("span", { text: r.text }))))) : null,
        a.forRequirements && a.forRequirements.length ? el("div", { class: "reqs" },
          el("h3", { class: "title", text: "What to put in the requirement" }),
          el("ul", null, a.forRequirements.map((r) => el("li", null, rich(r))))) : null,
        pitfalls(a),
        further(a),
        sourceLinks(a.sources).length ? el("p", { class: "small" }, "From ", sourceLinks(a.sources), ".") : null));
      if (a.quiz && Array.isArray(a.quiz.options)) out.push(quizBlock(a.quiz));
    } else if (a.kind === "plain") {
      const wide = matchMedia("(min-width: 900px)").matches;
      out.push(el("section", { class: "sec on-night stair", id: "plain", "data-ink": "light" },
        el("h2", { class: "head", text: "Say it simply" }),
        el("p", { class: "steps-stmt" }, splitLines(a.stair || a.simple, wide ? 3 : 4).map((line, i) => {
          const span = el("span", { text: line + " " });
          span.style.setProperty("--i", i);
          return span;
        })),
        el("div", { class: "after" },
          a.stair && a.simple ? el("p", { class: "more" }, rich(a.simple)) : null,
          a.analogy ? el("p", { class: "more" }, rich(a.analogy)) : null)));
    }

    if (!story) out.push(backgroundBlock(a));
    out.push(plate(dayNumber(date) + 2 + arts.indexOf(a)));

    // Reaching the end marks the article read, and the next unread one is already waiting there.
    const up = nextUnread(date, a.id);
    let upNext = null;
    if (up) {
      upNext = el("a", { class: "upnext", href: "#/" + up.date + "/" + up.a.id },
        el("span", { class: "head", text: up.a.headline }),
        el("span", { class: "tease", text: teaser(up.a) }),
        el("span", { class: "small", text: whereOf(up.a) + (up.date !== date ? ". " + midDate(up.date) : "") + "." }),
        el("span", { class: "btn", text: "Keep reading, " + minutes(up.a) + " min" }));
      upNext.addEventListener("click", () => store.set(date, a.id, true));
    }
    out.push(el("footer", { class: "foot end", id: "end", "data-ink": "light" },
      el("div", { class: "top" },
        el("div", { class: "finish" },
          el("h2", { class: up ? "title" : "head", text: up ? "Up next" : "All caught up" }),
          upNext,
          el("p", { class: "streak", role: "status" })),
        el("div", { class: "cols" },
          el("div", null,
            el("h3", { text: "Or go back" }),
            el("a", { class: "next", href: "#/" }, el("span", { class: "what", text: "The feed" })),
            el("a", { class: "next", href: "#/" + date }, el("span", { class: "what", text: "Front page, " + midDate(date) })),
            el("a", { class: "next", href: "#/editions" }, el("span", { class: "what", text: "All editions" }))))),
      el("div"),
      el("div", null, el("p", { class: "wordmark fit", text: "Briefing" }))));
    return out;
  }

  function lines(v) { return (Array.isArray(v) ? v : v ? [v] : []).filter((x) => typeof x === "string" && x.trim()); }

  function pitfalls(a) {
    const list = (Array.isArray(a.pitfalls) ? a.pitfalls : []).filter((p) => p && p.title && p.body);
    if (!list.length) return null;
    return el("div", { class: "reqs pits" },
      el("h3", { class: "title", text: "Where it goes wrong" }),
      el("ul", null, list.map((p) => el("li", null, el("strong", { text: p.title + ". " }), rich(p.body)))));
  }
  function further(a) {
    const list = (Array.isArray(a.further) ? a.further : []).filter((f) => f && safeUrl(f.url) && (f.title || f.publisher));
    if (!list.length) return null;
    return el("div", { class: "reqs more-reading" },
      el("h3", { class: "title", text: "Read further" }),
      el("ul", null, list.map((f) => el("li", null,
        el("a", { href: safeUrl(f.url), target: "_blank", rel: "noopener" }, f.title || f.publisher),
        f.title && f.publisher ? ", " + f.publisher + ". " : ". ",
        f.why ? rich(f.why) : null))));
  }

  /* ---------- type fitted to the measure ---------- */

  function fitAll() {
    app.querySelectorAll(".fit").forEach((node) => {
      const box = node.parentElement;
      const style = getComputedStyle(box);
      const avail = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const lines = node.children.length ? [...node.children] : [node];
      node.style.fontSize = "100px";
      lines.forEach((p) => { p.style.width = "max-content"; });
      const widest = Math.max(...lines.map((p) => p.getBoundingClientRect().width));
      lines.forEach((p) => { p.style.width = ""; });
      let size = (100 * avail) / Math.max(1, widest);
      if (node.classList.contains("poster")) {
        const share = window.innerWidth >= 900 ? 0.42 : 0.5;
        size = Math.min(size, (window.innerHeight * share) / (lines.length * 0.86), 260);
      } else {
        size *= 0.995;
      }
      node.style.fontSize = Math.floor(size) + "px";
    });
  }

  /* ---------- the progress bar and the bar's colour ---------- */

  let dockOn = null;
  let chapters = [];
  let segs = [];
  let plates = [];
  let ticking = false;

  function buildBar() {
    dockOn = null;
    chapters = [...app.querySelectorAll("[data-ink]")];
    plates = [...app.querySelectorAll(".plate img")];
    const barDay = route.view === "day" ? route.date : route.view === "feed" && (index.days || [])[0] ? index.days[0].date : null;
    if (barDay && days[barDay]) {
      // One segment per article, filled once it has been read. The feed shows today's.
      const arts = days[barDay].articles || [];
      segs = [];
      paydown.replaceChildren(...arts.map((a) => {
        const i = el("i");
        i.style.setProperty("--read", store.has(barDay, a.id) ? 1 : 0);
        return i;
      }));
      paydown.hidden = false;
    } else if (route.view === "article") {
      segs = [app];
      paydown.replaceChildren(el("i"));
      paydown.hidden = false;
    } else {
      segs = [];
      paydown.replaceChildren();
      paydown.hidden = true;
    }
    paintBar();
  }

  function paintBar() {
    ticking = false;
    stage(false);
    const doc = document.documentElement;
    const total = Math.max(1, doc.scrollHeight - window.innerHeight);
    const done = Math.min(1, Math.max(0, window.scrollY / total));
    if (route && route.view === "article" && paydown.firstElementChild) {
      paydown.firstElementChild.style.setProperty("--read", done.toFixed(3));
    }
    paydown.setAttribute("aria-valuenow", String(Math.round(done * 100)));
    if (route && route.view === "article" && scrolled && !store.has(route.date, route.id)) {
      const end = document.getElementById("end");
      if (end && end.getBoundingClientRect().top < window.innerHeight * 0.8) {
        store.set(route.date, route.id, true);
        syncRead();
      }
    }
    if (route && route.view === "feed") growFeed();
    let ink = "dark";
    let under = chapters[0];
    chapters.forEach((c) => {
      const r = c.getBoundingClientRect();
      if (r.top <= 50 && r.bottom > 50) { ink = c.dataset.ink; under = c; }
    });
    if (paydown.dataset.ink !== ink) paydown.dataset.ink = ink;
    // The bar takes the ground and ink of the chapter beneath it, changing exactly at the edge.
    if (under && under !== dockOn) {
      dockOn = under;
      let cs = getComputedStyle(under);
      if (/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) && under.firstElementChild) cs = getComputedStyle(under.firstElementChild);
      dock.style.backgroundColor = cs.backgroundColor;
      dock.style.color = cs.color;
    }
    // The prints drift a little against the scroll.
    if (!reduced.matches) {
      const H = window.innerHeight;
      plates.forEach((img) => {
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom < -50 || r.top > H + 50) return;
        const t = Math.min(1, Math.max(0, (H - r.top) / (H + r.height)));
        img.style.transform = "scale(1.14) translateY(" + ((t - 0.5) * -9).toFixed(2) + "%)";
      });
    }
  }

  window.addEventListener("scroll", () => {
    if (window.scrollY > 40) scrolled = true;
    if (!ticking) { ticking = true; requestAnimationFrame(paintBar); }
  }, { passive: true });
  window.addEventListener("resize", () => { fitAll(); paintBar(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitAll(); paintBar(); });

  /* ---------- entrances ---------- */

  // Each part waits just below the fold, hidden only while it is about to be scrolled into view,
  // then rises as it crosses the line. Nothing far down the page is ever hidden.
  let parts = [];
  const PARTS = ".card-h, .card-dek, .card-hook, .card-points li, .card-steps li, .card-num, .card-foot, .card-day p, .card-day .btn, .backup, .brief li, .part, .when-list li, .upnext, .poster span, .hero-sub, .hero .btn, .hero-meta, .art-h1, .dek, .meta, .head, .body, .row, .day-row, .bar li, .run .title, .trace li, .reqs .title, .reqs li, .note, .total, .caption, .slip, .steps-stmt span, .more, blockquote, .who p, .question, .options button, details, figcaption, .matters p, .bg-list > div, .done, .next, .pair .btn, .wordmark";

  function stage(first) {
    if (!parts.length) return;
    const H = window.innerHeight;
    parts.forEach((p) => {
      if (p.state === "done") return;
      const top = p.node.getBoundingClientRect().top;
      if (p.state === "idle") {
        if ((first && top < H * 0.94) || (top >= H && top < H * 1.35)) {
          p.node.classList.add("rise");
          p.state = "armed";
        } else if (top < H) {
          p.state = "done";
        }
      } else if (top < H * 0.94 && !first) {
        p.node.classList.add("in");
        p.state = "done";
      } else if (top > H * 1.7) {
        p.node.classList.remove("rise");
        p.state = "idle";
      }
    });
  }

  function enter(nodes) {
    if (reduced.matches) return;
    nodes.forEach((root) => {
      const chapters = root.matches && root.matches("[data-ink]") ? [root] : [...root.querySelectorAll("[data-ink]")];
      chapters.forEach((chapter) => {
        let within = 0;
        chapter.querySelectorAll(PARTS).forEach((node) => {
          node.style.setProperty("--d", Math.min(within++, 5));
          parts.push({ node, state: "idle" });
        });
      });
    });
  }

  function entrances() {
    parts = [];
    if (reduced.matches) return;
    document.documentElement.classList.add("motion");
    enter([app]);
    stage(true);
    requestAnimationFrame(() => requestAnimationFrame(() => stage(false)));
  }

  /* ---------- search across every edition ---------- */

  function closeSheet() { if (sheet.open) sheet.close(); }
  function openSheet(title, body) {
    sheetTitle.textContent = title;
    sheetBody.replaceChildren(...[body].flat());
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  }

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
        date: day.date, id: a.id, where: whereOf(a), title: a.headline,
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

  function showSearch() {
    const input = el("input", { type: "search", id: "q", placeholder: "Search every edition", autocomplete: "off", enterkeyhint: "search", "aria-label": "Search every edition" });
    const status = el("p", { class: "small", role: "status", text: "Type a word, a company or a term." });
    const list = el("ul", { class: "hits" });
    let run = 0;
    async function search() {
      const terms = input.value.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
      const mine = ++run;
      if (!terms.length) { list.replaceChildren(); status.textContent = "Type a word, a company or a term."; return; }
      const docs = await loadCorpus();
      if (mine !== run) return;
      const hits = docs
        .map((d) => {
          const title = d.title.toLowerCase();
          const body = d.text.toLowerCase();
          if (!terms.every((t) => title.includes(t) || body.includes(t))) return null;
          return { d, score: terms.filter((t) => title.includes(t)).length };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score || (a.d.date < b.d.date ? 1 : -1))
        .slice(0, 40);
      status.textContent = hits.length ? hits.length + (hits.length === 1 ? " result" : " results") : "Nothing found for that. Try one word.";
      list.replaceChildren(...hits.map(({ d }) => {
        const b = el("button", { type: "button" },
          el("span", { class: "small", text: shortDate(d.date) + ", " + d.where + (store.has(d.date, d.id) ? ", read" : "") }),
          el("span", { class: "what", text: d.title }),
          el("span", { class: "snip" }, snippet(d, terms)));
        b.addEventListener("click", () => go("/" + d.date + "/" + d.id));
        return el("li", null, b);
      }));
    }
    input.addEventListener("input", search);
    openSheet("Search", [input, status, list]);
    input.focus();
  }
  navSearch.addEventListener("click", showSearch);
  document.getElementById("sheetClose").addEventListener("click", closeSheet);

  /* ---------- keeping up with new articles ---------- */

  // Coming back to the app picks up anything published since, without disturbing an article being read.
  async function checkForNew() {
    try {
      const before = JSON.stringify(index);
      await loadIndex(true);
      if (JSON.stringify(index) === before) return;
      corpus = null;
      (index.days || []).slice(0, 2).forEach((d) => { delete days[d.date]; });
      if (!route || route.view === "article") return;
      // Deep in the feed, offer the new articles instead of pulling the page out from under a thumb.
      if (route.view === "feed" && window.scrollY > window.innerHeight * 0.5) fresh.hidden = false;
      else show();
    } catch (e) { /* offline: keep what is on screen */ }
  }
  fresh.addEventListener("click", async () => {
    document.documentElement.classList.remove("snap");
    window.scrollTo(0, 0);
    scrolls["/"] = 0;
    await show();
    window.scrollTo(0, 0);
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
