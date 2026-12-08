// lib/SiteVisit.jsx — the data behind a site visit, and nothing else.
//
// Same role as lib/Quote.js for quotations: form state in, Firestore
// record out, and back again. The screens never build a record by hand.

import { sessionUid, sessionUser } from './Session';

/** The signed-in user's id: passed-in user, then localStorage, else ''. */
export const visitUid = (user) => user?.uid || user?.id || sessionUid();

export const visitUserName = (user) => (
  user?.name || user?.displayName || sessionUser()?.name || ''
);

export function emptyVisitForm({ projectName = '', plotNo = '' } = {}) {
  return {
    customerName: '',
    customerPhone: '',
    projectInterest: projectName,
    plotNumber: plotNo,
    remarks: '',
  };
}

/** Field errors plus the first blocking message, or {} when it can be saved. */
export function validateVisit(f, { selfie, pos, user } = {}) {
  const errors = {};
  if (!(f.customerName || '').trim()) errors.customerName = 'Required';
  const digits = (f.customerPhone || '').replace(/\D/g, '');
  if (!digits) errors.customerPhone = 'Required';
  else if (digits.length < 10) errors.customerPhone = 'Enter a valid phone number';
  if (!(f.projectInterest || '').trim()) errors.projectInterest = 'Required';

  let message = '';
  if (Object.keys(errors).length) message = 'Fill in the highlighted fields.';
  else if (!selfie) message = 'Take a selfie with the customer.';
  else if (!pos) message = 'Capture the site location.';
  else if (!visitUid(user)) message = 'Not signed in properly — reload the page and sign in.';
  return { errors, message };
}

/** The record shape written to Firestore (keys match SiteVisitModel.toMap). */
export function toDoc(f, { selfie, pos, user }) {
  return {
    employeeId: visitUid(user),
    employeeName: visitUserName(user),
    customerName: (f.customerName || '').trim(),
    customerPhone: (f.customerPhone || '').trim(),
    projectInterest: (f.projectInterest || '').trim(),
    plotNumber: (f.plotNumber || '').trim(),
    remarks: (f.remarks || '').trim(),
    selfieBase64: selfie || '',
    latitude: pos?.latitude ?? 0,
    longitude: pos?.longitude ?? 0,
    locationAddress: pos
      ? `${pos.latitude.toFixed(6)}, ${pos.longitude.toFixed(6)}`
      : '',
    visitDate: new Date().toISOString(),
  };
}

const asDate = (v) => {
  if (!v) return null;
  const x = typeof v?.toDate === 'function' ? v.toDate() : new Date(v);
  return Number.isNaN(x.getTime()) ? null : x;
};

/** Firestore record → the plain object the screens use. */
export function fromDoc(m, id) {
  return {
    id,
    employeeId: m.employeeId ?? '',
    employeeName: m.employeeName ?? '',
    customerName: m.customerName ?? '',
    customerPhone: m.customerPhone ?? '',
    projectInterest: m.projectInterest ?? '',
    plotNumber: m.plotNumber ?? '',
    remarks: m.remarks ?? '',
    selfieBase64: m.selfieBase64 ?? '',
    latitude: Number(m.latitude) || 0,
    longitude: Number(m.longitude) || 0,
    locationAddress: m.locationAddress ?? '',
    visitDate: asDate(m.visitDate) || new Date(),
  };
}

/** Downscale + JPEG @ 0.6; base64 without the data: prefix. */
export function compressToBase64(file, maxSide = 1280, quality = 0.6) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality).split(',')[1]);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read the image.'));
    };
    img.src = url;
  });
}

/** One GPS fix as a promise. */
export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      (err) => reject(new Error(err.code === 1
        ? 'Location permission denied. Enable it in browser settings.'
        : `Location error: ${err.message}`)),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

export const selfieSrc = (b64) => (b64 ? `data:image/jpeg;base64,${b64}` : '');

export const mapsUrl = (v) => `https://www.google.com/maps?q=${v.latitude},${v.longitude}`;

export const visitDateTime = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});