import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { ACCENT, CANVAS, HAIR, MONO } from "../../theme/tokens";
import {
  absUrl,
  openEmailText,
  openWhatsAppText,
  saveUrl,
  shareFile,
  viewPdf,
} from "../../lib/fileShare";

/* ── PROJECT DOCUMENTS ───────────────────────────────────────────────
   A round button under the compass. Opens a panel listing the PDFs
   (Certificate, Pamphlet, …): View, Download, Share, WhatsApp, Email.

   docs = [{ title, subtitle?, fileName, url }]
   url  = an imported asset, a /public path, or any https URL.

   How each surface behaves is decided in lib/fileShare.js:
     APK (Android app)   the native bridge saves the PDF to Downloads,
                         sends the PDF itself straight to WhatsApp or the
                         mail app, and opens it in the phone's PDF viewer.
     phone browser       the share sheet gets the real PDF file.
     desktop browser     download, and WhatsApp / email open with a link. */

/* Marks UI the map's document-level drag handler must ignore. */
export const MAP_UI_ATTR = { "data-map-ui": "" };

const TEXT = "#E7E1D5";
const MUTED = "rgba(231,225,213,0.6)";
const WA_GREEN = "#25D366";

/* ── icons ─────────────────────────────────────────────────────────── */
const Icon = ({ d, size = 20, color = "currentColor" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ display: "block" }}
    aria-hidden="true"
  >
    {[].concat(d).map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);

const I = {
  folder:
    "M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2.2h8.5A1.5 1.5 0 0 1 21 9.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z",
  pdf: ["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z", "M14 3v5h5"],
  eye: [
    "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ],
  download: ["M12 4v11", "M7 10l5 5 5-5", "M5 20h14"],
  share: ["M12 15V3", "M8 7l4-4 4 4", "M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"],
  mail: ["M4 6h16v12H4z", "M4 7l8 6 8-6"],
  close: ["M6 6l12 12", "M18 6L6 18"],
};

const WhatsAppIcon = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }} aria-hidden="true">
    <path
      fill={WA_GREEN}
      d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"
    />
  </svg>
);

/* All the styling, once, instead of a style object per element per render. */
const CSS = `
.docs-btn{position:absolute;z-index:8;width:52px;height:52px;display:grid;place-items:center;padding:0;
  background:${CANVAS};border:1px solid ${HAIR};border-radius:50%;cursor:pointer;
  box-shadow:0 4px 14px rgba(0,0,0,.35);touch-action:manipulation;-webkit-tap-highlight-color:transparent;
  -webkit-appearance:none;appearance:none}
.docs-btn[aria-expanded="true"]{border-color:${ACCENT}}
.docs-badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;
  background:${ACCENT};color:${CANVAS};font:700 11px/20px ${MONO};text-align:center;border:2px solid ${CANVAS};
  box-sizing:content-box}
.docs-scrim{position:fixed;inset:0;z-index:7}
.docs-panel{position:absolute;z-index:8;width:min(340px,calc(100vw - 24px));max-height:calc(100% - 180px);
  overflow-y:auto;-webkit-overflow-scrolling:touch;background:${CANVAS};border:1px solid ${HAIR};border-radius:16px;
  box-shadow:0 12px 32px rgba(0,0,0,.45);padding:14px;color:${TEXT};font-family:${MONO};box-sizing:border-box;
  animation:docsIn 160ms ease-out}
.docs-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
.docs-h1{font-size:14px;font-weight:700}
.docs-sub{font-size:11px;color:${MUTED};margin-top:2px}
.docs-x{width:34px;height:34px;display:grid;place-items:center;padding:0;background:rgba(255,255,255,.05);
  border:1px solid ${HAIR};border-radius:10px;cursor:pointer;color:${TEXT}}
.docs-card{border:1px solid ${HAIR};border-radius:12px;padding:12px;background:rgba(255,255,255,.03)}
.docs-card+.docs-card{margin-top:10px}
.docs-title{display:flex;align-items:center;gap:10px;width:100%;padding:0;background:none;border:0;color:${TEXT};
  text-align:left;cursor:pointer;font:inherit}
.docs-ic{width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:rgba(230,90,80,.14);flex-shrink:0}
.docs-name{display:block;font-size:13px;font-weight:700}
.docs-desc{display:block;font-size:11px;color:${MUTED};margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.docs-actions{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-top:10px}
.docs-act{display:grid;justify-items:center;gap:4px;padding:8px 0;background:rgba(255,255,255,.04);
  border:1px solid ${HAIR};border-radius:10px;color:${TEXT};cursor:pointer;font:500 10px/1 ${MONO};
  touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.docs-act:disabled{opacity:.5;cursor:default}
.docs-spin{width:18px;height:18px;border:2px solid ${HAIR};border-top-color:${ACCENT};border-radius:50%;
  animation:docsSpin .7s linear infinite;display:block}
.docs-view{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.7);display:grid;place-items:center;padding:16px}
.docs-view-box{width:min(960px,100%);height:min(90vh,100%);background:${CANVAS};border:1px solid ${HAIR};
  border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.docs-view-bar{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid ${HAIR};
  color:${TEXT};font-family:${MONO}}
.docs-view-bar span{flex:1;font-size:13px;font-weight:700}
.docs-view iframe{flex:1;border:0;background:#fff;width:100%}
.docs-toast{position:fixed;left:50%;bottom:calc(90px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
  z-index:60;max-width:calc(100vw - 32px);background:${CANVAS};color:${TEXT};border:1px solid ${HAIR};border-radius:10px;
  padding:10px 14px;font:500 12px/1.3 ${MONO};box-shadow:0 6px 18px rgba(0,0,0,.4);pointer-events:none;text-align:center}
@keyframes docsIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@keyframes docsSpin{to{transform:rotate(360deg)}}
@media (max-width:600px){.docs-view{padding:0}.docs-view-box{width:100%;height:100%;border-radius:0}}
@media (prefers-reduced-motion:reduce){.docs-panel{animation:none}}
`;

const ACTIONS = [
  { k: "view", label: "View", icon: <Icon d={I.eye} /> },
  { k: "save", label: "Download", icon: <Icon d={I.download} /> },
  { k: "share", label: "Share", icon: <Icon d={I.share} /> },
  { k: "wa", label: "WhatsApp", icon: <WhatsAppIcon /> },
  { k: "mail", label: "Email", icon: <Icon d={I.mail} /> },
];

function DocumentsButton({ docs, top, right }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(null); // { title, src }
  const [busy, setBusy] = useState(null); // `${i}:${action}`
  const [toast, setToast] = useState("");
  const toastTimer = useRef(0);
  const busyRef = useRef(null);

  const say = useCallback((msg) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* Escape closes the viewer first, then the panel */
  useEffect(() => {
    if (!open && !viewing) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (viewing) setViewing(null);
      else setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, viewing]);

  /* ── actions ── */
  const message = (doc) => `${doc.title}\n${absUrl(doc.url)}`;

  const handlers = {
    view: async (doc) => {
      const r = viewPdf(doc.url, doc.fileName);
      if (r.mode === "frame") setViewing({ title: doc.title, src: r.src, doc });
    },

    save: async (doc) => {
      const r = await saveUrl(doc.url, doc.fileName);
      say(r === "saved" ? `Saving ${doc.fileName} to Downloads…` : `Opening ${doc.fileName}…`);
    },

    share: async (doc) => {
      const r = await shareFile({ url: doc.url, name: doc.fileName, title: doc.title, text: doc.title });
      if (r === "needs-tap") say("PDF is ready — tap Share again.");
      if (r !== "unsupported") return;
      try {
        await navigator.clipboard.writeText(absUrl(doc.url));
        say("Link copied");
      } catch {
        say("Copy failed — use Download instead.");
      }
    },

    wa: async (doc) => {
      const r = await shareFile({
        url: doc.url, name: doc.fileName, title: doc.title, text: doc.title, target: "whatsapp",
      });
      if (r === "needs-tap") say("PDF is ready — tap WhatsApp again.");
      if (r === "unsupported") openWhatsAppText(message(doc));
    },

    mail: async (doc) => {
      const r = await shareFile({
        url: doc.url, name: doc.fileName, title: doc.title,
        text: `Please find the ${doc.title} attached.`, target: "email",
      });
      if (r === "needs-tap") say("PDF is ready — tap Email again.");
      if (r === "unsupported") {
        openEmailText(doc.title, `Hello,\n\nPlease find the ${doc.title} here:\n${absUrl(doc.url)}\n`);
      }
    },
  };

  const run = async (key, task) => {
    if (busyRef.current) return;
    busyRef.current = key;
    setBusy(key);
    try {
      await task();
    } catch (err) {
      if (err?.name !== "AbortError") say("Couldn't complete that. Please try again.");
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  };

  if (!docs || !docs.length) return null;

  const topCss = typeof top === "number" ? `${top}px` : top;

  return (
    <>
      <style>{CSS}</style>

      {/* ── the round button ── */}
      <button
        {...MAP_UI_ATTR}
        type="button"
        className="docs-btn"
        title="Project documents"
        aria-label="Project documents"
        aria-expanded={open}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        style={{ right, top }}
      >
        <Icon d={I.folder} size={24} color={ACCENT} />
        <span className="docs-badge">{docs.length}</span>
      </button>

      {/* ── the panel ── */}
      {open && (
        <>
          <div
            {...MAP_UI_ATTR}
            className="docs-scrim"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setOpen(false)}
          />
          <div
            {...MAP_UI_ATTR}
            className="docs-panel"
            role="dialog"
            aria-label="Project documents"
            onPointerDown={(e) => e.stopPropagation()}
            style={{ right, top: `calc(${topCss} + 62px)` }}
          >
            <div className="docs-head">
              <div>
                <div className="docs-h1">Documents</div>
                <div className="docs-sub">View, download or share</div>
              </div>
              <button type="button" className="docs-x" aria-label="Close" onClick={() => setOpen(false)}>
                <Icon d={I.close} size={18} color={TEXT} />
              </button>
            </div>

            {docs.map((doc, i) => (
              <div key={doc.url} className="docs-card">
                <button type="button" className="docs-title" onClick={() => run(`${i}:view`, () => handlers.view(doc))}>
                  <span className="docs-ic">
                    <Icon d={I.pdf} size={22} color="#E8695C" />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span className="docs-name">{doc.title}</span>
                    {doc.subtitle && <span className="docs-desc">{doc.subtitle}</span>}
                  </span>
                </button>

                <div className="docs-actions">
                  {ACTIONS.map((a) => {
                    const key = `${i}:${a.k}`;
                    return (
                      <button
                        key={a.k}
                        type="button"
                        className="docs-act"
                        title={a.label}
                        disabled={!!busy && busy !== key}
                        onClick={() => run(key, () => handlers[a.k](doc))}
                      >
                        {busy === key ? <span className="docs-spin" /> : a.icon}
                        {a.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── in-page viewer (desktop, and the APK without the bridge) ── */}
      {viewing && (
        <div
          {...MAP_UI_ATTR}
          className="docs-view"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setViewing(null)}
        >
          <div className="docs-view-box" onClick={(e) => e.stopPropagation()}>
            <div className="docs-view-bar">
              <span>{viewing.title}</span>
              <button
                type="button"
                className="docs-x"
                title="Download"
                onClick={() => run("viewer:save", () => handlers.save(viewing.doc))}
              >
                <Icon d={I.download} size={18} color={TEXT} />
              </button>
              <button type="button" className="docs-x" title="Close" onClick={() => setViewing(null)}>
                <Icon d={I.close} size={18} color={TEXT} />
              </button>
            </div>
            <iframe title={viewing.title} src={viewing.src} />
          </div>
        </div>
      )}

      {toast && <div className="docs-toast" role="status">{toast}</div>}
    </>
  );
}

export default memo(DocumentsButton);
