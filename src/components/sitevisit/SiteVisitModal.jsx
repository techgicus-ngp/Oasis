import React, { useEffect, useRef, useState } from 'react';
import Eyebrow from '../ui/Eyebrow';
import { ACCENT, HAIR, MONO, PANEL, SANS } from '../../theme/tokens';
import {
  compressToBase64, emptyVisitForm, getPosition, selfieSrc, toDoc, validateVisit,
} from '../../lib/SiteVisit';
import { createSiteVisit } from '../../services/Sitevisitservice';
import '../../styles/Quotationmodal.css';
import '../../styles/Sitevisitmodal.css';

/**
 * New site visit — the same dialog as QuotationModal: customer, site,
 * selfie with the customer, GPS fix, then save to `sitevisitoasis`.
 * Opened from a plot, the plot number and project arrive pre-filled.
 */

const GREEN = '#8CC98F';
const GREEN_DIM = 'rgba(140,201,143,0.55)';

// Outside the modal so each input keeps focus while typing.
function Field({
  label, name, value, onChange, error, type, mode, readOnly, autoComplete, placeholder,
}) {
  return (
    <label className="qm-field">
      <Eyebrow style={{ marginBottom: 5 }}>{label}</Eyebrow>
      <input
        className={`qm-input${readOnly ? ' qm-input--readonly' : ''}${error ? ' is-invalid' : ''}`}
        name={name}
        value={value ?? ''}
        onChange={onChange}
        type={type}
        inputMode={mode}
        autoComplete={autoComplete}
        placeholder={placeholder}
        readOnly={readOnly}
      />
      {error && <span className="sv-field-error">{error}</span>}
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

export default function SiteVisitModal({
  user, plot, map, projectName = '', onClose, onSaved,
}) {
  const project = (projectName || map?.name || '').trim();

  const [f, setF] = useState(() => emptyVisitForm({
    projectName: project, plotNo: plot?.name || '',
  }));
  const [errors, setErrors] = useState({});
  const [selfie, setSelfie] = useState('');
  const [pos, setPos] = useState(null);
  const [locating, setLocating] = useState(false);
  const [saveState, setSaveState] = useState('idle');   // idle|saving|saved|failed
  const [err, setErr] = useState('');

  const dialogRef = useRef(null);
  const fileRef = useRef(null);
  const projectTouched = useRef(false);

  // The map document can arrive after mount; fill the project when it does.
  useEffect(() => {
    if (!project || projectTouched.current) return;
    setF((s) => (s.projectInterest.trim() ? s : { ...s, projectInterest: project }));
  }, [project]);

  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // Focus the first field and close on Escape. Mount only.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    dialog.querySelector('input:not([readonly])')?.focus();
    const onKeyDown = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    dialog.addEventListener('keydown', onKeyDown);
    return () => dialog.removeEventListener('keydown', onKeyDown);
  }, []);

  const set = (k) => (e) => {
    const { value } = e.target;
    setF((s) => ({ ...s, [k]: value }));
    if (errors[k]) setErrors((s) => ({ ...s, [k]: '' }));
  };

  const takeSelfie = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';            // the same photo can be picked again
    if (!file) return;
    try {
      setSelfie(await compressToBase64(file));
      setErr('');
    } catch (ex) {
      setErr(ex.message);
    }
  };

  const locate = async () => {
    setLocating(true);
    try {
      setPos(await getPosition());
      setErr('');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    const check = validateVisit(f, { selfie, pos, user });
    setErrors(check.errors);
    if (check.message) {
      setErr(check.message);
      return;
    }
    setErr('');
    setSaveState('saving');
    try {
      const data = toDoc(f, { selfie, pos, user });
      const id = await createSiteVisit(data);
      setSaveState('saved');
      if (onSaved) onSaved({ ...data, id, visitDate: new Date(data.visitDate) });
      setTimeout(() => onCloseRef.current(), 900);
    } catch (ex) {
      setSaveState('failed');
      setErr(ex?.message || 'Firestore refused the write.');
    }
  };

  const saveLabel = {
    idle: 'Save visit', saving: 'Saving…', saved: 'Saved', failed: 'Try again',
  }[saveState];

  return (
    <div onClick={onClose} role="presentation" className="qm-overlay">
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="New site visit"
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
        <Eyebrow>Site visit</Eyebrow>
        <div className="qm-title">
          {f.plotNumber ? `PLOT ${f.plotNumber}` : 'NEW VISIT'}
          {f.projectInterest ? ` · ${f.projectInterest.toUpperCase()}` : ''}
        </div>

        <Section title="Customer details">
          <div className="qm-grid">
            <Field
              label="Name"
              name="customerName"
              value={f.customerName}
              onChange={set('customerName')}
              error={errors.customerName}
              autoComplete="name"
            />
            <Field
              label="Mobile"
              name="customerPhone"
              value={f.customerPhone}
              onChange={set('customerPhone')}
              error={errors.customerPhone}
              type="tel"
              mode="numeric"
              autoComplete="tel"
              placeholder="9876543210"
            />
          </div>
        </Section>

        <Section title="Site details">
          <div className="qm-grid">
            <Field
              label="Project"
              name="projectInterest"
              value={f.projectInterest}
              onChange={(e) => {
                projectTouched.current = true;
                set('projectInterest')(e);
              }}
              error={errors.projectInterest}
            />
            <Field
              label="Plot no."
              name="plotNumber"
              value={f.plotNumber}
              onChange={set('plotNumber')}
              readOnly={!!plot}
            />
          </div>
          <label className="qm-field" style={{ marginTop: 10 }}>
            <Eyebrow style={{ marginBottom: 5 }}>Remarks</Eyebrow>
            <textarea
              className="qm-input qm-textarea"
              name="remarks"
              value={f.remarks}
              onChange={set('remarks')}
              placeholder="Customer feedback, requirements…"
            />
          </label>
        </Section>

        <Section title="Selfie with customer">
          <div className="sv-capture">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="user"
              hidden
              onChange={takeSelfie}
            />
            {selfie && <img className="sv-selfie" src={selfieSrc(selfie)} alt="Selfie with customer" />}
            <button
              type="button"
              className="qm-btn qm-btn--outline"
              onClick={() => fileRef.current?.click()}
            >
              {selfie ? 'Retake selfie' : 'Take selfie'}
            </button>
          </div>
        </Section>

        <Section title="Site location">
          <div className="sv-capture">
            {pos && (
              <span className="sv-coords">
                {pos.latitude.toFixed(6)}, {pos.longitude.toFixed(6)}
              </span>
            )}
            <button
              type="button"
              className="qm-btn qm-btn--outline"
              onClick={locate}
              disabled={locating}
            >
              {locating ? 'Locating…' : pos ? 'Recapture location' : 'Capture location'}
            </button>
          </div>
        </Section>

        {err && <div className="qm-error" role="alert">{err}</div>}

        <div className="qm-actions">
          <button
            type="button"
            onClick={save}
            disabled={saveState === 'saving' || saveState === 'saved'}
            className={`qm-btn qm-btn--primary${saveState === 'saved' ? ' is-saved' : ''}`}
          >
            {saveLabel}
          </button>
          <button type="button" onClick={onClose} className="qm-btn qm-btn--ghost">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}