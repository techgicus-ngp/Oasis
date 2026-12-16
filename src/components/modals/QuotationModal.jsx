import React, {
  useEffect, useId, useMemo, useRef, useState,
} from 'react';
import { getAuth } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import Eyebrow from '../ui/Eyebrow';
import { inr } from '../../lib/units';
import { ACCENT, HAIR, MONO, PANEL, SANS } from '../../theme/tokens';
import {
  derive, emptyForm, toDoc, toForm, userUid, serializeDates,
} from '../../lib/Quote';
import { createQuotation, updateQuotation } from '../../services/Quotationservice';
import { printQuotation } from '../../lib/quotationHtml';
import useQuotationPdf from '../../hooks/useQuotationPdf';
import { db } from '../../firebase/config';   // ← use the same db import as Quotationservice
import '../../styles/Quotationmodal.css';

/**
 * The quotation form, laid out to match the printed Oasis 38 sheet:
 * Customer → Project → 1. Plot Amount → 2. Stamp Duty & Registration →
 * 3. Administrative Charges → summary.
 *
 * Plot number and size arrive read-only from the clicked plot. Computed
 * values show in green and stay editable; overriding one sets its flag
 * and the ↺ hands it back to the formula.
 */

const GREEN = '#8CC98F';
const GREEN_DIM = 'rgba(140,201,143,0.55)';

const FACING_OPTIONS = [
  'East', 'West', 'North', 'South',
  'North-East', 'North-West', 'South-East', 'South-West',
];

/* Email, facing and dimensions are plain text fields. They are merged in
   here rather than in lib/Quote so toForm/toDoc don't drop them. */
const EXTRA_FIELDS = ['email', 'plotFacing', 'plotDimensions', 'downPaymentPercent', 'plotSizeSqm'];

const DEFAULT_DOWN_PCT = 20;

/* "20%" / "20" / 20 → 20; anything unusable → null */
const toPct = (v) => {
  const n = parseFloat(String(v ?? '').replace('%', ''));
  return Number.isFinite(n) ? n : null;
};

const withExtras = (data, src) => EXTRA_FIELDS.reduce(
  (acc, k) => ({ ...acc, [k]: (src?.[k] ?? '').toString().trim() }),
  data,
);

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

/* AREA (ft²) exactly as the admin saved it on the plot doc — the same
   value DetailPanel shows. No conversion from m². */
const SQFT_KEY = /(sq_?ft|ft2|ft²|sqfeet|square_?feet|areaft)/i;
const SQM_KEY = /(sq_?m(?!i)|m2|m²|sqmeter|areasqm|aream2)/i;

const readStored = (d, re) => {
  if (!d || typeof d !== 'object') return null;
  for (const key of Object.keys(d)) {
    if (!re.test(key)) continue;
    const n = Number(String(d[key] ?? '').replace(/[^0-9.]/g, ''));
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
};

/* Same source DetailPanel uses: the plot's Firestore record on plot.doc,
   filled in by the Flutter app. */
const plotFacingOf = (p) => clean(p?.doc?.facing);
const plotDimensionsOf = (p) => clean(p?.doc?.dimensions);

/* Project name = the map document's `name`, exactly what MapCard shows
   on the maps list. */
const mapNameOf = (m) => (m && typeof m === 'object'
  ? clean(m.name) || clean(m.data?.name) || clean(m.doc?.name)
  : '');

/* The map id, from wherever this page keeps it: the map prop (object or
   bare id), the plot, a saved quotation, or the URL (/maps/<id>). */
const findMapId = (map, plot, existing) => {
  if (typeof map === 'string') return map;
  const fromProps = map?.id || plot?.mapId || plot?.doc?.mapId || existing?.mapId;
  if (fromProps) return String(fromProps);
  if (typeof window !== 'undefined') {
    const m = window.location.pathname.match(/\/maps?\/([^/?#]+)/i);
    if (m) return decodeURIComponent(m[1]);
  }
  return '';
};

// Field components live outside QuotationModal so their identity is stable
// across renders — otherwise every keystroke remounts the focused input.

function Field({
  label, name, value, onChange, type, mode, readOnly, autoComplete,
}) {
  return (
    <label className="qm-field">
      <Eyebrow style={{ marginBottom: 5 }}>{label}</Eyebrow>
      <input
        className={`qm-input${readOnly ? ' qm-input--readonly' : ''}`}
        name={name}
        value={value ?? ''}
        onChange={onChange}
        type={type}
        inputMode={mode}
        autoComplete={autoComplete}
        readOnly={readOnly}
      />
    </label>
  );
}

function Derived({
  label, name, active, displayValue, onChange, onRelease,
}) {
  return (
    <label className="qm-field">
      <span className="qm-field-label-row">
        <Eyebrow style={{ marginBottom: 0 }}>{label}</Eyebrow>
        <button
          type="button"
          onClick={onRelease}
          disabled={!active}
          title="Back to the calculated value"
          className={`qm-auto-toggle${active ? ' is-active' : ''}`}
        >
          {active ? '↺ auto' : 'auto'}
        </button>
      </span>
      <input
        className="qm-input qm-input--auto"
        name={name}
        type="number"
        inputMode="decimal"
        value={displayValue ?? ''}
        onChange={onChange}
      />
    </label>
  );
}

function ReadonlyAuto({ label, value, title }) {
  return (
    <label className="qm-field">
      <Eyebrow style={{ marginBottom: 5 }}>{label}</Eyebrow>
      <input
        className="qm-input qm-input--auto qm-input--dim"
        value={Number.isFinite(value) ? Math.round(value) : ''}
        readOnly
        title={title}
      />
    </label>
  );
}

function Section({ title, children }) {
  return (
    <div className="qm-section">
      <div className="qm-section-title">{title}</div>
      {children}
    </div>
  );
}

/* type="date" only accepts yyyy-MM-dd; normalise whatever arrives. Local
   parts, not toISOString, so IST dates don't slip to the previous day. */
const toDateValue = (v) => {
  if (!v) return '';
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
    const dmy = v.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  const d = typeof v?.toDate === 'function' ? v.toDate() : new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function DateField({
  label, name, value, onChange,
}) {
  const ref = useRef(null);
  const id = useId();

  const open = () => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (typeof el.showPicker !== 'function') return;
    try {
      el.showPicker();
    } catch (e) {
      /* not a direct enough gesture, or already open */
    }
  };

  return (
    <div className="qm-field">
      <label htmlFor={id}>
        <Eyebrow style={{ marginBottom: 5 }}>{label}</Eyebrow>
      </label>
      <span className="qm-date-wrap">
        <input
          ref={ref}
          id={id}
          className="qm-input qm-input--date"
          type="date"
          name={name}
          value={toDateValue(value)}
          onChange={onChange}
          onClick={open}
        />
      </span>
    </div>
  );
}

export default function QuotationModal({
  plot, user, existing, map, projectName = '', onClose, onSaved,
}) {
  const areaSqft = plot ? (readStored(plot.doc, SQFT_KEY) ?? 0) : 0;
  const areaSqm = plot
    ? (readStored(plot.doc, SQM_KEY) ?? (Number(plot.area) > 0 ? Number(plot.area) : 0))
    : 0;
  const project = mapNameOf(map) || clean(projectName) || clean(existing?.projectName);

  const [f, setF] = useState(() => {
    const base = existing
      ? toForm(existing)
      : emptyForm({ plotNo: plot?.name || '', areaSqft, projectName: project });
    return {
      ...base,
      email: existing?.email ?? base.email ?? '',
      plotSizeSqm: plot
        ? (areaSqm ? areaSqm.toFixed(2) : '')
        : String(existing?.plotSizeSqm ?? ''),
      plotFacing: plotFacingOf(plot) || existing?.plotFacing || base.plotFacing || '',
      plotDimensions: plotDimensionsOf(plot) || existing?.plotDimensions || base.plotDimensions || '',
      // 20% unless a saved quotation already has its own percentage.
      downPaymentPercent: String(
        toPct(existing?.downPaymentPercent) ?? toPct(existing?.downPaymentOption) ?? DEFAULT_DOWN_PCT,
      ),
    };
  });
  const [saveState, setSaveState] = useState('idle');   // idle|saving|saved|failed
  const [err, setErr] = useState('');

  // Which values came straight from Firestore (and so are locked).
  const [fromDb, setFromDb] = useState({
    project: !!project, facing: !!plotFacingOf(plot), dimensions: !!plotDimensionsOf(plot),
  });

  /* derive() does the totals; the down payment is worked out here from
     the editable percentage: pct% of the total, less the booking amount.
     A typed-in down payment (downPaymentEdited) still wins. */
  const d = useMemo(() => {
    const base = derive(f);
    const pct = toPct(f.downPaymentPercent) ?? DEFAULT_DOWN_PCT;
    const total = Number(base.total) || 0;
    const booking = Number(base.booking) || 0;
    const down = f.downPaymentEdited
      ? Number(base.down) || 0
      : Math.max(total * (pct / 100) - booking, 0);
    return {
      ...base,
      downPaymentPercent: pct,
      down,
      loan: Math.max(total - booking - down, 0),
    };
  }, [f]);

  // The saved/printed record carries the percentage too.
  const buildDoc = () => ({
    ...withExtras(toDoc(f, d, user), f),
    downPaymentPercent: d.downPaymentPercent,
    downPaymentOption: `${d.downPaymentPercent}%`,
    downPayment: Math.round(d.down),
    loanAmount: Math.round(d.loan),
  });
  const dialogRef = useRef(null);

  const mapId = findMapId(map, plot, existing);
  const plotId = plot?.id || existing?.plotId || '';

  /* Project name = maps/{mapId}.name, the same field MapCard shows.
     Use the map prop if it already has the name; otherwise read the
     maps document once. */
  useEffect(() => {
    const apply = (name) => {
      if (!name) return;
      setF((s) => (s.projectName === name ? s : { ...s, projectName: name }));
      setFromDb((s) => ({ ...s, project: true }));
    };

    const local = mapNameOf(map);
    if (local) { apply(local); return undefined; }
    if (!mapId) {
      console.warn('QuotationModal: no map id found; pass map={map} from the map viewer.');
      return undefined;
    }

    let alive = true;
    getDoc(doc(db, 'maps', mapId))
      .then((snap) => {
        if (!alive) return;
        if (!snap.exists()) {
          console.warn(`QuotationModal: maps/${mapId} not found.`);
          return;
        }
        apply(clean(snap.data().name));
      })
      .catch((e) => console.warn('QuotationModal: could not read map name', e));
    return () => { alive = false; };
  }, [mapId, mapNameOf(map)]);

  /* If the selected plot's record changes while the modal is open,
     follow it, the same way the panel would re-render. */
  useEffect(() => {
    const facing = plotFacingOf(plot);
    const dims = plotDimensionsOf(plot);
    if (!facing && !dims) return;
    setF((s) => ({
      ...s,
      ...(facing ? { plotFacing: facing } : {}),
      ...(dims ? { plotDimensions: dims } : {}),
    }));
    setFromDb((s) => ({
      ...s, facing: s.facing || !!facing, dimensions: s.dimensions || !!dims,
    }));
  }, [plot?.doc?.facing, plot?.doc?.dimensions]);

  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // Focus trap + Escape. Mount only: re-running on a new onClose would
  // steal focus and slam shut any open native date picker.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const getFocusable = () => Array.from(
      dialog.querySelectorAll(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), '
        + 'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );

    getFocusable()[0]?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = getFocusable();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    dialog.addEventListener('keydown', onKeyDown);
    return () => dialog.removeEventListener('keydown', onKeyDown);
  }, []);

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setOverride = (k, flag) => (e) => setF((s) => ({
    ...s, [k]: e.target.value, [flag]: true,
  }));
  const release = (flag) => () => setF((s) => ({ ...s, [flag]: false }));

  const save = async () => {
     console.log('user prop:', user);
    console.log('firebase auth uid:', getAuth().currentUser?.uid);
    console.log('localStorage:', { ...localStorage });
    if (!(f.customerName || '').trim() || !(f.mobileNumber || '').trim()) {
      setErr('Customer name and mobile number are required.');
      return;
    }
    if (!userUid(user)) {
      setErr('Not signed in properly — reload the page and sign in before saving.');
      return;
    }
    const email = (f.email || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErr('That email address does not look right.');
      return;
    }
    setErr('');
    setSaveState('saving');

    const data = buildDoc();
    if (mapId) data.mapId = mapId;
    if (plotId) data.plotId = plotId;

    // Keep the original author on an edit.
    if (existing) {
      data.createdByUid = existing.createdByUid || data.createdByUid;
      data.createdByName = existing.createdByName || data.createdByName;
    }

    try {
      const payload = serializeDates(data);

      // ── DEBUG: remove after the live problem is found ──────────────
      console.log('auth uid:', getAuth().currentUser?.uid);
      console.log('saving as createdByUid:', payload.createdByUid);
      console.log('payload:', payload);
      // ───────────────────────────────────────────────────────────────

      const id = existing?.id
        ? (await updateQuotation(existing.id, payload), existing.id)
        : await createQuotation(payload);
      setSaveState('saved');
      if (onSaved) onSaved({ ...data, id });
      setTimeout(() => setSaveState('idle'), 1600);
    } catch (e) {
      // DEBUG: shows the real Firestore error code in the console
      console.error('SAVE FAILED:', e?.code, e?.message, e);
      setSaveState('failed');
      setErr(e?.code
        ? `${e.code}: ${e.message}`
        : (e?.message || 'Firestore refused the write.'));
    }
  };

  /* What Print, Download and WhatsApp all hand over: the form as it
     stands now, so the PDF matches the screen even before saving. */
  const printable = () => {
    const rec = buildDoc();
    return {
      ...rec,
      id: existing?.id,
      createdByName: existing?.createdByName || rec.createdByName,
    };
  };

  const pdf = useQuotationPdf();

  const print = async () => {
    const ok = await printQuotation(printable());
    if (!ok) setErr('The print window was blocked. Allow pop-ups for this site.');
  };

  const lines = [
    ['Total plot amount', d.total],
    ['Booking amount', d.booking],
    ['Down payment', d.down],
    ['Loan amount', d.loan],
    [`Stamp duty (${Math.round(d.stampDutyPercent)}%)`, d.stampDuty],
    ['Registration', d.registration],
    ['DSC', d.dsc],
    ['Stamp + Reg + DSC total', d.stampRegTotal],
    ['Legal fees', d.mutation],
    ['Maintenance', d.society],
    ['Admin total', d.adminTotal],
  ];

  const saveLabel = {
    idle: existing ? 'Update quotation' : 'Save quotation',
    saving: 'Saving…', saved: 'Saved', failed: 'Try again',
  }[saveState];

  return (
    <div
      onClick={onClose}
      role="presentation"
      className="qm-overlay"
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Quotation for plot ${f.plotNumber}`}
        className="qm-dialog"
        style={{
          '--qm-accent': ACCENT,
          '--qm-hair': HAIR,
          '--qm-panel': PANEL,
          '--qm-mono': MONO,
          '--qm-sans': SANS,
          '--qm-green': GREEN,
          '--qm-green-dim': GREEN_DIM,
        }}
      >
        <Eyebrow>Quotation</Eyebrow>
        <div className="qm-title">
          PLOT {f.plotNumber || '—'}
          {f.plotSize
            ? ` · ${Number(f.plotSize).toLocaleString('en-IN', { maximumFractionDigits: 2 })} SQ FT`
            : ''}
          {f.plotSizeSqm
            ? ` · ${Number(f.plotSizeSqm).toLocaleString('en-IN', { maximumFractionDigits: 2 })} SQ M`
            : ''}
        </div>

        <div className="qm-total">
          <span className="qm-total-label">Final total</span>
          <span className="qm-total-value">{inr(d.finalTotal)}</span>
        </div>

        <Section title="Customer details">
          <div className="qm-grid">
            <Field
              label="Name"
              name="customerName"
              value={f.customerName}
              onChange={set('customerName')}
              autoComplete="name"
            />
            <Field
              label="Mobile"
              name="mobileNumber"
              value={f.mobileNumber}
              onChange={set('mobileNumber')}
              type="tel"
              mode="numeric"
              autoComplete="tel"
            />
            <Field
              label="Email"
              name="email"
              value={f.email}
              onChange={set('email')}
              type="email"
              mode="email"
              autoComplete="email"
            />
          </div>
          <label className="qm-field" style={{ marginTop: 10 }}>
            <Eyebrow style={{ marginBottom: 5 }}>Address</Eyebrow>
            <textarea
              className="qm-input qm-textarea"
              name="address"
              autoComplete="street-address"
              value={f.address ?? ''}
              onChange={set('address')}
            />
          </label>
        </Section>

        <Section title="Project details">
          <div className="qm-grid">
            <Field
              label="Project"
              name="projectName"
              value={f.projectName}
              onChange={set('projectName')}
              readOnly={fromDb.project}
            />
            <Field
              label="Plot no."
              name="plotNumber"
              value={f.plotNumber}
              onChange={set('plotNumber')}
              readOnly={!!plot}
            />
            <Field
              label="Plot size (sq ft)"
              name="plotSize"
              value={f.plotSize}
              onChange={set('plotSize')}
              type="number"
              mode="decimal"
              readOnly={!!plot}
            />
            <Field
              label="Plot size (sq m)"
              name="plotSizeSqm"
              value={f.plotSizeSqm}
              onChange={set('plotSizeSqm')}
              type="number"
              mode="decimal"
              readOnly={!!plot}
            />
            <Field
              label="Dimensions"
              name="plotDimensions"
              value={f.plotDimensions}
              onChange={set('plotDimensions')}
              readOnly={fromDb.dimensions}
            />
            {fromDb.facing ? (
              <Field
                label="Plot facing"
                name="plotFacing"
                value={f.plotFacing}
                readOnly
              />
            ) : (
              <label className="qm-field">
                <Eyebrow style={{ marginBottom: 5 }}>Plot facing</Eyebrow>
                <select
                  className="qm-input"
                  name="plotFacing"
                  value={f.plotFacing ?? ''}
                  onChange={set('plotFacing')}
                >
                  <option value="">Select facing</option>
                  {f.plotFacing && !FACING_OPTIONS.includes(f.plotFacing) && (
                    <option value={f.plotFacing}>{f.plotFacing}</option>
                  )}
                  {FACING_OPTIONS.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </label>
            )}
            <Field
              label="Rate / sq ft"
              name="ratePerSqFt"
              value={f.ratePerSqFt}
              onChange={set('ratePerSqFt')}
              type="number"
              mode="decimal"
            />
            <DateField
              label="Quotation date"
              name="quotationDate"
              value={f.quotationDate}
              onChange={set('quotationDate')}
            />
          </div>
        </Section>

        <Section title="1. Plot amount">
          <div className="qm-grid">
            <Derived
              label="Total plot amount"
              name="totalPlotAmount"
              active={f.totalEdited}
              displayValue={f.totalEdited ? f.totalPlotAmount : Math.round(d.total)}
              onChange={setOverride('totalPlotAmount', 'totalEdited')}
              onRelease={release('totalEdited')}
            />
            <Field
              label="Booking amount"
              name="bookingAmount"
              value={f.bookingAmount}
              onChange={set('bookingAmount')}
              type="number"
              mode="decimal"
            />
            <Field
              label="Down payment % (of total, less booking)"
              name="downPaymentPercent"
              value={f.downPaymentPercent}
              onChange={(e) => setF((s) => ({
                ...s, downPaymentPercent: e.target.value, downPaymentEdited: false,
              }))}
              type="number"
              mode="decimal"
            />
            <Derived
              label="Down payment"
              name="downPayment"
              active={f.downPaymentEdited}
              displayValue={f.downPaymentEdited ? f.downPayment : Math.round(d.down)}
              onChange={setOverride('downPayment', 'downPaymentEdited')}
              onRelease={release('downPaymentEdited')}
            />
            <ReadonlyAuto label="Loan amount" value={d.loan} />
          </div>
        </Section>

        <Section title="2. Stamp duty & registration">
          <div className="qm-grid">
            <Field
              label="Stamp duty %"
              name="stampDutyPercent"
              value={f.stampDutyPercent}
              onChange={set('stampDutyPercent')}
              type="number"
              mode="decimal"
            />
            <ReadonlyAuto label="Stamp duty amount" value={d.stampDuty} />
            <ReadonlyAuto
              label="Registration (1% ≤ ₹30L, else ₹30,000)"
              value={d.registration}
            />
            <Field
              label="DSC"
              name="dsc"
              value={f.dsc}
              onChange={set('dsc')}
              type="number"
              mode="decimal"
            />
            <ReadonlyAuto label="Stamp + Reg + DSC total" value={d.stampRegTotal} />
          </div>
        </Section>

        <Section title="3. Administrative charges">
          <div className="qm-grid">
            <Field
              label="Legal fees"
              name="mutation"
              value={f.mutation}
              onChange={set('mutation')}
              type="number"
              mode="decimal"
            />
            <Field
              label="Maintenance"
              name="societyCharges"
              value={f.societyCharges}
              onChange={set('societyCharges')}
              type="number"
              mode="decimal"
            />
            <Derived
              label="Admin total (incl. stamp + reg + DSC)"
              name="adminTotal"
              active={f.adminEdited}
              displayValue={f.adminEdited ? f.adminTotal : Math.round(d.adminTotal)}
              onChange={setOverride('adminTotal', 'adminEdited')}
              onRelease={release('adminEdited')}
            />
          </div>
        </Section>

        <div className="qm-lines">
          {lines.map(([l, v]) => (
            <div key={l} className="qm-line">
              <span>{l}</span><span>{inr(v)}</span>
            </div>
          ))}
          <div className="qm-line" style={{ fontWeight: 700 }}>
            <span>Grand total</span><span>{inr(d.finalTotal)}</span>
          </div>
        </div>

        {err && (
          <div className="qm-error" role="alert">
            {err}
          </div>
        )}

        {pdf.note && (
          <div className="qm-note" role="status" style={{ fontSize: 12, opacity: 0.8, margin: '10px 0 0' }}>
            {pdf.note}
          </div>
        )}

        <div className="qm-actions">
          <button
            type="button"
            onClick={save}
            disabled={saveState === 'saving'}
            className={`qm-btn qm-btn--primary${saveState === 'saved' ? ' is-saved' : ''}`}
          >
            {saveLabel}
          </button>
          <button
            type="button"
            onClick={() => pdf.whatsapp(printable())}
            disabled={!!pdf.busy}
            className="qm-btn"
            style={{ background: '#25D366', color: '#08321A', border: 'none', fontWeight: 700 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 7 }}><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>
            {pdf.busy === 'whatsapp' ? 'Preparing…' : 'WhatsApp'}
          </button>
          <button
            type="button"
            onClick={() => pdf.download(printable())}
            disabled={!!pdf.busy}
            className="qm-btn qm-btn--outline"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 7 }}><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>
            {pdf.busy === 'download' ? 'Creating…' : 'Download PDF'}
          </button>
          <button type="button" onClick={print} className="qm-btn qm-btn--outline">
            Print
          </button>
          <button type="button" onClick={onClose} className="qm-btn qm-btn--ghost">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}