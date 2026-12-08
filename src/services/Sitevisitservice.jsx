// services/Sitevisitservice.jsx — Oasis site visits in Firestore.

import {
  collection, doc, getDoc, setDoc, deleteDoc, onSnapshot, query, where, orderBy,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { fromDoc } from '../lib/SiteVisit';

// Oasis site visits live in their own collection.
export const SITE_VISITS_COLLECTION = 'sitevisitoasis';

const col = () => collection(db, SITE_VISITS_COLLECTION);

const subscribe = (q, cb, onError) => onSnapshot(
  q,
  (snap) => cb(snap.docs.map((d) => fromDoc(d.data(), d.id))),
  onError,
);

/** Write a visit; returns the new document id. */
export async function createSiteVisit(data) {
  const ref = doc(col());
  await setDoc(ref, { ...data, id: ref.id });
  return ref.id;
}

/* Newest first. Sorting here instead of with orderBy() means the
   employee query needs no composite index in Firestore. */
const newestFirst = (list) => [...list].sort((a, b) => b.visitDate - a.visitDate);

/** One employee's visits, newest first. No composite index needed. */
export const watchEmployeeSiteVisits = (employeeId, cb, onError) => subscribe(
  query(col(), where('employeeId', '==', employeeId)),
  (list) => cb(newestFirst(list)),
  onError,
);

/** Every visit, newest first (admin). */
export const watchAllSiteVisits = (cb, onError) => subscribe(
  query(col(), orderBy('visitDate', 'desc')),
  cb,
  onError,
);

/** One visit by id, or null if it does not exist (for /sitevisits/:id). */
export async function getSiteVisit(id) {
  const snap = await getDoc(doc(db, SITE_VISITS_COLLECTION, id));
  return snap.exists() ? fromDoc(snap.data(), snap.id) : null;
}

export const deleteSiteVisit =(id) => deleteDoc(doc(db, SITE_VISITS_COLLECTION, id));