// lib/share.js
import { collection, doc, setDoc, serverTimestamp } from 'firebase/firestore';
/* CHANGE this path to wherever your app exports its Firebase `db` / `auth`. */
import { db} from '../firebase/config';
import { sessionUid } from '../services/authService';
import { openExternal, shareTextNative } from './fileShare';
//
// One place that knows what a shareable map URL looks like. The card
// button, the public route in main.jsx and the Firestore rules all have
// to agree on this shape, so it is written once here rather than three
// times in three files.
//
//   /share/maps/:mapId?k=<token>
//
// Every share makes a NEW token: a doc in `shareLinks`. The link works
// for 24 h from the first time anyone opens it (the server stamps that
// time; Firestore rules refuse the token afterwards). ShareGate on the
// public route does the checking — see lib/shareLinks.js.

export const SHARE_ROOT = '/share/maps';
export const SHARE_TOKEN_PARAM = 'k';
export const SHARE_LINKS = 'shareLinks';

export const mapShareUrl = (mapId, token) =>
  `${window.location.origin}${SHARE_ROOT}/${encodeURIComponent(mapId)}` +
  (token ? `?${SHARE_TOKEN_PARAM}=${encodeURIComponent(token)}` : '');

/**
 * Makes a fresh 24 h link. The URL is returned at once: the doc id is
 * generated on the device, so nothing waits on the network before the
 * share sheet opens (iOS Safari refuses navigator.share after an
 * await). `saved` resolves once the token is stored.
 */
export function createMapLink(map) {
  const ref = doc(collection(db, SHARE_LINKS)); // 20-char random id
  const saved = setDoc(ref, {
    mapId: map.id,
    mapName: map.name || '',
    createdAt: serverTimestamp(),
    createdBy: sessionUid(),
    firstOpenedAt: null,
  });
  return { url: mapShareUrl(map.id, ref.id), token: ref.id, saved };
}

/**
 * Hand a map link to whatever the device offers.
 *
 * Native sheet first: on Android Chrome and iOS Safari that lists
 * WhatsApp alongside everything else the customer actually uses, which
 * is better than forcing one app. wa.me is the desktop fallback — with
 * no phone number in the URL it opens WhatsApp's own contact picker,
 * which is what a salesman wants anyway.
 *
 * navigator.share needs HTTPS and a real user gesture, so it will not
 * fire from a timeout, and it is absent on plain http://localhost.
 * Local testing therefore always exercises the wa.me path.
 *
 * Returns 'shared' | 'cancelled' | 'whatsapp' | 'failed'. 'failed'
 * means the link could not be stored, so it will not open.
 */
export async function shareMap(map) {
  const { url, saved } = createMapLink(map);
  const name = map.name || 'Layout map';
  const label = `${name} (link valid 24 hours)`;
  const text = `${label}\n${url}`;

  let result;

  // the Android app: its own share sheet (a WebView has none)
  if (shareTextNative(text, { title: name })) {
    result = 'shared';
  } else if (navigator.share) {
    try {
      await navigator.share({ title: name, text: label, url });
      result = 'shared';
    } catch (err) {
      // The customer closing the sheet is not a failure — stop here
      // rather than shoving WhatsApp at them a second time.
      if (err?.name === 'AbortError') result = 'cancelled';
      // anything else: fall through
    }
  }

  if (!result) {
    openExternal(`https://wa.me/?text=${encodeURIComponent(text)}`);
    result = 'whatsapp';
  }

  // A cancelled share leaves an unused token behind; it never starts
  // its clock and is harmless. A failed save means the link is dead.
  try {
    await saved;
  } catch (err) {
    return 'failed';
  }
  return result;
}

/** "Copy link": makes a fresh 24 h link. Throws if the clipboard is
    blocked or the link could not be stored. */
export async function copyMapLink(map) {
  const { url, saved } = createMapLink(map);
  await navigator.clipboard.writeText(url);
  await saved;
  return url;
}