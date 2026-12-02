const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ── Header elevation ── */
function setHeaderElevation() {
  const header = $("[data-elevate]");
  if (!header) return;
  header.classList.toggle("is-elevated", window.scrollY > 8);
}

/* ── Hero title fit ── */
function fitHeroTitleToSubtitle() {
  const hero = $(".hero");
  if (!hero) return;
  const title = $(".title", hero);
  const subtitle = $(".subtitle", hero);
  if (!title || !subtitle) return;
  title.style.fontSize = "";
  const targetWidth = subtitle.getBoundingClientRect().width;
  if (!Number.isFinite(targetWidth) || targetWidth <= 0) return;
  const computed = window.getComputedStyle(title);
  const baseFontPx = Number.parseFloat(computed.fontSize) || 72;
  const minPx = 64, maxPx = 240;
  let lo = minPx, hi = maxPx;
  let best = Math.min(maxPx, Math.max(minPx, baseFontPx));
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    title.style.fontSize = `${mid}px`;
    const w = title.getBoundingClientRect().width;
    if (!Number.isFinite(w) || w <= 0) break;
    best = mid;
    if (w < targetWidth) lo = mid; else hi = mid;
  }
  title.style.fontSize = `${best}px`;
}

/* ── Forms ── */
async function submitNewsletterForm(form, hintEl, { onSuccess, source } = {}) {
  const data = new FormData(form);
  const email = String(data.get("email") || "").trim();
  const consent = Boolean(data.get("consent"));
  if (!email) {
    if (hintEl) hintEl.textContent = "Ajoute un email pour t’inscrire.";
    return false;
  }
  if (!consent) {
    if (hintEl) hintEl.textContent = "Merci de cocher le consentement.";
    return false;
  }

  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
  if (hintEl) hintEl.textContent = "Inscription en cours…";

  try {
    const res = await fetch("/api/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        consent: true,
        source: source || form.id || "soundletter",
      }),
    });
    let payload = {};
    try {
      payload = await res.json();
    } catch {
      /* ignore */
    }
    if (!res.ok || !payload.ok) {
      if (hintEl) {
        hintEl.textContent =
          payload.message || "Impossible de t’inscrire pour le moment.";
      }
      return false;
    }
    if (hintEl) {
      hintEl.textContent = payload.alreadySubscribed
        ? "Tu es déjà inscrit·e à la Soundletter."
        : "Merci ! Tu es inscrit·e à la Soundletter.";
    }
    form.reset();
    if (onSuccess) onSuccess();
    return true;
  } catch {
    if (hintEl) hintEl.textContent = "Impossible de joindre le serveur.";
    return false;
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

function wireForms() {
  const contactForm = $("#contactForm");
  const contactHint = $("#contactHint");
  if (contactForm && contactHint) {
    contactForm.addEventListener("submit", (e) => {
      e.preventDefault();
      contactHint.textContent =
        "Formulaire en mode maquette (aucun envoi). Branche-le à un service (Formspree, EmailJS…).";
    });
  }
  const newsletterForm = $("#newsletterForm");
  const newsletterHint = $("#newsletterHint");
  if (newsletterForm && newsletterHint) {
    newsletterForm.addEventListener("submit", (e) => {
      e.preventDefault();
      submitNewsletterForm(newsletterForm, newsletterHint, {
        source: "soundletter-page",
      });
    });
  }
}

const COOKIE_CONSENT_KEY = "niels_cookie_consent_v2";
const COOKIE_CONSENT_LEGACY_KEY = "niels_cookie_consent_v1";
const NEWSLETTER_POPUP_KEY = "niels_newsletter_popup_v1";

function defaultCookieConsent() {
  return {
    version: 2,
    necessary: true,
    analytics: false,
    marketing: false,
    decided: false,
    at: null,
  };
}

function readCookieConsent() {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.version === 2) {
        return {
          ...defaultCookieConsent(),
          ...parsed,
          necessary: true,
          decided: Boolean(parsed.decided),
        };
      }
    }
  } catch {
    /* ignore */
  }
  return defaultCookieConsent();
}

function writeCookieConsent(partial) {
  const next = {
    ...defaultCookieConsent(),
    ...readCookieConsent(),
    ...partial,
    necessary: true,
    version: 2,
    at: new Date().toISOString(),
  };
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(next));
    localStorage.removeItem(COOKIE_CONSENT_LEGACY_KEY);
  } catch {
    /* stockage indisponible */
  }
  window.NielsConsent = {
    ...(window.NielsConsent || {}),
    get: () => readCookieConsent(),
    has: (category) => {
      const c = readCookieConsent();
      if (category === "necessary") return true;
      return Boolean(c.decided && c[category]);
    },
  };
  window.dispatchEvent(new CustomEvent("niels:consent", { detail: next }));
  return next;
}

function readNewsletterPopupState() {
  try {
    const raw = localStorage.getItem(NEWSLETTER_POPUP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeNewsletterPopupState(patch) {
  const next = { ...readNewsletterPopupState(), ...patch, at: new Date().toISOString() };
  try {
    localStorage.setItem(NEWSLETTER_POPUP_KEY, JSON.stringify(next));
  } catch {
    /* stockage indisponible */
  }
}

function ensureCookieConsentUi() {
  let root = $("#cookieConsentRoot");
  if (root) return root;

  root = document.createElement("div");
  root.id = "cookieConsentRoot";
  root.innerHTML = `
    <div class="cookie-banner" id="cookieBanner" role="dialog" aria-modal="true" aria-labelledby="cookieBannerTitle" aria-describedby="cookieBannerDesc" hidden>
      <div class="cookie-banner__inner container">
        <div class="cookie-banner__copy">
          <p class="cookie-banner__title" id="cookieBannerTitle">Votre vie privée</p>
          <p class="cookie-banner__text" id="cookieBannerDesc">
            Nous utilisons des cookies nécessaires au fonctionnement du site, et — uniquement avec votre accord —
            des cookies de mesure d’audience et de marketing.
            <a class="cookie-banner__link" href="/cookies">Politique de cookies</a>
          </p>
        </div>
        <div class="cookie-banner__actions">
          <button type="button" class="btn btn--ghost btn--ghostLight" id="cookieRejectBtn">Tout refuser</button>
          <button type="button" class="btn btn--secondary" id="cookieCustomizeBtn">Personnaliser</button>
          <button type="button" class="btn btn--primary" id="cookieAcceptBtn">Tout accepter</button>
        </div>
      </div>
    </div>

    <div class="cookie-prefs" id="cookiePrefs" role="dialog" aria-modal="true" aria-labelledby="cookiePrefsTitle" hidden>
      <div class="cookie-prefs__backdrop" data-cookie-prefs-close aria-hidden="true"></div>
      <div class="cookie-prefs__panel" role="document">
        <button type="button" class="cookie-prefs__close" id="cookiePrefsClose" aria-label="Fermer" data-cookie-prefs-close>&times;</button>
        <h2 class="cookie-prefs__title" id="cookiePrefsTitle">Préférences cookies</h2>
        <p class="cookie-prefs__intro">
          Choisissez les catégories autorisées. Les cookies nécessaires restent toujours actifs.
        </p>

        <div class="cookie-cat">
          <div class="cookie-cat__head">
            <div>
              <p class="cookie-cat__name">Nécessaires</p>
              <p class="cookie-cat__desc">Indispensables au fonctionnement (sécurité, préférences de consentement).</p>
            </div>
            <label class="cookie-switch">
              <input type="checkbox" checked disabled aria-label="Cookies nécessaires (toujours actifs)" />
              <span class="cookie-switch__ui" aria-hidden="true"></span>
            </label>
          </div>
        </div>

        <div class="cookie-cat">
          <div class="cookie-cat__head">
            <div>
              <p class="cookie-cat__name">Mesure d’audience</p>
              <p class="cookie-cat__desc">Statistiques anonymisées pour comprendre l’usage du site (ex. Plausible, Umami).</p>
            </div>
            <label class="cookie-switch">
              <input type="checkbox" id="cookieAnalyticsToggle" aria-label="Autoriser les cookies d’audience" />
              <span class="cookie-switch__ui" aria-hidden="true"></span>
            </label>
          </div>
        </div>

        <div class="cookie-cat">
          <div class="cookie-cat__head">
            <div>
              <p class="cookie-cat__name">Marketing</p>
              <p class="cookie-cat__desc">Contenus et campagnes personnalisés (désactivé tant qu’aucun outil n’est branché).</p>
            </div>
            <label class="cookie-switch">
              <input type="checkbox" id="cookieMarketingToggle" aria-label="Autoriser les cookies marketing" />
              <span class="cookie-switch__ui" aria-hidden="true"></span>
            </label>
          </div>
        </div>

        <div class="cookie-prefs__actions">
          <button type="button" class="btn btn--ghost btn--ghostLight" id="cookiePrefsRejectBtn">Tout refuser</button>
          <button type="button" class="btn btn--primary" id="cookiePrefsSaveBtn">Enregistrer mon choix</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  return root;
}

function wireCookieAndNewsletterPopup() {
  ensureCookieConsentUi();

  const banner = $("#cookieBanner");
  const prefs = $("#cookiePrefs");
  const acceptBtn = $("#cookieAcceptBtn");
  const rejectBtn = $("#cookieRejectBtn");
  const customizeBtn = $("#cookieCustomizeBtn");
  const prefsCloseBtn = $("#cookiePrefsClose");
  const prefsSaveBtn = $("#cookiePrefsSaveBtn");
  const prefsRejectBtn = $("#cookiePrefsRejectBtn");
  const analyticsToggle = $("#cookieAnalyticsToggle");
  const marketingToggle = $("#cookieMarketingToggle");

  const popup = $("#newsletterPopup");
  const popupForm = $("#newsletterPopupForm");
  const popupHint = $("#newsletterPopupHint");
  const popupCloseBtn = $("#newsletterPopupClose");

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const popupDelay = reduceMotion ? 0 : 700;
  let popupTimer = 0;
  let popupLastFocus = null;
  let prefsLastFocus = null;

  const shouldShowPopup = () => {
    const state = readNewsletterPopupState();
    return !state.dismissed && !state.subscribed;
  };

  const openNewsletterPopup = () => {
    if (!popup || !popup.hidden || !shouldShowPopup()) return;
    popup.hidden = false;
    document.body.classList.add("newsletter-popup-open");
    popupLastFocus = document.activeElement;
    const emailInput = popupForm && popupForm.querySelector('input[name="email"]');
    if (emailInput && typeof emailInput.focus === "function") emailInput.focus();
  };

  const closeNewsletterPopup = (markDismissed = true) => {
    if (!popup) return;
    popup.hidden = true;
    document.body.classList.remove("newsletter-popup-open");
    if (markDismissed) writeNewsletterPopupState({ dismissed: true });
    if (popupHint) popupHint.textContent = "";
    if (popupForm) popupForm.reset();
    if (popupLastFocus && typeof popupLastFocus.focus === "function") popupLastFocus.focus();
    popupLastFocus = null;
  };

  const scheduleNewsletterPopup = () => {
    if (!shouldShowPopup()) return;
    if (popupTimer) window.clearTimeout(popupTimer);
    popupTimer = window.setTimeout(() => {
      popupTimer = 0;
      openNewsletterPopup();
    }, popupDelay);
  };

  const showBanner = () => {
    if (!banner) return;
    banner.hidden = false;
    document.body.classList.add("cookie-banner-open");
    requestAnimationFrame(() => banner.classList.add("is-visible"));
  };

  const hideBanner = () => {
    if (!banner) return;
    banner.classList.remove("is-visible");
    document.body.classList.remove("cookie-banner-open");
    window.setTimeout(() => {
      banner.hidden = true;
    }, reduceMotion ? 0 : 320);
  };

  const syncPrefsToggles = (consent) => {
    if (analyticsToggle) analyticsToggle.checked = Boolean(consent.analytics);
    if (marketingToggle) marketingToggle.checked = Boolean(consent.marketing);
  };

  const openPrefs = () => {
    if (!prefs) return;
    syncPrefsToggles(readCookieConsent());
    prefs.hidden = false;
    document.body.classList.add("cookie-prefs-open");
    prefsLastFocus = document.activeElement;
    prefsSaveBtn?.focus();
  };

  const closePrefs = () => {
    if (!prefs || prefs.hidden) return;
    prefs.hidden = true;
    document.body.classList.remove("cookie-prefs-open");
    if (prefsLastFocus && typeof prefsLastFocus.focus === "function") prefsLastFocus.focus();
    prefsLastFocus = null;
  };

  const settleConsent = (partial) => {
    writeCookieConsent({ ...partial, decided: true });
    hideBanner();
    closePrefs();
    scheduleNewsletterPopup();
  };

  // API publique pour futurs scripts analytics / marketing
  writeCookieConsent(readCookieConsent());

  const consent = readCookieConsent();
  if (consent.decided) {
    scheduleNewsletterPopup();
  } else {
    showBanner();
  }

  acceptBtn?.addEventListener("click", () => {
    settleConsent({ analytics: true, marketing: true });
  });
  rejectBtn?.addEventListener("click", () => {
    settleConsent({ analytics: false, marketing: false });
  });
  customizeBtn?.addEventListener("click", () => openPrefs());
  prefsCloseBtn?.addEventListener("click", () => closePrefs());
  prefs?.addEventListener("click", (e) => {
    if (e.target?.closest?.("[data-cookie-prefs-close]")) closePrefs();
  });
  prefsSaveBtn?.addEventListener("click", () => {
    settleConsent({
      analytics: Boolean(analyticsToggle?.checked),
      marketing: Boolean(marketingToggle?.checked),
    });
  });
  prefsRejectBtn?.addEventListener("click", () => {
    settleConsent({ analytics: false, marketing: false });
  });

  $$("[data-cookie-open]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      openPrefs();
    });
  });

  popupForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    submitNewsletterForm(popupForm, popupHint, {
      source: "soundletter-popup",
      onSuccess: () => {
        writeNewsletterPopupState({ subscribed: true, dismissed: true });
        window.setTimeout(() => closeNewsletterPopup(false), 1800);
      },
    });
  });

  popup?.addEventListener("click", (e) => {
    if (e.target?.closest?.("[data-newsletter-popup-close]")) closeNewsletterPopup(true);
  });
  popupCloseBtn?.addEventListener("click", () => closeNewsletterPopup(true));

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (prefs && !prefs.hidden) {
      closePrefs();
      return;
    }
    if (popup && !popup.hidden) closeNewsletterPopup(true);
  });
}

/* ── Burger menu ── */
function wireBurger() {
  const burger = $(".nav__burger");
  const nav = $(".nav");
  if (!burger || !nav) return;
  burger.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("is-open");
    burger.setAttribute("aria-expanded", String(isOpen));
  });
  $$(".nav__link").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("is-open");
      burger.setAttribute("aria-expanded", "false");
    });
  });
}

/* ── Active nav on scroll ── */
function wireActiveNav() {
  const sections = $$("section[id]");
  const links = $$(".nav__link[href^='#']");
  if (!sections.length || !links.length) return;
  const getLink = (id) => links.find((l) => l.getAttribute("href") === `#${id}`);
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((l) => l.classList.remove("is-active"));
        const link = getLink(entry.target.id);
        if (link) link.classList.add("is-active");
      });
    },
    { rootMargin: "-40% 0px -55% 0px" }
  );
  sections.forEach((s) => observer.observe(s));
}

/* ── Reveal on scroll ── */
function wireReveal() {
  const items = $$(".reveal");
  if (!items.length) return;
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  items.forEach((el) => observer.observe(el));
}

/* ── Scroll / resize ── */
window.addEventListener("scroll", setHeaderElevation, { passive: true });
let __fitRaf = 0;
function scheduleHeroFit() {
  if (__fitRaf) return;
  __fitRaf = window.requestAnimationFrame(() => { __fitRaf = 0; fitHeroTitleToSubtitle(); });
}
window.addEventListener("resize", scheduleHeroFit, { passive: true });

/* ── Hero parallax (subtil) ── */
function wireHeroParallax() {
  const media = $(".hero__media");
  if (!media) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduceMotion.matches) return;

  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      const y = Math.min(32, window.scrollY * 0.12);
      media.style.setProperty("--hero-parallax-y", `${y}px`);
    });
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

/* ── Music image parallax (subtil) ── */
function wireMusicParallax() {
  const media = $(".music__media");
  if (!media) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduceMotion.matches) return;

  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      const y = Math.min(24, window.scrollY * 0.08);
      media.style.setProperty("--music-parallax-y", `${y}px`);
    });
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/'/g, "&#39;");
}

const CONCERTS_STORAGE_KEY = "niels_concerts_v1";
const SHOP_STORAGE_KEY = "niels_shop_v1";

function concertIsPast(dateIso) {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const eventDay = new Date(`${dateIso}T12:00:00`);
  const today = new Date();
  eventDay.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return eventDay < today;
}

function sortConcertsForDisplay(items) {
  return [...items].sort((a, b) => {
    const pastA = concertIsPast(a.dateIso);
    const pastB = concertIsPast(b.dateIso);
    if (pastA !== pastB) return pastA ? 1 : -1;
    const isoA = a.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(a.dateIso) ? a.dateIso : "9999-12-31";
    const isoB = b.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(b.dateIso) ? b.dateIso : "9999-12-31";
    if (pastA) return isoB.localeCompare(isoA);
    return isoA.localeCompare(isoB);
  });
}

function formatConcertTimeDisplay(time) {
  const raw = String(time || "").trim();
  if (!raw) return "";
  const hm = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (hm) {
    return `${parseInt(hm[1], 10)}h${hm[2]}`;
  }
  const fr = raw.match(/^(\d{1,2})\s*[hH]\s*(\d{2})?$/);
  if (fr) {
    const minutes = fr[2] || "00";
    return `${parseInt(fr[1], 10)}h${minutes}`;
  }
  return raw;
}

function formatConcertDateDisplay(c) {
  let datePart = "";
  if (c.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(c.dateIso)) {
    const d = new Date(`${c.dateIso}T12:00:00`);
    const long = new Intl.DateTimeFormat("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(d);
    datePart = long.charAt(0).toUpperCase() + long.slice(1);
  } else {
    const bits = [c.dateLabel, c.year].filter(Boolean);
    datePart = bits.length ? bits.join(" · ") : "";
  }
  const timePart = formatConcertTimeDisplay(c.time);
  if (datePart && timePart) return `${datePart} · ${timePart}`;
  return datePart || timePart || "—";
}

async function loadConcertsData() {
  const preview = new URLSearchParams(window.location.search).has("preview");

  if (preview) {
    try {
      const raw = localStorage.getItem(CONCERTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.concerts)) return parsed;
      }
    } catch {
      /* source publiée par défaut */
    }
  }

  try {
    const apiRes = await fetch("/api/concerts", { cache: "no-store" });
    if (apiRes.ok) {
      const data = await apiRes.json();
      if (data && Array.isArray(data.concerts)) return data;
    }
  } catch {
    /* fallback fichier statique */
  }

  const res = await fetch("./assets/concerts.json", { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function renderConcerts(data) {
  const introEl = $("#concertsIntro");
  const mount = $("#concertsMount");
  if (!mount) return;
  mount.removeAttribute("aria-busy");
  const intro = data && typeof data.intro === "string" ? data.intro.trim() : "";
  if (introEl) {
    if (intro) {
      introEl.textContent = intro;
      introEl.removeAttribute("hidden");
    } else {
      introEl.textContent = "";
      introEl.setAttribute("hidden", "");
    }
  }
  const items = Array.isArray(data?.concerts) ? sortConcertsForDisplay(data.concerts) : [];
  if (!items.length) {
    mount.innerHTML =
      '<p class="body body--muted concerts__empty">Aucune date annoncée pour le moment.</p>';
    return;
  }
  mount.innerHTML = items
    .map((c) => {
      const dateLine = escapeHtml(formatConcertDateDisplay(c));
      const venue = escapeHtml(c.venue || "");
      const type = escapeHtml(c.type || "");
      const past = concertIsPast(c.dateIso);
      const rawUrl = String(c.bookingUrl || "").trim();
      const hasUrl = /^https?:\/\//i.test(rawUrl);
      const href = hasUrl ? escapeAttr(rawUrl) : "#contact";
      const external = hasUrl ? ' target="_blank" rel="noopener noreferrer"' : "";
      let ctaHtml;
      if (past) {
        ctaHtml =
          '<span class="btn btn--ghost btn--small concert-card__done" role="status">Terminé</span>';
      } else if (hasUrl) {
        ctaHtml = `<a class="btn btn--primary btn--small" href="${href}"${external} aria-label="${escapeAttr(`Réserver — ${formatConcertDateDisplay(c)}`)}">Réserver</a>`;
      } else {
        ctaHtml = `<a class="btn btn--ghost btn--small" href="#contact" aria-label="${escapeAttr(`Contacter — ${formatConcertDateDisplay(c)}`)}">Bientôt — contact</a>`;
      }
      const cardClass = past ? "concert-card concert-card--past" : "concert-card";
      return `<article class="${cardClass}"${past ? ' data-past="true"' : ""}>
      <div class="concert-card__meta">
        <p class="concert-card__date">${dateLine}</p>
        <p class="concert-card__venue">${venue}</p>
      </div>
      <p class="concert-card__type">${type}</p>
      <div class="concert-card__cta">
        ${ctaHtml}
      </div>
    </article>`;
    })
    .join("");
}

async function wireConcerts() {
  try {
    const data = await loadConcertsData();
    renderConcerts(data);
  } catch {
    const introEl = $("#concertsIntro");
    if (introEl) {
      introEl.textContent = "Impossible de charger l’agenda pour le moment.";
      introEl.removeAttribute("hidden");
    }
    const mount = $("#concertsMount");
    if (mount) {
      mount.removeAttribute("aria-busy");
      mount.innerHTML =
        '<p class="body body--muted concerts__empty">Contenu indisponible.</p>';
    }
  }
}

function shopPrimaryImage(product) {
  const images = Array.isArray(product?.images)
    ? product.images.map((u) => String(u || "").trim()).filter(Boolean)
    : [];
  return images[0] || String(product?.image || "").trim();
}

async function loadShopData() {
  const preview = new URLSearchParams(window.location.search).has("preview");

  if (preview) {
    try {
      const raw = localStorage.getItem(SHOP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.products)) return parsed;
      }
    } catch {
      /* source publiée par défaut */
    }
  }

  try {
    const apiRes = await fetch("/api/shop", { cache: "no-store" });
    if (apiRes.ok) {
      const data = await apiRes.json();
      if (data && Array.isArray(data.products)) return data;
    }
  } catch {
    /* fallback fichier statique */
  }

  const res = await fetch("./assets/shop.json", { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const SHOP_HOMEPAGE_LIMIT = 3;

function getShopMode() {
  if (document.body.dataset.shopMode === "catalog") return "catalog";
  if (/\/boutique\.html$/i.test(location.pathname)) return "catalog";
  return "home";
}

function getVisibleShopProducts(data) {
  return (Array.isArray(data?.products) ? data.products : []).filter(
    (p) => p && p.published !== false
  );
}

function shopHasCatalogPage(data) {
  return getVisibleShopProducts(data).length > SHOP_HOMEPAGE_LIMIT;
}

function updateShopNavLinks(hasCatalog) {
  const href = hasCatalog ? "/boutique" : "/#shop";
  $$("[data-shop-nav]").forEach((el) => {
    el.setAttribute("href", href);
    el.removeAttribute("target");
    el.removeAttribute("rel");
  });
}

function buildProductCardHtml(p) {
  const id = escapeAttr(String(p.id || ""));
  const title = escapeHtml(p.title || "Produit");
  const desc = escapeHtml(p.description || "");
  const priceRaw = String(p.price || "").trim();
  const priceHtml = priceRaw ? `<p class="product__price">${escapeHtml(priceRaw)}</p>` : "";
  const imgPath = shopPrimaryImage(p);
  const imgAlt = escapeAttr(String(p.title || "Produit"));
  const imgHtml = imgPath
    ? `<img src="${escapeAttr(imgPath)}" alt="${imgAlt}" width="800" height="600" loading="lazy" decoding="async" />`
    : "";
  return `<article class="product"${p.type ? ` data-product-type="${escapeAttr(String(p.type))}"` : ""}>
  <button type="button" class="product-card__open" data-product-id="${id}" aria-haspopup="dialog" aria-label="${escapeAttr(`Détails — ${p.title || "Produit"}`)}">
    <div class="product__img">${imgHtml}</div>
    <div class="product__info">
      <h3 class="h3">${title}</h3>
      <p class="body body--muted">${desc}</p>
      ${priceHtml}
    </div>
  </button>
</article>`;
}

function applyShopCta(cta, wrap, data, { hasCatalog, mode }) {
  if (!cta) return;
  const label = String(data?.shopCtaLabel || "Toute la boutique").trim() || "Toute la boutique";
  const externalUrl = String(data?.shopUrl || "").trim();
  cta.textContent = label;

  const showWrap = (visible) => {
    if (wrap) wrap.hidden = !visible;
  };

  if (mode === "catalog") {
    if (/^https?:\/\//i.test(externalUrl)) {
      showWrap(true);
      cta.setAttribute("href", externalUrl);
      cta.setAttribute("target", "_blank");
      cta.setAttribute("rel", "noopener noreferrer");
      cta.setAttribute("aria-label", `${label} (nouvel onglet)`);
    } else {
      showWrap(false);
    }
    return;
  }

  if (hasCatalog) {
    showWrap(true);
    cta.setAttribute("href", "/boutique");
    cta.removeAttribute("target");
    cta.removeAttribute("rel");
    cta.setAttribute("aria-label", label);
    return;
  }

  if (/^https?:\/\//i.test(externalUrl)) {
    showWrap(true);
    cta.setAttribute("href", externalUrl);
    cta.setAttribute("target", "_blank");
    cta.setAttribute("rel", "noopener noreferrer");
    cta.setAttribute("aria-label", `${label} (nouvel onglet)`);
    return;
  }

  showWrap(false);
}

let shopProductsCache = [];
let shopModalMeta = { cmsCtaLabel: "Voir la fiche produit" };
let shopModalLastFocus = null;

function isCmsProductUrl(s) {
  const u = String(s || "").trim();
  if (!u || /^javascript:/i.test(u)) return false;
  return /^https?:\/\//i.test(u) || /^\/\S/.test(u);
}

function renderShop(data) {
  const mount = $("#shopProducts");
  const cta = $("#shopCta");
  const ctaWrap = $("#shopCtaWrap");
  const introEl = $("#shopIntro");
  const catalogNote = $("#shopCatalogNote");
  if (!mount) return;

  const mode = getShopMode();
  const allVisible = getVisibleShopProducts(data);
  const hasCatalog = shopHasCatalogPage(data);
  const items = mode === "catalog" ? allVisible : allVisible.slice(0, SHOP_HOMEPAGE_LIMIT);

  mount.removeAttribute("aria-busy");
  mount.classList.toggle("products--catalog", mode === "catalog");

  updateShopNavLinks(hasCatalog);

  const intro = data && typeof data.intro === "string" ? data.intro.trim() : "";
  if (introEl) {
    if (intro) {
      introEl.textContent = intro;
      introEl.removeAttribute("hidden");
    } else {
      introEl.textContent = "";
      introEl.setAttribute("hidden", "");
    }
  }

  if (catalogNote) {
    if (mode === "home" && hasCatalog) {
      catalogNote.textContent = `Aperçu de ${SHOP_HOMEPAGE_LIMIT} produits — la boutique complète compte ${allVisible.length} articles.`;
      catalogNote.removeAttribute("hidden");
    } else {
      catalogNote.textContent = "";
      catalogNote.setAttribute("hidden", "");
    }
  }

  shopModalMeta.cmsCtaLabel =
    String(data?.cmsCtaLabel || "Voir la fiche produit").trim() || "Voir la fiche produit";

  applyShopCta(cta, ctaWrap, data, { hasCatalog, mode });

  shopProductsCache = allVisible;

  if (!items.length) {
    mount.innerHTML =
      '<p class="body body--muted products__empty">Aucun produit pour le moment.</p>';
    return;
  }

  mount.innerHTML = items.map((p) => buildProductCardHtml(p)).join("");
}

function productStockValue(product) {
  if (!product || product.stock == null || product.stock === "") return null;
  const n = Number(product.stock);
  return Number.isFinite(n) ? Math.floor(n) : null;
}

function productAvailabilityValue(product) {
  const v = String(product?.availability || "").trim().toLowerCase();
  return ["disponible", "precommande", "rupture", "bientot"].includes(v)
    ? v
    : "";
}

function productIsBuyable(product) {
  if (!product || product.published === false || product.buyEnabled !== true) {
    return false;
  }
  if (productAvailabilityValue(product) === "rupture") return false;
  const cents = Number(product.priceCents);
  if (!Number.isFinite(cents) || cents < 50) return false;
  const stock = productStockValue(product);
  if (stock != null && stock <= 0) return false;
  return true;
}

function productAvailabilityLabel(product) {
  const value = productAvailabilityValue(product);
  const stock = productStockValue(product);
  const showStock = product?.showStock === true && stock != null;
  const stockSuffix =
    showStock
      ? stock === 1
        ? " — 1 en stock"
        : ` — ${stock} en stock`
      : "";

  if (!value) {
    if (!showStock) return null;
    return {
      text: stock <= 0 ? "Rupture de stock" : `${stock} en stock`,
      available: stock > 0,
    };
  }

  switch (value) {
    case "disponible":
      return { text: `Disponible${stockSuffix}`, available: true };
    case "precommande":
      return { text: `Pré-vente${stockSuffix}`, available: true };
    case "bientot":
      return { text: `Bientôt disponible${stockSuffix}`, available: false };
    case "rupture":
      return { text: "Rupture de stock", available: false };
    default:
      return null;
  }
}

async function startShopCheckout(productId) {
  const buyBtn = $("#shopModalBuy");
  const hint = $("#shopModalBuyHint");
  if (buyBtn) {
    buyBtn.disabled = true;
    buyBtn.textContent = "Redirection…";
  }
  if (hint) {
    hint.textContent = "";
    hint.setAttribute("hidden", "");
  }
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId }),
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* ignore */
    }
    if (!res.ok || !data.ok || !data.url) {
      const msg =
        data.message ||
        (data.error === "out_of_stock"
          ? "Produit en rupture de stock."
          : data.error === "stripe_not_configured"
            ? "Paiement non configuré (clé Stripe manquante)."
            : "Impossible de démarrer le paiement.");
      if (hint) {
        hint.textContent = msg;
        hint.removeAttribute("hidden");
      } else {
        alert(msg);
      }
      return;
    }
    window.location.href = data.url;
  } catch {
    if (hint) {
      hint.textContent = "Impossible de joindre le serveur de paiement.";
      hint.removeAttribute("hidden");
    }
  } finally {
    if (buyBtn) {
      buyBtn.disabled = false;
      buyBtn.textContent = "Acheter";
    }
  }
}

function openShopModal(product) {
  const modal = $("#shopModal");
  const titleEl = $("#shopModalTitle");
  const descEl = $("#shopModalDesc");
  const detailEl = $("#shopModalDetail");
  const priceEl = $("#shopModalPrice");
  const availabilityEl = $("#shopModalAvailability");
  const mediaEl = $("#shopModalMedia");
  const cmsBtn = $("#shopModalCms");
  const buyBtn = $("#shopModalBuy");
  const buyHint = $("#shopModalBuyHint");
  if (!modal || !product) return;

  const title = String(product.title || "Produit");
  const desc = String(product.description || "");
  const detail = String(product.detail || "").trim();
  const price = String(product.price || "").trim();
  const imgPath = shopPrimaryImage(product);
  const cmsUrl = String(product.cmsPageUrl || "").trim();

  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
  if (detailEl) {
    if (detail) {
      detailEl.textContent = detail;
      detailEl.removeAttribute("hidden");
    } else {
      detailEl.textContent = "";
      detailEl.setAttribute("hidden", "");
    }
  }
  if (priceEl) {
    if (price) {
      priceEl.textContent = price;
      priceEl.removeAttribute("hidden");
    } else {
      priceEl.textContent = "";
      priceEl.setAttribute("hidden", "");
    }
  }
  if (availabilityEl) {
    const availability = productAvailabilityLabel(product);
    const availabilityValue = productAvailabilityValue(product);
    if (availability) {
      availabilityEl.textContent = availability.text;
      availabilityEl.dataset.status = availabilityValue;
      availabilityEl.classList.toggle("is-available", availability.available);
      availabilityEl.classList.toggle("is-unavailable", !availability.available);
      availabilityEl.removeAttribute("hidden");
    } else {
      availabilityEl.textContent = "";
      availabilityEl.removeAttribute("data-status");
      availabilityEl.classList.remove("is-available", "is-unavailable");
      availabilityEl.setAttribute("hidden", "");
    }
  }
  if (mediaEl) {
    if (imgPath) {
      const alt = escapeAttr(title);
      mediaEl.innerHTML = `<img src="${escapeAttr(imgPath)}" alt="${alt}" width="800" height="600" decoding="async" />`;
    } else {
      mediaEl.innerHTML = "";
    }
  }
  if (cmsBtn) {
    const label = shopModalMeta.cmsCtaLabel;
    cmsBtn.textContent = label;
    if (isCmsProductUrl(cmsUrl)) {
      cmsBtn.setAttribute("href", cmsUrl);
      const ext = /^https?:\/\//i.test(cmsUrl);
      if (ext) {
        cmsBtn.setAttribute("target", "_blank");
        cmsBtn.setAttribute("rel", "noopener noreferrer");
      } else {
        cmsBtn.removeAttribute("target");
        cmsBtn.removeAttribute("rel");
      }
      cmsBtn.removeAttribute("hidden");
      cmsBtn.setAttribute("aria-label", `${label} — ${title}`);
    } else {
      cmsBtn.setAttribute("hidden", "");
      cmsBtn.removeAttribute("href");
    }
  }
  if (buyBtn) {
    if (productIsBuyable(product)) {
      buyBtn.dataset.productId = String(product.id || "");
      buyBtn.textContent = "Acheter";
      buyBtn.disabled = false;
      buyBtn.removeAttribute("hidden");
    } else {
      buyBtn.setAttribute("hidden", "");
      buyBtn.removeAttribute("data-product-id");
    }
  }
  if (buyHint) {
    buyHint.textContent = "";
    buyHint.setAttribute("hidden", "");
  }

  shopModalLastFocus = document.activeElement;
  modal.removeAttribute("hidden");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("shop-modal-open");

  const closeBtn = $("#shopModalClose");
  if (closeBtn) closeBtn.focus();
}

function closeShopModal() {
  const modal = $("#shopModal");
  if (!modal || modal.hasAttribute("hidden")) return;
  modal.setAttribute("hidden", "");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("shop-modal-open");
  if (shopModalLastFocus && typeof shopModalLastFocus.focus === "function") {
    shopModalLastFocus.focus();
  }
  shopModalLastFocus = null;
}

let shopModalListenersBound = false;

function wireShopModals() {
  const modal = $("#shopModal");
  const closeBtn = $("#shopModalClose");
  const buyBtn = $("#shopModalBuy");
  if (!modal || shopModalListenersBound) return;
  shopModalListenersBound = true;

  modal.addEventListener("click", (e) => {
    const t = e.target;
    if (t && t.closest && t.closest("[data-shop-modal-close]")) closeShopModal();
  });

  if (closeBtn) {
    closeBtn.addEventListener("click", () => closeShopModal());
  }

  if (buyBtn) {
    buyBtn.addEventListener("click", () => {
      const productId = buyBtn.dataset.productId;
      if (productId) startShopCheckout(productId);
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && !modal.hasAttribute("hidden")) {
      e.preventDefault();
      closeShopModal();
    }
  });
}

function showCheckoutBanner(kind) {
  const existing = document.querySelector(".shop-checkout-banner");
  if (existing) existing.remove();
  const el = document.createElement("div");
  el.className =
    "shop-checkout-banner " + (kind === "success" ? "is-success" : "is-cancel");
  el.setAttribute("role", "status");
  el.textContent =
    kind === "success"
      ? "Paiement réussi. Merci ! Un e-mail de confirmation vous sera envoyé."
      : "Paiement annulé. Vous pouvez réessayer quand vous voulez.";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 7000);
  const url = new URL(window.location.href);
  url.searchParams.delete("checkout");
  url.searchParams.delete("session_id");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}

function wireCheckoutReturnBanner() {
  const params = new URLSearchParams(window.location.search);
  const status = params.get("checkout");
  if (status === "success" || status === "cancel") {
    showCheckoutBanner(status);
  }
}

function wireShopProductButtons() {
  const mount = $("#shopProducts");
  if (!mount) return;
  mount.querySelectorAll(".product-card__open[data-product-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-product-id");
      const product = shopProductsCache.find((p) => String(p.id) === String(id));
      openShopModal(product);
    });
  });
}

async function wireShop() {
  try {
    const data = await loadShopData();
    if (getShopMode() === "catalog" && !shopHasCatalogPage(data)) {
      const preview = new URLSearchParams(window.location.search).has("preview") ? "?preview=1" : "";
      window.location.replace(`/${preview}#shop`);
      return;
    }
    renderShop(data);
    wireShopProductButtons();
    wireShopModals();
    wireCheckoutReturnBanner();
  } catch {
    const mount = $("#shopProducts");
    if (mount) {
      mount.removeAttribute("aria-busy");
      mount.innerHTML =
        '<p class="body body--muted products__empty">Contenu indisponible.</p>';
    }
  }
}

/** Aligné sur scripts/fetch-salon-videos.mjs */
const SALON_CHANNEL_ID = "UC2kQJLBeSQ5dcpI1VsUkMAQ";
const SALON_RSS_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${SALON_CHANNEL_ID}`;
const SALON_FILTER = /dans\s*mon\s*salon/i;
const SALON_MAX = 5;
const SALON_EXCLUDE_SHORTS = true;

function salonDecodeXml(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function salonParseFeedXml(xml) {
  const videos = [];
  const parts = xml.split(/<entry>/);
  for (let i = 1; i < parts.length; i++) {
    const block = parts[i].split(/<\/entry>/)[0];
    const vid = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(block);
    const titleM = /<title>([^<]*)<\/title>/.exec(block);
    const descM = /<media:description>([\s\S]*?)<\/media:description>/.exec(block);
    const thumbM = /url="(https:\/\/i[^"]+hqdefault[^"]+)"/.exec(block);
    const linkM =
      /<link[^>]+rel="alternate"[^>]+href="([^"]+)"/.exec(block) ||
      /<link[^>]+href="([^"]+)"[^>]+rel="alternate"/.exec(block);
    if (!vid || !titleM) continue;
    const title = salonDecodeXml(titleM[1]);
    const desc = descM ? salonDecodeXml(descM[1]) : "";
    if (!SALON_FILTER.test(`${title} ${desc}`)) continue;
    const id = vid[1];
    const url = linkM ? linkM[1] : `https://www.youtube.com/watch?v=${id}`;
    if (SALON_EXCLUDE_SHORTS && url.includes("/shorts/")) continue;
    videos.push({
      id,
      title,
      thumbnail: thumbM ? thumbM[1] : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url,
    });
  }
  return videos;
}

async function salonFetchText(url, timeoutMs = 16000) {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    return await res.text();
  } finally {
    window.clearTimeout(t);
  }
}

/**
 * YouTube ne sert pas le RSS avec CORS.
 * Tentative best-effort via proxys publics (souvent instables) ;
 * la source fiable reste assets/salon-videos.json (rafraîchi par `npm run fetch:salon`
 * et le workflow GitHub Actions refresh-salon-videos).
 */
async function salonFetchRssXml(timeoutMs = 5000) {
  const rss = SALON_RSS_URL;
  const proxyUrls = [
    `https://corsproxy.io/?${encodeURIComponent(rss)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(rss)}`,
    `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(rss)}`,
  ];
  let lastErr;
  for (const p of proxyUrls) {
    try {
      const xml = await salonFetchText(p, timeoutMs);
      if (xml && xml.includes("<yt:videoId>")) return xml;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("RSS");
}

async function salonLoadVideosFromJson() {
  try {
    const res = await fetch("./assets/salon-videos.json", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const videos = Array.isArray(data.videos) ? data.videos : [];
    return videos.slice(0, SALON_MAX);
  } catch {
    return [];
  }
}

async function salonLoadVideosFromRss(timeoutMs = 6500) {
  const xml = await salonFetchRssXml(timeoutMs);
  const list = salonParseFeedXml(xml).slice(0, SALON_MAX);
  return list;
}

function salonChunkPairs(videos) {
  const out = [];
  for (let i = 0; i < videos.length; i += 2) out.push(videos.slice(i, i + 2));
  return out;
}

function salonRenderGallery(root, videos) {
  root.classList.remove("salon__gallery--loading");
  root.removeAttribute("aria-busy");
  if (!videos.length) {
    root.innerHTML =
      '<p class="body salon__gallery-empty">Aucune vidéo « Dans mon salon » pour le moment.</p>';
    return;
  }
  const pairs = salonChunkPairs(videos);
  root.innerHTML = pairs
    .map((pair, si) => {
      const cards = pair
        .map((v, j) => {
          const i = si * 2 + j;
          const titleHtml = escapeHtml(v.title);
          const aria = escapeAttr(`Ouvrir sur YouTube : ${v.title}`);
          const url = escapeAttr(v.url);
          const thumb = escapeAttr(v.thumbnail);
          return `<a class="tile tile--link" style="--salon-i:${i}" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${aria}">
        <img class="tile__thumb" src="${thumb}" alt="" loading="lazy" width="480" height="270" decoding="async" />
        <span class="tile__label">${titleHtml}</span>
      </a>`;
        })
        .join("");
      return `<div class="salon__stack" style="--stack-i:${si}" role="group" aria-label="Vidéos ${si * 2 + 1}–${si * 2 + pair.length}">${cards}</div>`;
    })
    .join("");
}

async function wireSalonGallery() {
  const root = $("#salonGallery");
  if (!root) return;
  // 1) Rendu immédiat depuis le JSON local (fiable/offline).
  const jsonVideos = await salonLoadVideosFromJson();
  salonRenderGallery(root, jsonVideos);

  // 2) Mise à jour "best effort" via RSS, sans bloquer l'affichage.
  salonLoadVideosFromRss(6500)
    .then((rssVideos) => {
      if (rssVideos && rssVideos.length) salonRenderGallery(root, rssVideos);
    })
    .catch(() => {});
}

/* ── Discographie : contenu + vinyle ── */
const vinylPlayback = { setPlaying: null, toggle: null };

const DISCO_DEFAULTS = {
  title: "Live session 2025",
  year: "2025",
  tag: "EP",
  coverImage: "assets/rondelle-niels-ep.webp",
  coverAlt: "Pochette vinyle — Live session 2025",
  embedUrl:
    "https://open.spotify.com/embed/artist/5C0d46d4MEqwlUAzIjceqD?utm_source=generator",
  spotifyUrl: "https://open.spotify.com/artist/5C0d46d4MEqwlUAzIjceqD",
  seeMoreUrl:
    "https://open.spotify.com/intl-fr/artist/5C0d46d4MEqwlUAzIjceqD",
};

async function loadDiscographyData() {
  try {
    const apiRes = await fetch("/api/discography", { cache: "no-store" });
    if (apiRes.ok) {
      const data = await apiRes.json();
      if (data && typeof data === "object" && data.coverImage) return data;
    }
  } catch (_) {}
  try {
    const res = await fetch("./assets/discography.json", { cache: "no-store" });
    if (res.ok) return await res.json();
  } catch (_) {}
  return DISCO_DEFAULTS;
}

function applyDiscography(data) {
  const d = data && typeof data === "object" ? data : DISCO_DEFAULTS;
  const cover = $("#discoCoverArt");
  const tag = $("#discoTag");
  const title = $("#discoTitleText");
  const year = $("#discoYearText");
  const embed = $("#discoEmbedFrame");
  const fallback = $("#discoSpotifyFallback");
  const seeMore = $("#discoSeeMoreLink");

  if (cover) {
    if (d.coverImage) cover.src = d.coverImage;
    if (d.coverAlt) cover.alt = d.coverAlt;
  }
  if (tag && d.tag) tag.textContent = d.tag;
  if (title && d.title) title.textContent = d.title;
  if (year && d.year) year.textContent = d.year;
  if (embed && d.embedUrl) embed.src = d.embedUrl;
  if (fallback && (d.spotifyUrl || d.seeMoreUrl)) {
    fallback.href = d.spotifyUrl || d.seeMoreUrl;
  }
  if (seeMore && (d.seeMoreUrl || d.spotifyUrl)) {
    seeMore.href = d.seeMoreUrl || d.spotifyUrl;
  }
}

async function wireDiscographyContent() {
  const data = await loadDiscographyData();
  applyDiscography(data);
}

function wireDiscographyVinyl() {
  const disc = $("#vinylDisc");
  const icon = $("#vinylDiscIcon");
  if (!disc) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let angle = 0;
  let angularVelocity = 0;
  let targetAngularVelocity = 0;
  let isPlaying = false;
  let lastTime = performance.now();

  const TARGET_RAD_PER_SEC = (Math.PI * 2) / 4;
  const TAU_SEC = 0.48;

  function setPlaying(playing) {
    isPlaying = Boolean(playing);
    if (reduceMotion.matches) return;
    targetAngularVelocity = isPlaying ? TARGET_RAD_PER_SEC : 0;
  }

  function togglePlaying() {
    setPlaying(!isPlaying);
  }

  vinylPlayback.setPlaying = setPlaying;
  vinylPlayback.toggle = togglePlaying;

  function tick(now) {
    requestAnimationFrame(tick);
    if (reduceMotion.matches) return;

    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    const alpha = 1 - Math.exp(-dt / TAU_SEC);
    angularVelocity += (targetAngularVelocity - angularVelocity) * alpha;

    angle += angularVelocity * dt;
    const deg = (angle * 180) / Math.PI;
    disc.style.transform = `rotate(${deg}deg)`;
    if (icon) icon.style.transform = `rotate(${deg}deg)`;
  }

  requestAnimationFrame(tick);
}

function wireDiscographyEmbedPlayToggle() {
  const embed = document.querySelector('iframe[data-testid="embed-iframe"]');
  if (!embed) return;
  // Fallback: certains navigateurs renvoient des événements pointer/click au conteneur iframe.
  embed.addEventListener(
    "pointerdown",
    () => {
      if (vinylPlayback.toggle) vinylPlayback.toggle();
    },
    { capture: true }
  );
}

function wireDiscographySpotifyPlaybackMessages() {
  const embed = document.querySelector('iframe[data-testid="embed-iframe"]');
  if (!embed) return;

  // Certains embeds Spotify communiquent via postMessage (isPaused / playback_update).
  // On garde une logique robuste pour différents formats de payload.
  window.addEventListener("message", (event) => {
    if (!event || !event.data) return;
    const originOk = typeof event.origin === "string" && event.origin.includes("open.spotify.com");
    // On ne bloque pas strictement par origin pour éviter des faux négatifs.
    if (!originOk) return;

    const payload = event.data;
    const findIsPaused = (obj) => {
      if (!obj || typeof obj !== "object") return null;
      if (typeof obj.isPaused === "boolean") return obj.isPaused;
      if (obj.data && typeof obj.data === "object" && typeof obj.data.isPaused === "boolean") return obj.data.isPaused;
      if (obj.payload && typeof obj.payload === "object" && typeof obj.payload.isPaused === "boolean") return obj.payload.isPaused;
      return null;
    };

    const isPaused = findIsPaused(payload);
    if (typeof isPaused === "boolean") {
      const playing = !isPaused;
      if (vinylPlayback.setPlaying) vinylPlayback.setPlaying(playing);
    }
  });
}

function wireToTop() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "to-top";
  btn.id = "toTop";
  btn.setAttribute("aria-label", "Remonter en haut");
  btn.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg>';
  document.body.appendChild(btn);

  const scrolled = () => {
    const root = document.scrollingElement || document.documentElement;
    return Math.max(
      window.scrollY || 0,
      window.pageYOffset || 0,
      root ? root.scrollTop : 0,
      document.documentElement.scrollTop || 0,
      document.body.scrollTop || 0
    );
  };

  const place = () => {
    const banner = document.getElementById("cookieBanner");
    const bannerOpen =
      banner && !banner.hidden && banner.classList.contains("is-visible");
    const lift = bannerOpen ? banner.offsetHeight + 12 : 0;
    btn.style.bottom = `calc(${22 + lift}px + env(safe-area-inset-bottom, 0px))`;
    const show = scrolled() > 240;
    btn.classList.toggle("is-visible", show);
    btn.tabIndex = show ? 0 : -1;
  };

  place();
  window.addEventListener("scroll", place, { passive: true, capture: true });
  document.addEventListener("scroll", place, { passive: true, capture: true });
  window.addEventListener("resize", place);
  btn.addEventListener("click", () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reduce ? "auto" : "smooth";
    window.scrollTo({ top: 0, behavior });
    const root = document.scrollingElement || document.documentElement;
    if (root) root.scrollTo({ top: 0, behavior });
  });
}

window.addEventListener("load", () => {
  setHeaderElevation();
  wireToTop();
  wireForms();
  wireCookieAndNewsletterPopup();
  wireBurger();
  wireActiveNav();
  wireReveal();
  wireHeroParallax();
  wireMusicParallax();
  scheduleHeroFit();
  wireSalonGallery();
  wireConcerts();
  wireShop();
  wireDiscographyContent();
  wireDiscographyVinyl();
  wireDiscographyEmbedPlayToggle();
  wireDiscographySpotifyPlaybackMessages();
});
