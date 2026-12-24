import { content } from "./content.js";
import { CATEGORIES, MONEY, GROUPS, loadShots } from "./categories.js";
import raw from "./shots.json";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const app = $("#app");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const BTC_LOGO = `<svg class="dot" viewBox="0 0 64 64" aria-hidden="true"><path fill="#f7931a" d="M63.04 39.741c-4.274 17.143-21.638 27.575-38.783 23.301C7.12 58.768-3.313 41.404.962 24.262 5.234 7.117 22.597-3.317 39.737.957c17.144 4.274 27.576 21.64 23.302 38.784z"/><path fill="#fff" d="M46.11 27.441c.636-4.258-2.606-6.547-7.039-8.074l1.438-5.768-3.512-.875-1.4 5.616c-.922-.23-1.87-.447-2.812-.662l1.41-5.653-3.509-.875-1.439 5.766c-.764-.174-1.514-.346-2.242-.527l.004-.018-4.842-1.209-.934 3.75s2.605.597 2.55.634c1.422.355 1.68 1.296 1.636 2.042l-1.638 6.571c.098.025.225.061.365.117l-.37-.092-2.297 9.205c-.174.432-.615 1.08-1.609.834.035.051-2.552-.637-2.552-.637l-1.743 4.02 4.57 1.139c.85.213 1.683.436 2.502.646l-1.453 5.835 3.507.875 1.44-5.772c.957.26 1.887.5 2.797.726L27.504 50.8l3.511.875 1.453-5.823c5.987 1.133 10.49.676 12.383-4.738 1.527-4.36-.075-6.875-3.225-8.516 2.294-.531 4.022-2.04 4.483-5.157zM38.087 38.69c-1.086 4.36-8.426 2.004-10.807 1.412l1.928-7.729c2.38.594 10.011 1.77 8.88 6.317zm1.085-11.312c-.99 3.966-7.1 1.951-9.083 1.457l1.748-7.01c1.983.494 8.367 1.416 7.335 5.553z"/></svg>`;

const shots = loadShots(raw);
// The shots in the grid on the current page: all of them on the index, the rest elsewhere.
let pool = [];

// Film grain: one random tile, shifted around by CSS.
function paintNoise() {
  const size = 160;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  $(".noise").style.backgroundImage = `url(${canvas.toDataURL()})`;
}

/* ---------- Index & filtering ---------- */

const FILTERS = [...CATEGORIES, ...MONEY];
const selected = new Set();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const inGroup = (picks, list) => [...picks].filter((p) => list.includes(p));

// Categories match if any picked one fits (OR); Bitcoin/Fiat narrows that down (AND).
function matches(shot, picks = selected) {
  const cats = inGroup(picks, CATEGORIES);
  const money = inGroup(picks, MONEY);
  return (
    (!cats.length || shot.categories.some((c) => cats.includes(c))) &&
    (!money.length || money.includes(shot.money))
  );
}

// What a chip would show on its own, alongside picks of the other kind.
function countFor(option) {
  const list = MONEY.includes(option) ? MONEY : CATEGORIES;
  const picks = new Set([...selected].filter((p) => !list.includes(p)));
  picks.add(option);
  return pool.filter((s) => matches(s, picks)).length;
}

function renderChips() {
  const chip = (label, count, pressed, value) =>
    `<button class="chip" data-value="${esc(value)}" aria-pressed="${pressed}" ${count ? "" : "disabled"}>${esc(label)}<sup>${count}</sup></button>`;
  $(".chips").innerHTML =
    chip("All", pool.length, selected.size === 0, "") +
    FILTERS.map((f) => chip(f, countFor(f), selected.has(f), f)).join("");
}

function applyFilter() {
  const visible = new Set(pool.filter((s) => matches(s)).map((s) => s.id));
  $$(".grid .item").forEach((li) => (li.hidden = !visible.has(li.dataset.id)));
  $(".empty").hidden = visible.size > 0;
  const groups = GROUPS.filter((g) => selected.has(g.name));
  $(".group-links").innerHTML = groups
    .map((g) => `<a href="/${g.slug}">See ${esc(g.name)} as one page →</a>`)
    .join("");
  renderChips();
  writeUrl();
}

function toggle(value) {
  if (!value) selected.clear();
  else selected.has(value) ? selected.delete(value) : selected.add(value);
  if (document.startViewTransition && !reducedMotion.matches) {
    document.startViewTransition(applyFilter);
  } else {
    applyFilter();
  }
}

// Filters live in the URL, e.g. ?filter=logos,bitcoin, so a view can be shared.
// Other pages keep their own URL and reuse the filters picked on the index.
function writeUrl() {
  if (location.pathname !== "/") return;
  const query = [...selected].map(slug).join(",");
  const url = (query ? `/?filter=${query}` : "/") + location.hash;
  history.replaceState(history.state, "", url);
}

function readUrl() {
  selected.clear();
  const wanted = (new URLSearchParams(location.search).get("filter") || "").split(",");
  FILTERS.filter((f) => wanted.includes(slug(f))).forEach((f) => selected.add(f));
}

const wholeGroup = (shot) => GROUPS.find((g) => g.whole && shot.categories.includes(g.name));

function shotHref(s) {
  const group = wholeGroup(s);
  return group ? `/${group.slug}` : `/${s.path}`;
}

function card(s) {
  return `
    <li class="item" data-id="${s.id}" style="view-transition-name: shot-${s.id}">
      <a class="card" href="${esc(shotHref(s))}" aria-label="${esc(s.title)}">
        <img src="/${s.thumbs[0].src}" srcset="${s.thumbs.map((t) => `/${t.src} ${t.width}w`).join(", ")}"
          sizes="(max-width: 700px) 100vw, min(50vw, 680px)" alt="" loading="lazy" decoding="async" />
      </a>
    </li>`;
}

function workSection(list, extraClass = "") {
  pool = list;
  return `
    <section id="work" class="wrap ${extraClass}">
      <div class="filters">
        <div class="chips" role="group" aria-label="Filter work"></div>
        <p class="group-links"></p>
      </div>
      <ul class="grid">${list.map(card).join("")}</ul>
      <p class="empty" hidden>Nothing matches these filters.</p>
    </section>`;
}

function contactSection() {
  return `
    <section id="contact" class="about wrap">
      <h2>${esc(content.contactHeading)}</h2>
      <ul class="links">
        ${content.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a></li>`).join("")}
      </ul>
    </section>`;
}

function bindWork() {
  $(".chips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (b) toggle(b.dataset.value);
  });
  applyFilter();
}

// The rest of the work below a project page, so it can be browsed without going back.
function moreWork(exclude) {
  return workSection(shots.filter((s) => !exclude.includes(s)), "more-work");
}

function renderIndex() {
  document.title = `${content.name} PoW`;
  const { before, struck, after } = content.headline;
  app.innerHTML = `
    <section class="hero wrap">
      <h1>${esc(before)} <s>${esc(struck)}</s> <span class="nowrap">${esc(after)}${BTC_LOGO}</span></h1>
      <p class="subline">${esc(content.subline)}</p>
    </section>
    ${workSection(shots)}
    ${contactSection()}`;
  readUrl();
  bindWork();
}

/* ---------- Shot & group pages ---------- */

// The page's first image is above the fold: it loads straight away, the rest on scroll.
function renderBlocks(shot, first = false) {
  return shot.blocks
    .map((b, i) => {
      if (b.type === "text") return `<div class="text">${b.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
      if (b.type === "video") return `<video src="/${b.src}" autoplay muted loop playsinline></video>`;
      const size = b.width ? `width="${b.width}" height="${b.height}"` : "";
      const load = first && i === shot.blocks.findIndex((x) => x.type !== "text") ? 'fetchpriority="high"' : 'loading="lazy"';
      return `<img src="/${b.src}" alt="${i === 0 ? esc(shot.title) : ""}" ${size} ${load} decoding="async" />`;
    })
    .join("");
}

function yearSpan(list) {
  const years = list.map((s) => Number(s.year)).filter(Boolean);
  const [from, to] = [Math.min(...years), Math.max(...years)];
  return from === to ? `${from}` : `${from}–${to}`;
}

const siteName = (url) => {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return host === "x.com" || host === "twitter.com" ? "Twitter" : host;
};

function renderShot(shot) {
  if (!shot) return renderNotFound();
  const whole = wholeGroup(shot);
  if (whole) {
    history.replaceState(history.state, "", `/${whole.slug}`);
    return renderGroup(whole);
  }
  document.title = `${shot.title} — ${content.name}`;
  const groups = GROUPS.filter((g) => shot.categories.includes(g.name));
  app.innerHTML = `
    <article class="page wrap">
      <header class="page-head">
        <h1>${esc(shot.title)}</h1>
        <p class="meta">
          ${[esc(shot.categories.join(", ")), shot.money, shot.year].filter(Boolean).join(" · ")}${shot.site ? " ·" : ""}
          ${shot.site ? `<a href="${esc(shot.site)}" target="_blank" rel="noopener">${esc(siteName(shot.site))} ↗</a>` : ""}
        </p>
        ${groups
          .map((g) => {
            const n = shots.filter((s) => s.categories.includes(g.name)).length;
            return `<p class="meta"><a href="/${g.slug}">Part of ${esc(g.name)} — see all ${n} shots →</a></p>`;
          })
          .join("")}
      </header>
      <div class="blocks">${renderBlocks(shot, true)}</div>
    </article>
    ${moreWork([shot])}
    ${contactSection()}`;
  bindWork();
}

function renderGroup(group) {
  const members = shots.filter((s) => s.categories.includes(group.name));
  document.title = `${group.name} — ${content.name}`;
  app.innerHTML = `
    <article class="page wrap">
      <header class="page-head">
        <h1>${esc(group.name)}</h1>
        <p class="meta">${members.length} shots · ${yearSpan(members)}${
          group.site
            ? ` · <a href="${esc(group.site)}" target="_blank" rel="noopener">${esc(siteName(group.site))} ↗</a>`
            : ""
        }</p>
      </header>
      ${members
        .map(
          (s, i) => `
        <section class="group-shot">
          <h2>${group.whole ? esc(s.title) : `<a href="/${esc(s.path)}">${esc(s.title)}</a>`}</h2>
          <div class="blocks">${renderBlocks(s, i === 0)}</div>
        </section>`,
        )
        .join("")}
    </article>
    ${moreWork(members)}
    ${contactSection()}`;
  bindWork();
}

function renderNotFound() {
  document.title = `Not found — ${content.name}`;
  app.innerHTML = `
    <article class="page wrap">
      <header class="page-head not-found">
        <h1>${esc(content.notFound.heading)}</h1>
        <p>${esc(content.notFound.body)}</p>
      </header>
    </article>
    ${contactSection()}`;
}

/* ---------- Scroll reveal ---------- */

// Cards fade and rise in as they enter the viewport, once each.
const revealer =
  "IntersectionObserver" in window && !reducedMotion.matches
    ? new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (!e.isIntersecting) return;
            e.target.classList.add("in");
            revealer.unobserve(e.target);
          }),
        { rootMargin: "0px 0px -10% 0px" },
      )
    : null;

function revealOnScroll() {
  if (!revealer) return;
  revealer.disconnect();
  $$(".grid .item").forEach((li) => {
    li.classList.add("reveal");
    revealer.observe(li);
  });
}

/* ---------- Routing ---------- */

let cameFromIndex = false;

function route() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const group = GROUPS.find((g) => path === `/${g.slug}`);
  // Old Dribbble-style links, /shots/<id>-<title>, move to the short path.
  const legacy = path.match(/^\/shots\/([^/]+)$/);
  const shot = legacy
    ? shots.find((s) => s.slug === decodeURIComponent(legacy[1]))
    : shots.find((s) => `/${s.path}` === path);
  if (legacy && shot) history.replaceState(history.state, "", `/${shot.path}`);
  document.body.classList.toggle("sub-page", path !== "/");
  if (path === "/") renderIndex();
  else if (group) renderGroup(group);
  else if (shot) renderShot(shot);
  else renderNotFound();
  revealOnScroll();
}

function scrollToHashOr(top) {
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) target.scrollIntoView({ behavior: "instant" });
  else scrollTo({ top, behavior: "instant" });
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (!a || a.target || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (a.hasAttribute("data-top")) {
    e.preventDefault();
    scrollTo({ top: 0 });
    return;
  }
  const url = new URL(a.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  // Going back to the index we came from restores its filters and scroll position.
  if (a.hasAttribute("data-back") && cameFromIndex) {
    history.back();
    return;
  }
  if (url.pathname === location.pathname && url.hash) {
    history.replaceState(history.state, "", location.pathname + location.search + url.hash);
    document.getElementById(url.hash.slice(1))?.scrollIntoView();
    return;
  }
  cameFromIndex = location.pathname === "/";
  history.replaceState({ ...history.state, scroll: scrollY }, "");
  history.pushState({}, "", url.pathname + url.search + url.hash);
  route();
  scrollToHashOr(0);
});

addEventListener("popstate", (e) => {
  cameFromIndex = false;
  route();
  scrollToHashOr(e.state?.scroll ?? 0);
});

$$("[data-name]").forEach((n) => (n.textContent = content.name));
$("[data-year]").textContent = new Date().getFullYear();
history.scrollRestoration = "manual";
paintNoise();
route();
scrollToHashOr(0);
