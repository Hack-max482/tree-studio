import { projects } from "./data.js";

if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("@oddbird/popover-polyfill");
}

const YOUTUBE_ID_REGEX =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([A-Za-z0-9_-]{11})/;
const INSTAGRAM_REEL_REGEX =
  /instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)/;

function getYouTubeId(url) {
  if (typeof url !== "string") return null;
  const match = url.match(YOUTUBE_ID_REGEX);
  return match ? match[1] : null;
}

function getInstagramReelUrl(url) {
  if (typeof url !== "string") return null;
  const match = url.match(INSTAGRAM_REEL_REGEX);
  return match ? `https://www.instagram.com/reel/${match[1]}/` : null;
}

let igEmbedPromise = null;
function loadInstagramEmbedScript() {
  if (window.instgrm?.Embeds) {
    return Promise.resolve(window.instgrm);
  }
  if (igEmbedPromise) return igEmbedPromise;
  igEmbedPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.instagram.com/embed.js";
    script.async = true;
    script.onload = () => resolve(window.instgrm);
    script.onerror = () => {
      igEmbedPromise = null;
      reject(new Error("Instagram embed script blocked or unavailable"));
    };
    document.head.appendChild(script);
  });
  return igEmbedPromise;
}

// 1. Sticky header scroll line
const header = document.getElementById("site-header");
function updateHeaderScroll() {
  if (!header) return;
  header.classList.toggle("is-scrolled", window.scrollY > 8);
}
updateHeaderScroll();
window.addEventListener("scroll", updateHeaderScroll, { passive: true });

// 2. Responsive header popover menu (< 900px only)
const menuButton = document.getElementById("menu-toggle");
const siteMenu = document.getElementById("site-menu");
const desktopMedia = window.matchMedia("(min-width: 900px)");

function syncMenuMode() {
  if (!siteMenu || !menuButton) return;
  if (desktopMedia.matches) {
    if (siteMenu.matches(":popover-open")) {
      siteMenu.hidePopover?.();
    }
    siteMenu.removeAttribute("popover");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open menu");
  } else {
    if (!siteMenu.hasAttribute("popover")) {
      siteMenu.setAttribute("popover", "auto");
    }
  }
}

syncMenuMode();
desktopMedia.addEventListener("change", syncMenuMode);

if (siteMenu && menuButton) {
  siteMenu.addEventListener("toggle", (event) => {
    const isOpen = event.newState === "open";
    menuButton.setAttribute("aria-expanded", String(isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
  });

  siteMenu.addEventListener("click", (event) => {
    if (event.target.closest("a") && !desktopMedia.matches) {
      siteMenu.hidePopover?.();
    }
  });
}

// 3. Work grid rendering & category filters
const workGrid = document.getElementById("work-grid");
const workStatus = document.getElementById("work-status");
const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));
let activeFilter = "all";

function formatCategory(category) {
  if (category === "brand") return "Brand";
  if (category === "music") return "Music";
  return category;
}

function resolveAssetUrl(path) {
  if (typeof path !== "string") return "";
  if (/^https?:\/\//i.test(path)) return path;
  const base = import.meta.env.BASE_URL || "/";
  return `${base}${path.replace(/^\/+/, "")}`;
}

function renderProjects(filter) {
  if (!workGrid) return;
  activeFilter = filter;
  const filtered =
    filter === "all"
      ? projects
      : projects.filter((project) => project.category === filter);

  const fragment = document.createDocumentFragment();
  for (const project of filtered) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "work-card";
    const categoryLabel = formatCategory(project.category);
    card.setAttribute(
      "aria-label",
      `Play ${project.title}, ${categoryLabel} video, ${project.length}`
    );

    const thumb = document.createElement("span");
    thumb.className = "work-thumb";

    const img = document.createElement("img");
    img.src = resolveAssetUrl(project.thumbnail);
    img.alt = "";
    img.width = 540;
    img.height = 960;
    img.loading = "lazy";
    img.decoding = "async";

    const playBadge = document.createElement("span");
    playBadge.className = "play-badge";
    playBadge.setAttribute("aria-hidden", "true");
    playBadge.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5.5v13l10.5-6.5L8 5.5Z"/></svg>';

    thumb.append(img, playBadge);

    const info = document.createElement("span");
    info.className = "work-info";

    const title = document.createElement("span");
    title.className = "work-title";
    title.textContent = project.title;

    const meta = document.createElement("span");
    meta.className = "work-meta";
    const catSpan = document.createElement("span");
    catSpan.textContent = categoryLabel;
    const dotSpan = document.createElement("span");
    dotSpan.setAttribute("aria-hidden", "true");
    dotSpan.textContent = "·";
    const lenSpan = document.createElement("span");
    lenSpan.textContent = project.length;
    meta.append(catSpan, dotSpan, lenSpan);

    info.append(title, meta);
    card.append(thumb, info);

    card.addEventListener("click", () => openVideoModal(project));
    fragment.appendChild(card);
  }

  workGrid.replaceChildren(fragment);
  if (workStatus) {
    workStatus.textContent = `Showing ${filtered.length} ${filtered.length === 1 ? "video" : "videos"}`;
  }
}

for (const btn of filterButtons) {
  btn.addEventListener("click", () => {
    const nextFilter = btn.dataset.filter || "all";
    if (nextFilter === activeFilter) return;
    for (const button of filterButtons) {
      button.setAttribute("aria-pressed", String(button === btn));
    }
    renderProjects(nextFilter);
  });
}

renderProjects("all");

// 4. Video Player Modal Dialog
const videoDialog = document.getElementById("video-dialog");
const playerTitle = document.getElementById("player-title");
const playerStage = document.getElementById("player-stage");
const playerClose = document.getElementById("player-close");

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.("overlay", "auto")) && canTransitionDisplay();
}

async function closeVideoModal() {
  if (!videoDialog || !videoDialog.open) return;
  if (!supportsTopLayerExit()) {
    videoDialog.setAttribute("data-closing", "");
    const animations = videoDialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!videoDialog.hasAttribute("data-closing")) return;
    videoDialog.removeAttribute("data-closing");
  }
  videoDialog.close();
}

function openVideoModal(project) {
  if (!videoDialog || !playerStage || !playerTitle) return;
  videoDialog.removeAttribute("data-closing");
  playerStage.classList.remove("is-instagram");
  playerTitle.textContent = project.title;

  const videoId = getYouTubeId(project.youtube);
  const igUrl = !videoId
    ? getInstagramReelUrl(project.instagram || project.youtube)
    : null;

  if (videoId) {
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0`;
    iframe.title = `${project.title} — YouTube video player`;
    iframe.allow =
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    playerStage.replaceChildren(iframe);
  } else if (igUrl) {
    playerStage.classList.add("is-instagram");
    const wrap = document.createElement("div");
    wrap.className = "player-ig-wrap";

    const blockquote = document.createElement("blockquote");
    blockquote.className = "instagram-media";
    blockquote.setAttribute(
      "data-instgrm-permalink",
      `${igUrl}?utm_source=ig_embed&utm_campaign=loading`
    );
    blockquote.setAttribute("data-instgrm-version", "14");

    const statusNote = document.createElement("p");
    statusNote.className = "player-ig-note";
    statusNote.textContent = "Loading Instagram Reel…";
    blockquote.appendChild(statusNote);

    const fallbackLink = document.createElement("a");
    fallbackLink.className = "btn btn-marigold";
    fallbackLink.href = igUrl;
    fallbackLink.target = "_blank";
    fallbackLink.rel = "noopener noreferrer";
    fallbackLink.textContent = "Watch Reel on Instagram";

    wrap.append(blockquote, fallbackLink);
    playerStage.replaceChildren(wrap);

    loadInstagramEmbedScript()
      .then((instgrm) => {
        instgrm?.Embeds?.process(playerStage);
      })
      .catch(() => {
        statusNote.textContent =
          "Preview could not load here — open the Reel directly on Instagram:";
      });
  } else {
    const empty = document.createElement("div");
    empty.className = "player-empty";
    const msg = document.createElement("p");
    msg.textContent = "Video coming soon";
    empty.appendChild(msg);
    playerStage.replaceChildren(empty);
  }

  videoDialog.showModal();
}

if (playerClose && videoDialog && playerStage) {
  playerClose.addEventListener("click", () => {
    closeVideoModal();
  });

  videoDialog.addEventListener("cancel", (event) => {
    if (!supportsTopLayerExit() && event.cancelable) {
      event.preventDefault();
      closeVideoModal();
    }
  });

  videoDialog.addEventListener("close", () => {
    playerStage.replaceChildren();
    playerStage.classList.remove("is-instagram");
    videoDialog.removeAttribute("data-closing");
  });

  // Fallback light-dismiss for browsers without closedby="any" (e.g., Safari)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const playerShell = videoDialog.querySelector(".player-shell") || videoDialog;
    const outside = (e) => {
      const rect = playerShell.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    videoDialog.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e);
    });
    videoDialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e)) {
        closeVideoModal();
      }
      pressedOutside = false;
    });
  }
}

// 5. FAQ Questions (aria-expanded + hidden="until-found")
const faqButtons = Array.from(document.querySelectorAll(".faq-trigger"));

for (const button of faqButtons) {
  const panelId = button.getAttribute("aria-controls");
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) continue;

  button.addEventListener("click", () => {
    const isExpanded = button.getAttribute("aria-expanded") === "true";
    const nextExpanded = !isExpanded;
    button.setAttribute("aria-expanded", String(nextExpanded));
    panel.hidden = nextExpanded ? false : "until-found";
  });

  panel.addEventListener("beforematch", () => {
    button.setAttribute("aria-expanded", "true");
    panel.hidden = false;
  });
}

// 6. Placeholder link guard for relative [INSTAGRAM URL] until real link is added
const instagramLink = document.getElementById("instagram-link");
const contactStatus = document.getElementById("contact-status");
if (instagramLink) {
  instagramLink.addEventListener("click", (event) => {
    const rawHref = instagramLink.getAttribute("href") || "";
    if (rawHref.includes("[INSTAGRAM URL]")) {
      event.preventDefault();
      if (contactStatus) {
        contactStatus.hidden = false;
        contactStatus.textContent = "Instagram link coming soon ([INSTAGRAM URL] placeholder).";
      }
    }
  });
}

// 7. Footer current year
const yearEl = document.getElementById("current-year");
if (yearEl) {
  yearEl.textContent = String(new Date().getFullYear());
}

// 8. One-shot section fade-up (content stays visible if JS fails or reduced motion is enabled)
const revealSections = Array.from(document.querySelectorAll(".reveal"));
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!prefersReducedMotion && "IntersectionObserver" in window && revealSections.length > 0) {
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const toObserve = [];

  for (const section of revealSections) {
    const rect = section.getBoundingClientRect();
    if (rect.top < vh * 0.92) {
      section.classList.add("reveal-visible");
    } else {
      section.classList.add("reveal-pending", "reveal-ready");
      toObserve.push(section);
    }
  }

  if (toObserve.length > 0) {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.remove("reveal-pending");
            entry.target.classList.add("reveal-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );

    for (const section of toObserve) {
      revealObserver.observe(section);
    }
  }
}

// 9. Continuous full-page scroll-driven film reel emerging from Hero down to Contact
const mainContentEl = document.getElementById("main-content");
const reelRibbon = document.getElementById("film-reel-ribbon");
const heroFrameEl = document.querySelector(".hero-frame");
const SVG_NS = "http://www.w3.org/2000/svg";

let lastReelWidth = 0;
let lastReelHeight = 0;

function createSvgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function buildFilmReel() {
  if (!mainContentEl || !reelRibbon || !heroFrameEl) return;

  const w = mainContentEl.clientWidth;
  const h = mainContentEl.scrollHeight;
  if (w <= 0 || h <= 0) return;

  const mainRect = mainContentEl.getBoundingClientRect();
  const heroRect = heroFrameEl.getBoundingClientRect();

  // Anchor at the exact bottom center where the film strip exits hero.webp
  const startX = heroRect.left - mainRect.left + heroRect.width * 0.5025;
  const startY = Math.max(0, heroRect.bottom - mainRect.top - 2);
  const endY = h + 16;

  if (Math.abs(w - lastReelWidth) < 4 && Math.abs(h - lastReelHeight) < 16) {
    return;
  }
  lastReelWidth = w;
  lastReelHeight = h;

  const isDesktop = w >= 900;
  const stripWidth = isDesktop ? 44 : 30;
  const innerWidth = isDesktop ? 26 : 18;
  const perfWidth = isDesktop ? 36 : 25;

  // Build smooth winding cubic-bezier S-curve from Hero phone down to Contact
  const leftAnchor = isDesktop ? Math.max(84, w * 0.14) : Math.max(38, w * 0.16);
  const rightAnchor = isDesktop ? Math.min(w - 84, w * 0.86) : Math.min(w - 38, w * 0.84);
  const midX = w * 0.5;
  const segH = isDesktop ? 360 : 320;

  let d = `M ${startX.toFixed(1)} ${startY.toFixed(1)}`;
  let curX = startX;
  let curY = startY;

  // First gentle transition curve from bottom of hero phone
  const firstDrop = Math.min(180, (endY - curY) * 0.25);
  const firstTargetX = isDesktop ? rightAnchor : midX + (w * 0.22);
  d += ` C ${curX.toFixed(1)} ${(curY + firstDrop * 0.65).toFixed(1)}, ${firstTargetX.toFixed(1)} ${(curY + firstDrop * 0.35).toFixed(1)}, ${firstTargetX.toFixed(1)} ${(curY + firstDrop).toFixed(1)}`;
  curX = firstTargetX;
  curY += firstDrop;

  let goLeft = true;
  while (curY < endY) {
    const nextY = Math.min(endY, curY + segH);
    const span = nextY - curY;
    const targetX = nextY >= endY ? midX : goLeft ? leftAnchor : rightAnchor;
    const c1y = curY + span * 0.45;
    const c2y = curY + span * 0.55;
    d += ` C ${curX.toFixed(1)} ${c1y.toFixed(1)}, ${targetX.toFixed(1)} ${c2y.toFixed(1)}, ${targetX.toFixed(1)} ${nextY.toFixed(1)}`;
    curX = targetX;
    curY = nextY;
    goLeft = !goLeft;
  }

  const svg = createSvgEl("svg", {
    class: "film-reel-svg",
    viewBox: `0 0 ${w} ${h}`,
    width: w,
    height: h,
    preserveAspectRatio: "none",
  });

  // Reusable illustrated frame symbols matching the reference video (storyboard -> color scenes)
  const defs = createSvgEl("defs", {});
  const cellW = isDesktop ? 24 : 16;
  const cellH = isDesktop ? 32 : 22;

  const symSketch = createSvgEl("symbol", { id: "reel-sketch", viewBox: "0 0 24 32" });
  symSketch.append(
    createSvgEl("rect", { x: 0, y: 0, width: 24, height: 32, rx: 2, fill: "#FFF8EC" }),
    createSvgEl("path", { d: "M2 23 Q9 18 15 21 T22 19", fill: "none", stroke: "#55645A", "stroke-width": 1.6 }),
    createSvgEl("circle", { cx: 17, cy: 9, r: 3.5, fill: "none", stroke: "#1F4D36", "stroke-width": 1.4 }),
    createSvgEl("path", { d: "M6 20 L6 12 Q8 10 10 12 L10 20", fill: "none", stroke: "#1E2A22", "stroke-width": 1.4 })
  );

  const symLandscape = createSvgEl("symbol", { id: "reel-scene", viewBox: "0 0 24 32" });
  symLandscape.append(
    createSvgEl("rect", { x: 0, y: 0, width: 24, height: 32, rx: 2, fill: "#EEF4E6" }),
    createSvgEl("circle", { cx: 17, cy: 9, r: 4.5, fill: "#F2A31B" }),
    createSvgEl("path", { d: "M0 20 Q8 15 16 19 T24 17 L24 32 L0 32 Z", fill: "#9AC092" }),
    createSvgEl("path", { d: "M0 24 Q10 21 18 24 T24 23 L24 32 L0 32 Z", fill: "#1F4D36" })
  );

  const symMusic = createSvgEl("symbol", { id: "reel-music", viewBox: "0 0 24 32" });
  symMusic.append(
    createSvgEl("rect", { x: 0, y: 0, width: 24, height: 32, rx: 2, fill: "#1F4D36" }),
    createSvgEl("circle", { cx: 12, cy: 12, r: 5.5, fill: "#FFF8EC", opacity: 0.9 }),
    createSvgEl("path", { d: "M0 23 Q12 18 24 23 L24 32 L0 32 Z", fill: "#143323" }),
    createSvgEl("circle", { cx: 16, cy: 19, r: 2.2, fill: "#F2A31B" })
  );

  defs.append(symSketch, symLandscape, symMusic);
  svg.appendChild(defs);

  // Film strip body + sprockets + inner dark track
  const outerRibbon = createSvgEl("path", {
    d,
    fill: "none",
    stroke: "#1E2A22",
    "stroke-width": stripWidth,
    "stroke-linejoin": "round",
  });
  const perfs = createSvgEl("path", {
    d,
    class: "film-reel-perfs",
    fill: "none",
    stroke: "#FFF8EC",
    "stroke-width": perfWidth,
    "stroke-dasharray": "4 8",
    "stroke-linejoin": "round",
  });
  const innerTrack = createSvgEl("path", {
    d,
    fill: "none",
    stroke: "#1F4D36",
    "stroke-width": innerWidth,
    "stroke-linejoin": "round",
  });

  svg.append(outerRibbon, perfs, innerTrack);

  // Place rotated miniature illustrated cells along the exact curve tangent
  const framesGroup = createSvgEl("g", { class: "film-reel-frames" });
  const totalLen = outerRibbon.getTotalLength();
  const spacing = isDesktop ? 44 : 32;
  const step = spacing;

  for (let dist = 24; dist < totalLen - 20; dist += step) {
    const p1 = outerRibbon.getPointAtLength(Math.max(0, dist - 2));
    const p2 = outerRibbon.getPointAtLength(Math.min(totalLen, dist + 2));
    const angle = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI - 90;
    const progress = dist / totalLen;

    let symId = "#reel-sketch";
    if (progress > 0.25 && progress <= 0.65) {
      symId = Math.floor(dist / step) % 2 === 0 ? "#reel-scene" : "#reel-sketch";
    } else if (progress > 0.65) {
      symId = Math.floor(dist / step) % 3 === 0 ? "#reel-music" : "#reel-scene";
    }

    const useEl = createSvgEl("use", {
      href: symId,
      x: (-cellW / 2).toFixed(1),
      y: (-cellH / 2).toFixed(1),
      width: cellW,
      height: cellH,
      transform: `translate(${p1.x.toFixed(1)} ${p1.y.toFixed(1)}) rotate(${angle.toFixed(1)})`,
    });
    framesGroup.appendChild(useEl);
  }

  svg.appendChild(framesGroup);
  reelRibbon.replaceChildren(svg);

  // Set starting unroll threshold so the hero-to-services reel start is visible at y=0
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const initialStart = Math.min(0.38, Math.max(0.16, (vh * 0.96) / h));
  reelRibbon.style.setProperty("--reel-start", `${(initialStart * 100).toFixed(1)}%`);
}

buildFilmReel();

if (mainContentEl && "ResizeObserver" in window) {
  let resizeTimer = null;
  const reelObserver = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(buildFilmReel, 80);
  });
  reelObserver.observe(mainContentEl);
}

// Fallback scroll sync for browsers without native CSS scroll-driven animations
const supportsScrollTimeline =
  typeof CSS !== "undefined" &&
  CSS.supports?.("(animation-timeline: scroll()) and (animation-range: 0% 100%)");

if (reelRibbon && !prefersReducedMotion && !supportsScrollTimeline) {
  let ticking = false;
  const syncReelScroll = () => {
    ticking = false;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    reelRibbon.style.setProperty("--reel-progress", progress.toFixed(4));
    const perfsPath = reelRibbon.querySelector(".film-reel-perfs");
    if (perfsPath) {
      perfsPath.style.strokeDashoffset = String((-progress * 180).toFixed(1));
    }
  };
  syncReelScroll();
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(syncReelScroll);
      }
    },
    { passive: true }
  );
}

