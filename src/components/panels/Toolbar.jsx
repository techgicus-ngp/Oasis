// components/map/MapHeader.jsx
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';

import { db } from '../../firebase/config'; // ← your Firebase file path
import logo from '../../assets/logo.png';

/* The Firestore collection that holds each map. */
const MAPS_COLLECTION = 'maps';

/* Field names checked for the project name, in this order. */
const NAME_FIELDS = [
  'projectName',
  'name',
  'title',
  'mapName',
  'layoutName',
  'siteName',
  'project',
];

/* The map id from the route (/maps/:mapId/...), or straight from the
   address bar if the header is rendered outside that route. */
function useMapId() {
  const { mapId } = useParams();
  const { pathname } = useLocation();
  if (mapId) return mapId;
  const m = pathname.match(/\/maps\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

const CSS = `
.omh {
  position: absolute;
  z-index: 6;
  top: calc(12px + env(safe-area-inset-top, 0px));
  left: calc(16px + env(safe-area-inset-left, 0px));
  right: calc(76px + env(safe-area-inset-right, 0px)); /* clear of the compass */
  display: flex;
  align-items: center;
  gap: 12px;
  pointer-events: none;
}
.omh > * { pointer-events: auto; }

.omh-back {
  flex: 0 0 auto;
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  padding: 0 0 3px;
  border: 0;
  border-radius: 14px;
  background: #ffffff;
  color: #2b2b2b;
  font: 400 30px/1 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform 120ms ease, box-shadow 120ms ease;
}
.omh-back:hover { box-shadow: 0 6px 18px rgba(0, 0, 0, 0.34); }
.omh-back:active { transform: scale(0.94); }

.omh-brand {
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px;
  background: #ffffff;
  border-radius: 16px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
}
.omh-logo {
  flex: 0 0 auto;
  width: 76px;
  height: 76px;
  object-fit: contain;
  display: block;
}
.omh-rule {
  flex: 0 0 auto;
  width: 1px;
  height: 44px;
  background: linear-gradient(transparent, #C9A876, transparent);
}
.omh-name {
  min-width: 0;
  padding-right: 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.omh-label {
  font: 600 10px/1 system-ui, -apple-system, sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #A8916B;
}
.omh-title {
  font: 700 17px/1.2 system-ui, -apple-system, sans-serif;
  color: #6E5531;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  animation: omhIn 260ms ease-out;
}
@keyframes omhIn {
  from { opacity: 0; transform: translateX(-4px); }
  to   { opacity: 1; transform: none; }
}

/* tablet */
@media (max-width: 1024px) {
  .omh-logo { width: 64px; height: 64px; }
  .omh-title { font-size: 15px; }
}

/* phone */
@media (max-width: 600px) {
  .omh { gap: 8px; left: calc(10px + env(safe-area-inset-left, 0px)); }
  .omh-back { width: 44px; height: 44px; border-radius: 12px; font-size: 26px; }
  .omh-brand { gap: 8px; padding: 4px; border-radius: 14px; }
  .omh-logo { width: 52px; height: 52px; }
  .omh-rule { height: 34px; }
  .omh-name { padding-right: 10px; }
  .omh-label { font-size: 9px; }
  .omh-title { font-size: 13px; }
}

@media (prefers-reduced-motion: reduce) {
  .omh-title { animation: none; }
  .omh-back { transition: none; }
}
`;

export default function MapHeader({ onBack, projectName,status, setStatus, }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
   const isShare = pathname.startsWith('/share/');
  const mapId = useMapId();
  const back = onBack || (() => navigate('/'));
  const [loadedName, setLoadedName] = useState('');

  useEffect(() => {
    if (projectName || !mapId) return undefined;
    let alive = true;

    getDoc(doc(db, MAPS_COLLECTION, mapId))
      .then((snap) => {
        if (!alive) return;
        if (!snap.exists()) {
          console.warn(`MapHeader: no document maps/${mapId}`);
          return;
        }
        const data = snap.data();
        const field = NAME_FIELDS.find(
          (f) => typeof data[f] === 'string' && data[f].trim(),
        );
        if (field) {
          setLoadedName(data[field].trim());
        } else {
          console.warn('MapHeader: no name field found. Fields are:', Object.keys(data));
        }
      })
      .catch((err) => console.error('MapHeader: could not load project name', err));

    return () => {
      alive = false;
    };
  }, [mapId, projectName]);

  const name = projectName || loadedName;

  return (
    <>
      <style>{CSS}</style>
      <div className="omh">
        {!isShare && (
          <button type="button" className="omh-back" onClick={back} aria-label="Back">
            ‹
          </button>
        )}

        <div className="omh-brand">
          <img src={logo} alt="Oasis Group" className="omh-logo" />
          {name && (
            <>
              <span className="omh-rule" />
              <div className="omh-name">
                <span className="omh-label">Project</span>
                <span className="omh-title" title={name}>
                  {name}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}