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
