// lib/fileShare.js
//
// ONE place that knows how to view, save and share a file on every
// surface the app runs on:
//
//   1. THE ANDROID APP (APK)   A WebView with our native bridge
//      (window.AndroidBridge, see android/WebAppBridge.kt). A plain
//      WebView has no share sheet, ignores <a download> and blob: links,
//      and cannot open whatsapp:// or mailto:, so every one of those
//      goes through the bridge, which uses real Android intents.
//
//   2. PHONE / TABLET BROWSER   Chrome on Android, Safari on iOS. The Web
//      Share API hands the actual file to the share sheet (WhatsApp, Mail,
//      Gmail, Drive…).
//
//   3. DESKTOP BROWSER          No file sharing exists, so the file is
//      downloaded and WhatsApp / the mail app open with a message.
//
// A WebView WITHOUT the bridge (an APK built before the bridge was added)
// still gets the best a WebView allows: real https links, so the APK's
// own download handler can save them.

/* ── where are we running? ─────────────────────────────────────────── */

const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

/** Our APK, with the native bridge installed. */
export const hasBridge = () => typeof window !== 'undefined'
  && !!window.AndroidBridge
  && typeof window.AndroidBridge.shareUrl === 'function';

/** Any Android WebView (an APK), with or without our bridge. */
export const isAndroidWebView = () => hasBridge() || /; wv\)/.test(ua());

/** A phone or tablet (including iPadOS, which reports itself as a Mac). */
export const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(ua())
  || (typeof navigator !== 'undefined'
    && navigator.platform === 'MacIntel'
    && navigator.maxTouchPoints > 1);

/** Full https address for an asset path ("/assets/x.pdf" → "https://site/assets/x.pdf"). */
export const absUrl = (url) => {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
};

const PDF = 'application/pdf';

/* ── small helpers ─────────────────────────────────────────────────── */

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error || new Error('Could not read the file.'));
    r.readAsDataURL(blob);
  });
}

/* Remembers downloaded files so a second tap is instant (and so the
   share sheet opens inside the tap on iOS). */
const blobCache = new Map(); // absolute url -> Blob

export async function fetchBlob(url, mime = PDF) {
  const key = absUrl(url);
  if (blobCache.has(key)) return blobCache.get(key);
  const res = await fetch(key);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const raw = await res.blob();
  const blob = raw.type === mime ? raw : new Blob([raw], { type: mime });
  blobCache.set(key, blob);
  return blob;
}

export const cachedBlob = (url) => blobCache.get(absUrl(url)) || null;

function clickDownload(href, name) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* window.open with "noopener" always returns null, so it can't tell us
   whether the tab opened. Open plainly, then cut the link back. */
function openTab(url) {
  const w = window.open(url, '_blank');
  if (!w) return false;
  try { w.opener = null; } catch { /* cross-origin already */ }
  return true;
}

const canShareFiles = (file) => {
  try {
    return !!(file && navigator.share && navigator.canShare
      && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
};

/* ── open a link outside the app (WhatsApp, mail, maps…) ───────────── */

export function openExternal(url) {
  if (hasBridge() && typeof window.AndroidBridge.openExternal === 'function') {
    window.AndroidBridge.openExternal(url);
    return;
  }
  if (isAndroidWebView() || isMobile()) {
    // a new tab is blocked or ignored in WebViews and some phones
    window.location.href = url;
    return;
  }
  if (!openTab(url)) window.location.href = url;
}

/** WhatsApp with a typed message (no file). phone: digits incl. country code, or ''. */
export function openWhatsAppText(text, phone = '') {
  openExternal(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`);
}

/** The mail app with subject and body (no file). */
export function openEmailText(subject, body, to = '') {
  openExternal(`mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
}

/* ── SAVE ──────────────────────────────────────────────────────────── */

/**
 * Save a file that lives at a URL (e.g. a PDF from src/assets).
 * Returns 'saved' | 'opened'.
 */
export async function saveUrl(url, name, mime = PDF) {
  const full = absUrl(url);
  if (hasBridge()) {
    window.AndroidBridge.downloadUrl(full, name, mime);
    return 'saved';
  }
  if (isAndroidWebView()) {
    // no bridge: a real https link is what the APK's download handler can catch
    window.location.href = full;
    return 'opened';
  }
  try {
    const blob = await fetchBlob(full, mime);
    const href = URL.createObjectURL(blob);
    clickDownload(href, name);
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    return 'saved';
  } catch {
    clickDownload(full, name); // the browser saves or opens it itself
    return 'opened';
  }
}

/**
 * Save a file made in the browser (a Blob/File, e.g. a quotation PDF).
 * Returns 'saved' | 'unsupported'.
 */
export async function saveBlob(blob, name, mime = blob.type || PDF) {
  if (hasBridge()) {
    window.AndroidBridge.saveFile(await blobToBase64(blob), name, mime);
    return 'saved';
  }
  if (isAndroidWebView()) return 'unsupported'; // a WebView cannot save blob: links
  const href = URL.createObjectURL(blob);
  clickDownload(href, name);
  setTimeout(() => URL.revokeObjectURL(href), 10000);
  return 'saved';
}

/* ── SHARE ─────────────────────────────────────────────────────────── */

/**
 * Share the actual file.
 *   source  { url } for a file on the site, or { blob } for one made here
 *   target  'whatsapp' | 'email' | 'any'
 *   phone   WhatsApp number (digits) — the APK opens that chat directly
 *
 * Returns
 *   'shared'      the share sheet / app opened
 *   'cancelled'   the person closed the share sheet
 *   'needs-tap'   the file took too long to load and the browser no longer
 *                 counts the tap; it is cached now, so tapping again works
 *   'unsupported' this browser cannot share files (desktop) — the caller
 *                 falls back to a link
 */
export async function shareFile({
  url, blob, name, mime = PDF, title = name, text = '', target = 'any', phone = '',
}) {
  /* 1. the APK */
  if (hasBridge()) {
    const b = window.AndroidBridge;
    if (blob) {
      b.shareFile(await blobToBase64(blob), name, mime, text, target, phone);
    } else {
      b.shareUrl(absUrl(url), name, mime, text, target, phone);
    }
    return 'shared';
  }

  /* 2. phone / tablet browser: Web Share with the file */
  let data = blob;
  if (!data && url) {
    data = cachedBlob(url);
    if (!data) {
      try {
        data = await fetchBlob(url, mime);
      } catch {
        data = null;
      }
    }
  }
  const file = data ? new File([data], name, { type: mime }) : null;
  if (canShareFiles(file)) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      if (e?.name === 'NotAllowedError') return 'needs-tap';
      // anything else: fall through to the link
    }
  }

  /* 3. no file sharing here */
  return 'unsupported';
}

/**
 * Share plain text (e.g. a map link) through the Android app's share
 * sheet. Returns true if the app handled it; false means use the
 * browser's own route (navigator.share / wa.me / clipboard).
 */
export function shareTextNative(text, { title = '', target = 'any', phone = '' } = {}) {
  if (!hasBridge() || typeof window.AndroidBridge.shareText !== 'function') return false;
  window.AndroidBridge.shareText(text, title, target, phone);
  return true;
}

/* ── VIEW ──────────────────────────────────────────────────────────── */

/**
 * How a PDF at `url` should be shown:
 *   'native'  the APK opened it in the phone's PDF app
 *   'tab'     opened in a new browser tab (phone browsers have a viewer)
 *   'frame'   show it in-page; use the returned src in an <iframe>
 */
export function viewPdf(url, name = 'document.pdf') {
  const full = absUrl(url);
  if (hasBridge() && typeof window.AndroidBridge.viewUrl === 'function') {
    window.AndroidBridge.viewUrl(full, name, PDF);
    return { mode: 'native' };
  }
  if (isAndroidWebView()) {
    // a WebView cannot draw PDFs; Google's viewer can (needs a public URL)
    return { mode: 'frame', src: `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(full)}` };
  }
  if (isMobile()) {
    if (!openTab(full)) window.location.href = full;
    return { mode: 'tab' };
  }
  return { mode: 'frame', src: full };
}

/** Open a PDF made in the browser (Blob) for viewing. Returns false if blocked. */
export async function viewBlob(blob, name = 'document.pdf') {
  if (hasBridge() && typeof window.AndroidBridge.viewFile === 'function') {
    window.AndroidBridge.viewFile(await blobToBase64(blob), name, blob.type || PDF);
    return true;
  }
  const href = URL.createObjectURL(blob);
  const ok = openTab(href);
  setTimeout(() => URL.revokeObjectURL(href), 60000);
  return ok;
}
