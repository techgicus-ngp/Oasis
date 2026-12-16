// lib/quote.js — the arithmetic behind a quotation, and nothing else.

import { getAuth } from 'firebase/auth';
import { sessionUid, sessionUser } from './Session';

/**
 * The form holds only what the user TYPED, and derive() computes everything
 * else on each render.
 *
 * Arithmetic follows the Oasis 38 quotation format:
 *
 *   Down payment      = total × plan% − booking
 *   Loan amount       = total − booking − down payment
 *   Stamp+Reg+DSC     = stamp duty + registration + DSC
 *   Admin total       = legal fees + maintenance            (ONLY these two)
 *   Grand/Final total = total plot amount + Stamp+Reg+DSC + admin total
 *
 * Three fields are both computed AND editable — total, down payment and
 * admin total. Each carries an "edited" flag: false means derive owns it,
 * true means the user has taken it over.
 */

const num = (v, d = 0) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : d;
};

export const AGREEMENT_PCT = 0.20;
export const REG_CAP = 3000000;      // ₹30 lakh
export const REG_PCT = 0.01;
export const REG_FIXED = 30000;

export const BOOKING_DEFAULT = 51000;
export const MUTATION_DEFAULT = 15000;   // shown as "Legal Fees"
export const SOCIETY_DEFAULT = 13500;    // shown as "Maintenance"
export const DSC_DEFAULT = 0;
export const STAMP_PCT_DEFAULT = 6;

export const DOWN_PAYMENT_OPTIONS = ['10%', '20%', '25%'];
export const DOWN_PAYMENT_DEFAULT = '20%';

/** The signed-in user's id: passed-in user, then localStorage, else ''. */
export const userUid = (user) =>
  user?.uid || user?.id || getAuth().currentUser?.uid || sessionUid();
/** 1% up to ₹30L, a flat ₹30,000 above it. */
export const autoRegistration = (total) => (
  total <= REG_CAP ? total * REG_PCT : REG_FIXED
);

/** Admin total = legal fees + maintenance. Nothing else goes in it. */
export const adminOf = (legalFees, maintenance) => num(legalFees) + num(maintenance);

/** yyyy-mm-dd for <input type="date">; '' for nothing. */
export const dateIn = (d) => {
  if (!d) return '';
  const x = d.toDate ? d.toDate() : new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
};

export const dateOut = (s) => (s ? new Date(`${s}T00:00:00`) : null);

export function emptyForm({ plotNo = '', areaSqft = 0, projectName = '' } = {}) {
  return {
    customerName: '',
    mobileNumber: '',
    email: '',
    address: '',
    projectName,
    plotDimensions: '',
    plotFacing: '',
    plotNumber: plotNo,
    plotSize: areaSqft ? String(Number(areaSqft.toFixed(2))) : '',
    ratePerSqFt: '',
    bookingAmount: String(BOOKING_DEFAULT),
    downPaymentOption: DOWN_PAYMENT_DEFAULT,
    downPaymentPercent: String(parseFloat(DOWN_PAYMENT_DEFAULT)),
    downPayment: '',
    stampDutyPercent: String(STAMP_PCT_DEFAULT),
    dsc: String(DSC_DEFAULT),
    mutation: String(MUTATION_DEFAULT),
    societyCharges: String(SOCIETY_DEFAULT),
    totalPlotAmount: '',
    adminTotal: '',
    quotationDate: dateIn(new Date()),
    // Not shown in the Oasis format; kept so old records round-trip.
    bookingDate: '',
    downPaymentDate: '',
    saleDeedDate: '',
    totalEdited: false,
    downPaymentEdited: false,
    adminEdited: false,
  };
}

/** Everything computed, in one pass, from what the user typed. */
export function derive(f) {
  const size = num(f.plotSize);
  const rate = num(f.ratePerSqFt);
  const booking = num(f.bookingAmount);
  const sdPct = num(f.stampDutyPercent, 0);
  const dsc = num(f.dsc);
  const mutation = num(f.mutation);      // legal fees
  const society = num(f.societyCharges); // maintenance

  const total = f.totalEdited ? num(f.totalPlotAmount) : size * rate;
  const agreement = total * AGREEMENT_PCT;

  // Plan % of the total, less the booking already paid.
  const pct = num(f.downPaymentOption, num(DOWN_PAYMENT_DEFAULT)) / 100;
  const autoDown = Math.max(0, total * pct - booking);
  const down = f.downPaymentEdited ? num(f.downPayment) : autoDown;

  const loan = Math.max(0, total - booking - down);

  // Government charges — shown on their own line, NOT part of admin total.
  const stampDuty = (total * sdPct) / 100;
  const registration = autoRegistration(total);
  const stampRegTotal = stampDuty + registration + dsc;

  // Admin total = legal fees + maintenance only.
  const autoAdmin = adminOf(mutation, society);
  const adminTotal = f.adminEdited ? num(f.adminTotal) : autoAdmin;

  return {
    total,
    agreement,
    booking,
    autoDown,
    down,
    loan,
    balance: loan,               // older callers read `balance`
    stampDutyPercent: sdPct,
    stampDuty,
    registration,
    dsc,
    stampRegTotal,
    mutation,
    society,
    autoAdmin,
    adminTotal,
    // Admin no longer carries stamp/registration/DSC, so they are added
    // here separately — otherwise they would drop out of the grand total.
    finalTotal: total + stampRegTotal + adminTotal,
  };
}

/* ── DATE SERIALISATION ───────────────────────────────────────────────── */
const pad = (n, w = 2) => String(n).padStart(w, '0');

const isoLocal = (d) => (d instanceof Date && !Number.isNaN(d.getTime())
  ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    + `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  : null);

const DATE_KEYS = ['quotationDate', 'bookingDate', 'downPaymentDate', 'saleDeederDate'];

export const serializeDates = (doc) => {
  const out = { ...doc };
  DATE_KEYS.forEach((k) => { out[k] = isoLocal(out[k]); });
  return out;
};

/**
 * The record shape. Keys match QuotationModel.toMap, including the
 * `saleDeederDate` typo. Run through serializeDates() before writing.
 * Callers must refuse to save when userUid() is empty.
 */
export function toDoc(f, d, user) {
  const stored = sessionUser();
  return {
    customerName: (f.customerName || '').trim(),
    mobileNumber: (f.mobileNumber || '').trim(),
    email: (f.email || '').trim(),
    address: (f.address || '').trim(),
    projectName: (f.projectName || '').trim(),
    plotNumber: (f.plotNumber || '').trim(),
    plotDimensions: (f.plotDimensions || '').trim(),
    plotFacing: (f.plotFacing || '').trim(),
    plotSize: num(f.plotSize),
    ratePerSqFt: num(f.ratePerSqFt),
    totalPlotAmount: d.total,
    bookingAmount: d.booking,
    downPayment: d.down,
    downPaymentOption: f.downPaymentOption,
    loanAmount: d.loan,
    stampDutyPercent: d.stampDutyPercent,
    stampDutyAmount: d.stampDuty,
    registrationPercent: d.total <= REG_CAP ? REG_PCT * 100 : 0,
    registrationAmount: d.registration,
    dsc: d.dsc,
    mutation: d.mutation,
    societyCharges: d.society,
    adminTotal: d.adminTotal,
    finalTotalAmount: d.finalTotal,
    quotationDate: dateOut(f.quotationDate) || new Date(),
    bookingDate: dateOut(f.bookingDate),
    downPaymentDate: dateOut(f.downPaymentDate),
    saleDeederDate: dateOut(f.saleDeedDate),
    createdByUid: userUid(user),
    createdByName: user?.name || user?.displayName || stored?.name || '',
  };
}

/* "25%" / "25" / 25 → 25; nothing usable → null */
const pctOf = (v) => {
  const n = parseFloat(String(v ?? '').replace('%', ''));
  return Number.isFinite(n) ? n : null;
};

const asDate = (v) => {
  if (!v) return null;
  const x = v.toDate ? v.toDate() : new Date(v);
  return Number.isNaN(x.getTime()) ? null : x;
};

const inferOption = (down, total) => {
  if (!(down > 0) || !(total > 0)) return DOWN_PAYMENT_DEFAULT;
  const pct = (down / total) * 100;
  return DOWN_PAYMENT_OPTIONS.find((o) => Math.abs(parseFloat(o) - pct) < 0.5)
    || DOWN_PAYMENT_DEFAULT;
};

/**
 * Older records saved admin total WITH stamp duty, registration and DSC
 * inside it. Spot those so they can be shown and reopened the new way.
 */
const isOldStyleAdmin = (admin, legal, maintenance, stamp, reg, dsc) => (
  stamp + reg + dsc > 0.5
  && Math.abs(admin - (legal + maintenance + stamp + reg + dsc)) < 1
);

/** Firestore record → the plain object the document renderer wants. */
export function fromDoc(data, id) {
  const total = Number(data.totalPlotAmount) || 0;
  const down = Number(data.downPayment) || 0;
  const stamp = Number(data.stampDutyAmount) || 0;
  const reg = Number(data.registrationAmount) || 0;
  const dsc = Number(data.dsc) || 0;
  const legal = Number(data.mutation) || 0;
  const maintenance = Number(data.societyCharges) || 0;
  const storedAdmin = Number(data.adminTotal) || 0;

  // Admin total is legal + maintenance only. Old-style records (stamp etc.
  // folded in) are corrected here; a genuine manual override is kept.
  const admin = isOldStyleAdmin(storedAdmin, legal, maintenance, stamp, reg, dsc) || !storedAdmin
    ? legal + maintenance
    : storedAdmin;

  return {
    id,
    customerName: data.customerName || '',
    mobileNumber: data.mobileNumber || '',
    email: data.email || '',
    address: data.address || '',
    projectName: data.projectName || '',
    plotNumber: data.plotNumber || '',
    plotDimensions: data.plotDimensions || '',
    plotFacing: data.plotFacing || '',
    plotSize: Number(data.plotSize) || 0,
    ratePerSqFt: Number(data.ratePerSqFt) || 0,
    totalPlotAmount: total,
    bookingAmount: Number(data.bookingAmount) || 0,
    downPayment: down,
    downPaymentOption: data.downPaymentOption || inferOption(down, total),
    downPaymentPercent: pctOf(data.downPaymentPercent)
      ?? pctOf(data.downPaymentOption)
      ?? pctOf(inferOption(down, total)),
    loanAmount: Number(data.loanAmount) || 0,
    stampDutyPercent: Number(data.stampDutyPercent) || 0,
    stampDutyAmount: stamp,
    registrationAmount: reg,
    dsc,
    stampRegTotal: stamp + reg + dsc,
    mutation: legal,
    societyCharges: maintenance,
    adminTotal: admin,
    // Same grand total for old and new records: plot + govt charges + admin.
    finalTotalAmount: total + stamp + reg + dsc + admin,
    quotationDate: asDate(data.quotationDate) || new Date(),
    bookingDate: asDate(data.bookingDate),
    downPaymentDate: asDate(data.downPaymentDate),
    saleDeederDate: asDate(data.saleDeederDate),
    createdByUid: data.createdByUid || data.employeeId || '',
    createdByName: data.createdByName || '',
    mapId: data.mapId || '',
    plotId: data.plotId || '',
  };
}

/** An existing record back into form state, for editing. */
export function toForm(q) {
  const autoAdmin = adminOf(q.mutation, q.societyCharges);
  return {
    ...emptyForm(),
    customerName: q.customerName,
    mobileNumber: q.mobileNumber,
    email: q.email || '',
    address: q.address,
    projectName: q.projectName,
    plotNumber: q.plotNumber,
    plotDimensions: q.plotDimensions || '',
    plotFacing: q.plotFacing || '',
    plotSize: String(q.plotSize || ''),
    ratePerSqFt: String(q.ratePerSqFt || ''),
    bookingAmount: String(q.bookingAmount || 0),
    downPayment: String(q.downPayment || 0),
    stampDutyPercent: String(q.stampDutyPercent ?? STAMP_PCT_DEFAULT),
    dsc: String(q.dsc || 0),
    mutation: String(q.mutation || 0),
    societyCharges: String(q.societyCharges || 0),
    totalPlotAmount: String(q.totalPlotAmount || 0),
    adminTotal: String(q.adminTotal || 0),
    quotationDate: dateIn(q.quotationDate),
    bookingDate: dateIn(q.bookingDate),
    downPaymentDate: dateIn(q.downPaymentDate),
    saleDeedDate: dateIn(q.saleDeederDate),
    downPaymentOption: q.downPaymentOption || DOWN_PAYMENT_DEFAULT,
    downPaymentPercent: String(
      pctOf(q.downPaymentPercent) ?? pctOf(q.downPaymentOption) ?? parseFloat(DOWN_PAYMENT_DEFAULT),
    ),
    totalEdited: true,
    downPaymentEdited: true,
    // Admin stays tied to legal + maintenance unless the saved value was a
    // real manual override, so editing either fee updates the admin total.
    adminEdited: Math.abs(num(q.adminTotal) - autoAdmin) > 0.5,
  };
}