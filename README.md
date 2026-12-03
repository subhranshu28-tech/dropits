# Dropits Clone

A dependency-free clone of [dropits.xyz](https://dropits.xyz/) built from its
public frontend structure and live API, with working create → share → receive →
delete flows.

## Run it

```bash
node serve.js          # http://localhost:8080
# or: PORT=3000 node serve.js
# or: npm start
```

`serve.js` serves the static files **and** proxies `/api/*` to the real Dropits
backend. The backend only sends CORS headers for `https://dropits.xyz`, so
browser requests from `localhost` need this proxy. Server-to-server requests
ignore CORS.

Routes:

- `/` — homepage composer (files, code, or text)
- `/receive` — 4-digit receive screen
- `/receive?code=1234` — receive screen pre-filled and auto-unlocked

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Homepage: top bar, animated hero, composer, PDF tools grid, how-it-works, FAQ, CTA, footer |
| `dropits.css` | Production Dropits stylesheet (used for high-fidelity layout and tokens) |
| `overrides.css` | Small clone-only additions: file list, receive results, toast, FAQ animation |
| `app.js` | Client logic: composer tabs, expiry/password, multi-file upload, receive, delete, QR/download |
| `qr.js` | Self-contained QR encoder (numeric/byte modes, versions 1–10, ECC L/M/Q/H) drawn to a `<canvas>` |
| `serve.js` | Zero-dependency static server + `/api` proxy |
| `fonts/` | Local Inter and JetBrains Mono variable fonts used by `dropits.css` |
| `favicon.*`, `logo-192.png`, `manifest.webmanifest` | Real site icons and web manifest |
| `package.json` | `npm start` convenience script |

## Features

### Create

- **Files & Images** tab — drag & drop or pick **multiple files**, 50 MB each
- **Code Snippet** tab — dark editor, 12 language choices
- **Text / Link** tab — plain text or URLs
- Expiry: 10 minutes / 1 hour / 24 hours
- Optional password protection with show/hide input
- Uploads use `POST /api/uploads` (multipart) then `POST /api/shares` (JSON)
- Result view shows the real 4-digit backend PIN, large PIN boxes, QR code,
  copy-PIN, copy-link, QR download, open-in-receive, and delete

### Receive

- Four-digit code boxes with auto-advance, backspace, paste, and Enter support
- `POST /api/receive` with `{accessCode, password}`
- Handles `requiresPassword`, wrong passwords, missing PINs, and expired drops
- Renders text/code with copy/download actions
- Lists every received file with an individual download button and a download-all action
- Inline image preview for image drops

### Visual parity

The hero, tools grid, how-it-works, CTA, footer, top bar, and production styles
are reconstructed from the real rendered homepage (`dropits.css` + the live DOM),
so layout, colors, spacing, and typography match the original closely. The
composer, result card, receive card, and FAQ answers are rebuilt as plain DOM
with the same production classes and design tokens.

## Backend / API

- Base URL: `https://dropit-backend.sharebox.workers.dev/api`
- Create returns: `{ success, data: { share, accessCode, managementToken } }`
- Password receive: no password → `200 { requiresPassword: true }`; wrong →
  `401 { error: { code: "INVALID_PASSWORD" }, requiresPassword: true }`;
  correct → `200` with the share
- Download URLs are relative (`/api/shares/:id/download?token=...`) and are
  resolved against the local proxy origin

## Notes

- Demo clone for educational purposes — not affiliated with Dropits.
- When deployed on a public origin, `app.js` uses that origin's `/api` path (a
  proxy is still required). Opened directly from disk, it falls back to the
  absolute backend URL, which browsers block due to CORS.
- Set `window.DROPITS_API_BASE` before loading `app.js` to override the API base.
- The clone has no build step and no npm runtime dependencies.
