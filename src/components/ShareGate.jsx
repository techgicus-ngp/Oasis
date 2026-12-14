import React, { useEffect, useState } from "react";
import { openShareLink, tokenFor } from "../lib/shareLinks";
import PlotLoader from "./PlotLoader";

/* ── SHARE GATE ──────────────────────────────────────────────────────
   Wrap the SHARED map route with this. It checks the link's token,
   starts the 24 h on the first open, and closes the map the moment the
   link runs out — even if the page is still open.

     <ShareGate mapId={mapId}>
       ...the existing shared map page...
     </ShareGate>
*/

const CHECK_EVERY_MS = 30 * 1000;

const fmtLeft = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : `${m} min`;
};

function Screen({ title, text }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "#1E1B17",
        color: "#E7E1D5",
        textAlign: "center",
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
      }}
    >
      <div style={{ maxWidth: 360 }}>
        <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{title}</div>
        <div style={{ fontSize: 14.5, lineHeight: 1.6, opacity: 0.8 }}>{text}</div>
      </div>
    </div>
  );
}

export default function ShareGate({ mapId, children }) {
  const [gate, setGate] = useState({ state: "loading" });

  /* check the token once per map */
  useEffect(() => {
    let alive = true;
    setGate({ state: "loading" });
    /* URL token first; after a plot is opened the URL loses `?k=`,
       so fall back to the token remembered from the first open */
    openShareLink(tokenFor(mapId), mapId)
      .then((r) => alive && setGate(r))
      .catch(() => alive && setGate({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [mapId]);

  /* close the map when the 24 h runs out while it is open. An interval
     plus a check on return to the tab, because phones pause timers. */
  useEffect(() => {
    if (gate.state !== "valid") return undefined;
    const check = () => {
      if (Date.now() >= gate.expiresAt) setGate({ state: "expired" });
    };
    const id = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [gate]);

  if (gate.state === "loading") {
    return <PlotLoader title="Opening layout" text="Checking your link" />;
  }
  if (gate.state === "expired") {
    return (
      <Screen
        title="This link has expired"
        text="Shared layout links stay open for 24 hours. Please ask for a new link."
      />
    );
  }
  if (gate.state === "invalid") {
    return (
      <Screen
        title="Link not valid"
        text="This link is incomplete or no longer exists. Please ask for a new link."
      />
    );
  }
  if (gate.state === "error") {
    return (
      <Screen
        title="Couldn't open the link"
        text="Check your internet connection and try again."
      />
    );
  }

  return (
    <>
      {children}
      {/* small note so the viewer knows the link is time-limited */}
      <div
        title={`Link open for ${fmtLeft(gate.expiresAt - Date.now())} more`}
        style={{ display: "none" }}
      />
    </>
  );
}