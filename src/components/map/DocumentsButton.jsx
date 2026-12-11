import React, { useCallback, useEffect, useRef, useState } from "react";
import { ACCENT, CANVAS, HAIR, MONO } from "../../theme/tokens";

/* ── PROJECT DOCUMENTS ───────────────────────────────────────────────
   A round button under the compass. Opens a panel listing the PDFs
   (Certificate, Pamphlet, …). Each one can be viewed, downloaded,
   shared, sent on WhatsApp or sent by email.

   docs = [{ title, subtitle?, fileName, url }]
   url  = an imported asset (import pdf from "../../assets/pdfs/x.pdf"),
          a /public path ("/pdfs/x.pdf"), or a Firebase Storage URL.

   SENDING THE ACTUAL PDF: a web page cannot attach a file to WhatsApp
   or Mail directly. On phones (iOS Safari, Android Chrome) the Web
   Share API hands the real PDF to the share sheet, where WhatsApp and
   Mail are listed. On desktop, WhatsApp and Email fall back to a
   message carrying the PDF link.

   Files are fetched when the panel opens, so the share sheet opens
   inside the tap (iOS refuses a share that comes after a slow fetch).
   Firebase Storage needs CORS enabled on the bucket for that fetch;
   without it, everything still works using the link instead. */

/* Marks UI the map's document-level drag handler must ignore. */
export const MAP_UI_ATTR = { "data-map-ui": "" };

const TEXT = "#E7E1D5";
const MUTED = "rgba(231,225,213,0.6)";
const WA_GREEN = "#25D366";

const isMobile = () =>
  typeof navigator !== "undefined" &&
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") ||
  (typeof navigator !== "undefined" &&
    navigator.platform === "MacIntel" &&
    navigator.maxTouchPoints > 1); // iPadOS reports as Mac

/* ── icons ─────────────────────────────────────────────────────────── */
const Icon = ({ d, size = 20, color = "currentColor", fill = "none" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={fill}
    stroke={fill === "none" ? color : "none"}
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ display: "block" }}
  >
    {[].concat(d).map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);

const I = {
  folder: "M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2.2h8.5A1.5 1.5 0 0 1 21 9.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z",
  pdf: [
    "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z",
    "M14 3v5h5",
  ],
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
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }}>
    <path
      fill={WA_GREEN}
      d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"
    />
  </svg>
);

/* ── file helpers ──────────────────────────────────────────────────── */
const blobCache = new Map(); // url -> Blob

async function fetchPdf(doc) {
  if (blobCache.has(doc.url)) return blobCache.get(doc.url);
  const res = await fetch(doc.url, { mode: "cors" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const raw = await res.blob();
  const blob =
    raw.type === "application/pdf"
      ? raw
      : new Blob([raw], { type: "application/pdf" });
  blobCache.set(doc.url, blob);
  return blob;
}

const fileOf = (doc) => {
  const blob = blobCache.get(doc.url);
  if (!blob || typeof File === "undefined") return null;
  return new File([blob], doc.fileName, { type: "application/pdf" });
};

const canShareFile = (file) => {
  try {
    return !!(
      file &&
      navigator.share &&
      navigator.canShare &&
      navigator.canShare({ files: [file] })
    );
  } catch (err) {
    return false;
  }
};

const isAbort = (err) => err && err.name === "AbortError";

/* Asset PDFs come in as local paths ("/static/media/certificate.pdf").
   WhatsApp and email need a full link, so prefix the site address. */
const absUrl = (url) => {
  try {
    return new URL(url, window.location.href).href;
  } catch (err) {
    return url;
  }
};

/* ── the button + panel ────────────────────────────────────────────── */
export default function DocumentsButton({ docs, top, right }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState(null); // `${i}:${action}`
  const [toast, setToast] = useState("");
  const toastTimer = useRef(0);

  const say = useCallback((msg) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(""), 2400);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* fetch every PDF as soon as the panel opens */
  useEffect(() => {
    if (!open) return;
    docs.forEach((d) => fetchPdf(d).catch(() => {}));
  }, [open, docs]);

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

  const run = async (key, task) => {
    if (busy) return;
    setBusy(key);
    try {
      await task();
    } catch (err) {
      if (!isAbort(err)) say("Couldn't complete that. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  /* ── actions ── */
  const view = (doc) => {
    if (isMobile()) {
      /* phones can't show a PDF inside an iframe; their own viewer can */
      window.open(doc.url, "_blank", "noopener");
    } else {
      setViewing(doc);
    }
  };

  const download = async (doc) => {
    let href = doc.url;
    let revoke = null;
    try {
      const blob = await fetchPdf(doc);
      href = URL.createObjectURL(blob);
      revoke = href;
    } catch (err) {
      /* no CORS: the browser opens it and offers its own save */
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = doc.fileName;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (revoke) setTimeout(() => URL.revokeObjectURL(revoke), 4000);
    say(`Downloading ${doc.fileName}`);
  };

  /* the real PDF to the share sheet; the link if files can't be shared */
  const shareFile = async (doc) => {
    let file = fileOf(doc);
    if (!file) {
      try {
        await fetchPdf(doc);
        file = fileOf(doc);
      } catch (err) {
        file = null;
      }
    }
    if (canShareFile(file)) {
      await navigator.share({ files: [file], title: doc.title, text: doc.title });
      return true;
    }
    if (navigator.share) {
      await navigator.share({ title: doc.title, text: doc.title, url: absUrl(doc.url) });
      return true;
    }
    return false;
  };

  const share = async (doc) => {
    if (await shareFile(doc)) return;
    await navigator.clipboard.writeText(absUrl(doc.url));
    say("Link copied");
  };

  const whatsapp = async (doc) => {
    if (isMobile() && canShareFile(fileOf(doc))) {
      await shareFile(doc); // pick WhatsApp in the sheet: the PDF itself is sent
      return;
    }
    const text = encodeURIComponent(`${doc.title}\n${absUrl(doc.url)}`);
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener");
  };

  const email = async (doc) => {
    if (isMobile() && canShareFile(fileOf(doc))) {
      await shareFile(doc); // pick Mail/Gmail: the PDF arrives attached
      return;
    }
    const subject = encodeURIComponent(doc.title);
    const body = encodeURIComponent(
      `Hello,\n\nPlease find the ${doc.title} here:\n${absUrl(doc.url)}\n`,
    );
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  if (!docs || !docs.length) return null;

  const actions = [
    { k: "view", label: "View", icon: <Icon d={I.eye} />, fn: view },
    { k: "dl", label: "Download", icon: <Icon d={I.download} />, fn: download },
    { k: "share", label: "Share", icon: <Icon d={I.share} />, fn: share },
    { k: "wa", label: "WhatsApp", icon: <WhatsAppIcon />, fn: whatsapp },
    { k: "mail", label: "Email", icon: <Icon d={I.mail} />, fn: email },
  ];

  return (
    <>
      {/* ── the round button ── */}
      <button
        {...MAP_UI_ATTR}
        type="button"
        title="Project documents"
        aria-label="Project documents"
        aria-expanded={open}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        style={{
          position: "absolute",
          zIndex: 8,
          right,
          top,
          width: 52,
          height: 52,
          display: "grid",
          placeItems: "center",
          padding: 0,
          background: CANVAS,
          border: `1px solid ${open ? ACCENT : HAIR}`,
          borderRadius: "50%",
          cursor: "pointer",
          boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
          WebkitAppearance: "none",
          appearance: "none",
        }}
      >
        <Icon d={I.folder} size={24} color={ACCENT} />
        <span
          style={{
            position: "absolute",
            top: -4,
            right: -4,
            minWidth: 20,
            height: 20,
            padding: "0 5px",
            borderRadius: 10,
            background: ACCENT,
            color: CANVAS,
            font: `700 11px/20px ${MONO}`,
            textAlign: "center",
            border: `2px solid ${CANVAS}`,
            boxSizing: "content-box",
          }}
        >
          {docs.length}
        </span>
      </button>

      {/* ── the panel ── */}
      {open && (
        <>
          {/* tap anywhere else to close */}
          <div
            {...MAP_UI_ATTR}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setOpen(false)}
            style={{ position: "fixed", inset: 0, zIndex: 7 }}
          />
          <div
            {...MAP_UI_ATTR}
            role="dialog"
            aria-label="Project documents"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              zIndex: 8,
              right,
              top: `calc(${typeof top === "number" ? `${top}px` : top} + 62px)`,
              width: "min(340px, calc(100vw - 24px))",
              maxHeight: "calc(100% - 180px)",
              overflowY: "auto",
              background: CANVAS,
              border: `1px solid ${HAIR}`,
              borderRadius: 16,
              boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
              padding: 14,
              color: TEXT,
              fontFamily: MONO,
              boxSizing: "border-box",
              animation: "docsIn 160ms ease-out",
            }}
          >
            <style>{`@keyframes docsIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}`}</style>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>Documents</div>
                <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>
                  View, download or share
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                style={iconBtn}
              >
                <Icon d={I.close} size={18} color={TEXT} />
              </button>
            </div>

            {docs.map((doc, i) => (
              <div
                key={doc.url}
                style={{
                  border: `1px solid ${HAIR}`,
                  borderRadius: 12,
                  padding: 12,
                  marginTop: i ? 10 : 0,
                  background: "rgba(255,255,255,0.03)",
                }}
              >
                <button
                  type="button"
                  onClick={() => view(doc)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    padding: 0,
                    background: "none",
                    border: 0,
                    color: TEXT,
                    textAlign: "left",
                    cursor: "pointer",
                    font: "inherit",
                  }}
                >
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      display: "grid",
                      placeItems: "center",
                      background: "rgba(230,90,80,0.14)",
                      flexShrink: 0,
                    }}
                  >
                    <Icon d={I.pdf} size={22} color="#E8695C" />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13, fontWeight: 700 }}>
                      {doc.title}
                    </span>
                    {doc.subtitle && (
                      <span
                        style={{
                          display: "block",
                          fontSize: 11,
                          color: MUTED,
                          marginTop: 2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {doc.subtitle}
                      </span>
                    )}
                  </span>
                </button>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(5, 1fr)",
                    gap: 4,
                    marginTop: 10,
                  }}
                >
                  {actions.map((a) => {
                    const key = `${i}:${a.k}`;
                    return (
                      <button
                        key={a.k}
                        type="button"
                        title={a.label}
                        disabled={!!busy && busy !== key}
                        onClick={() => run(key, () => a.fn(doc))}
                        style={{
                          display: "grid",
                          justifyItems: "center",
                          gap: 4,
                          padding: "8px 0",
                          background: "rgba(255,255,255,0.04)",
                          border: `1px solid ${HAIR}`,
                          borderRadius: 10,
                          color: TEXT,
                          cursor: "pointer",
                          font: `500 10px/1 ${MONO}`,
                          opacity: busy && busy !== key ? 0.5 : 1,
                          touchAction: "manipulation",
                          WebkitTapHighlightColor: "transparent",
                        }}
                      >
                        {busy === key ? <Spinner /> : a.icon}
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

      {/* ── desktop viewer ── */}
      {viewing && (
        <div
          {...MAP_UI_ATTR}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setViewing(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgba(0,0,0,0.7)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(960px, 100%)",
              height: "min(90vh, 100%)",
              background: CANVAS,
              border: `1px solid ${HAIR}`,
              borderRadius: 14,
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 12px",
                borderBottom: `1px solid ${HAIR}`,
                color: TEXT,
                fontFamily: MONO,
              }}
            >
              <span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>
                {viewing.title}
              </span>
              <button
                type="button"
                title="Download"
                onClick={() => run("viewer:dl", () => download(viewing))}
                style={iconBtn}
              >
                <Icon d={I.download} size={18} color={TEXT} />
              </button>
              <button
                type="button"
                title="Close"
                onClick={() => setViewing(null)}
                style={iconBtn}
              >
                <Icon d={I.close} size={18} color={TEXT} />
              </button>
            </div>
            <iframe
              title={viewing.title}
              src={viewing.url}
              style={{ flex: 1, border: 0, background: "#fff" }}
            />
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          style={{
            position: "fixed",
            left: "50%",
            bottom: "calc(90px + env(safe-area-inset-bottom, 0px))",
            transform: "translateX(-50%)",
            zIndex: 60,
            background: CANVAS,
            color: TEXT,
            border: `1px solid ${HAIR}`,
            borderRadius: 10,
            padding: "10px 14px",
            font: `500 12px/1.3 ${MONO}`,
            boxShadow: "0 6px 18px rgba(0,0,0,0.4)",
            pointerEvents: "none",
          }}
        >
          {toast}
        </div>
      )}
    </>
  );
}

const iconBtn = {
  width: 34,
  height: 34,
  display: "grid",
  placeItems: "center",
  padding: 0,
  background: "rgba(255,255,255,0.05)",
  border: `1px solid ${HAIR}`,
  borderRadius: 10,
  cursor: "pointer",
};

function Spinner() {
  return (
    <span
      style={{
        width: 18,
        height: 18,
        border: `2px solid ${HAIR}`,
        borderTopColor: ACCENT,
        borderRadius: "50%",
        animation: "docsSpin 0.7s linear infinite",
        display: "block",
      }}
    >
      <style>{`@keyframes docsSpin{to{transform:rotate(360deg)}}`}</style>
    </span>
  );
}