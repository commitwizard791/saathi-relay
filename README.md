# SaathiRelay

**Offline-first, accessibility-aware community assistance relay for emergencies.**

SaathiRelay lets people request help, offer assistance, or act as relay nodes when networks fail during disasters. All data is stored locally (IndexedDB) and propagated between nearby devices via a mesh relay layer.

## Features

- **Offline-first PWA** — service worker caches all assets; works without internet
- **Local mesh relay** — `BroadcastChannel` propagates emergency packets across tabs/devices on the same origin (demo); TTL-based hop limiting prevents floods
- **Three roles** — Requester, Helper, Relay node
- **Emergency types** — Medical, fire, flood, safety, supplies, other (with priority levels)
- **Accessibility** — skip links, ARIA live regions, keyboard focus, large text, high contrast, reduced motion
- **GPS optional** — attach coordinates when geolocation is available

## Quick start

No build step required. Serve the folder with any static server:

```bash
# Python
python -m http.server 8080

# Node (if installed)
npx serve .
```

Open `http://localhost:8080` in your browser.

### Demo the relay

1. Open two browser tabs to the same URL
2. Tab 1: set up as **Need help** → send an emergency request
3. Tab 2: set up as **Offer help** → open **View requests nearby**
4. The request appears via mesh relay; respond with **I can help**

Works fully offline after first load (disconnect network to verify).

## Architecture

```
Requester → IndexedDB → Relay Engine → BroadcastChannel → Helper device → IndexedDB
                ↑                              ↓
           Service Worker (offline cache)   Relay nodes forward (TTL=8)
```

## Files

| Path | Purpose |
|------|---------|
| `index.html` | Accessible shell |
| `css/styles.css` | Theme + a11y modes |
| `js/db.js` | IndexedDB persistence |
| `js/relay.js` | Mesh packet relay |
| `js/app.js` | UI + workflows |
| `sw.js` | Offline service worker |
| `manifest.json` | PWA install manifest |

## Production extensions

- Bluetooth LE / Wi‑Fi Direct for true device-to-device mesh
- SMS/USSD fallback gateway when one node regains connectivity
- End-to-end encryption for request payloads
- Official emergency services integration (112/911) with clear disclaimers

## Disclaimer

SaathiRelay is a community tool prototype. **Always call official emergency services** when possible.
