import { doc, getDocFromServer, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/config';
import { SHARE_LINKS, SHARE_TOKEN_PARAM } from './share';

/* ── CHECKING A SHARED LINK (the public route) ───────────────────────
   Links are MADE in lib/share.js. This file only checks them, and
   starts the 24 h on the first open with the SERVER's time, so a wrong
   phone clock can't stretch it. After 24 h Firestore rules refuse the
   token, so a reload cannot bring the map back.

   THE TOKEN IS REMEMBERED. Opening a plot changes the URL to
   /share/maps/:id/104, and that navigation drops `?k=`. Without a copy
   kept on the device, a refresh after that saw no token and said
   "Link not valid" even though the 24 h were not over. So the first
   good open stores the token for that map, and every later check uses
   it when the URL no longer carries one. It stops working on its own
   once the 24 h are up, because Firestore refuses it then. */

export const SHARE_TTL_MS = 24 * 60 * 60 * 1000;

const STORE_PREFIX = 'shareToken:';

const remember = (mapId, token) => {
  try {
    localStorage.setItem(STORE_PREFIX + mapId, token);
  } catch (err) {
    /* private mode / storage blocked — the URL token still works */
  }
};

const recalled = (mapId) => {
  try {
    return localStorage.getItem(STORE_PREFIX + mapId);
  } catch (err) {
    return null;
  }
};

const forget = (mapId) => {
  try {
    localStorage.removeItem(STORE_PREFIX + mapId);
  } catch (err) {
    /* nothing to do */
  }
};

/** Reads the token from the current URL. */
export function tokenFromUrl() {
  try {
    return new URLSearchParams(window.location.search).get(SHARE_TOKEN_PARAM);
  } catch (err) {
    return null;
  }
}

/** The token for this map: the URL's if it has one (a newer link
    wins), otherwise the one remembered from the first open. */
export function tokenFor(mapId) {
  return tokenFromUrl() || recalled(mapId);
}

const isDenied = (e) => e && e.code === 'permission-denied';

/**
 * Resolves to one of:
 *   { state: 'valid', expiresAt }   ms since epoch
 *   { state: 'expired' }
 *   { state: 'invalid' }            no token, unknown token, wrong map
 */
export async function openShareLink(token, mapId) {
  if (!token) return { state: 'invalid' };
  const ref = doc(db, SHARE_LINKS, token);

  let snap;
  try {
    snap = await getDocFromServer(ref);
  } catch (e) {
    if (isDenied(e)) return { state: 'expired' };
    throw e;
  }
  if (!snap.exists() || snap.data().mapId !== mapId) {
    if (recalled(mapId) === token) forget(mapId);
    return { state: 'invalid' };
  }

  let opened = snap.data().firstOpenedAt;

  /* First open: start the clock. If two people open at once the rules
     let only one write win; the other just reads the stored time. */
  if (!opened) {
    try {
      await updateDoc(ref, { firstOpenedAt: serverTimestamp() });
    } catch (e) {
      if (!isDenied(e)) throw e;
    }
    try {
      snap = await getDocFromServer(ref);
    } catch (e) {
      if (isDenied(e)) return { state: 'expired' };
      throw e;
    }
    opened = snap.data().firstOpenedAt;
  }

  if (!opened || typeof opened.toMillis !== 'function') return { state: 'invalid' };

  const expiresAt = opened.toMillis() + SHARE_TTL_MS;
  if (Date.now() >= expiresAt) return { state: 'expired' };

  remember(mapId, token);
  return { state: 'valid', expiresAt };
}