# Dropits Clone

A dependency-free, high-fidelity clone of [dropits.xyz](https://dropits.xyz/)
built from its public frontend structure and live API. It supports the full
**create → share → receive → delete** lifecycle for text, code, files, and
images — including multi-file drops, expiry, password protection, and an
in-app QR code.

> Educational demo. Not affiliated with or endorsed by Dropits.

- **Repository:** https://github.com/subhranshu28-tech/dropits-clone
- **Stack:** vanilla HTML/CSS/JS + a ~100-line Node static server/proxy
- **Runtime dependencies:** none (Node 18+)
- **Build step:** none

---

## Quick start

```bash
git clone https://github.com/subhranshu28-tech/dropits-clone.git
cd dropits-clone
node serve.js
```

Open **http://localhost:8080**.

```bash
PORT=3000 node serve.js   # custom port
npm start                 # same as node serve.js
```

`serve.js` serves the static files **and** proxies `/api/*` to the real
Dropits backend. The backend only sends CORS headers for
`https://dropits.xyz`, so browser requests from `localhost` need this proxy;
server-to-server requests ignore CORS.

### Routes

| Route | Description |
| --- | --- |
| `/` | Homepage composer (files, code, text/link) |
| `/receive` | 4-digit receive screen |
| `/receive?code=1234` | Receive screen pre-filled and auto-unlocked |

---

## Features

### Create

- **Files & Images** — drag & drop or pick **multiple files**, up to 50 MB each
- **Code Snippet** — dark editor with 12 language choices
- **Text / Link** — plain text, notes, or URLs
- Expiry: **10 minutes / 1 hour / 24 hours**
- Optional **password protection** with a show/hide input
- Uploads use `POST /api/uploads` (multipart), then `POST /api/shares` (JSON)
- Result view shows the real 4-digit backend PIN, large PIN boxes, an in-app
  canvas QR code, copy-PIN, copy-link, QR download, open-in-receive, and delete

### Receive

- Four-digit code boxes with auto-advance, backspace, paste, and Enter support
- `POST /api/receive` with `{ accessCode, password }`
- Handles `requiresPassword`, wrong passwords, missing PINs, and expired drops
- Renders text/code with copy and download actions
- Lists every received file with an individual download button and a
  download-all action
- Inline image previews for image drops
- Deep links: `/receive?code=1234` fills the PIN and unlocks automatically

### Visual parity

The hero, top bar, tools grid, how-it-works, FAQ, CTA, and footer are
reconstructed from the real rendered homepage using the production stylesheet
and design tokens (`dropits.css`), so layout, colors, spacing, and typography
match the original closely. The composer, result card, receive card, and FAQ
answers are rebuilt as plain DOM using the same production classes. Local
Inter and JetBrains Mono variable fonts, logos, favicons, manifest, and social
metadata are included.

### Extras

- Functional tool-category filters (All / PDF / Image / File & Code sharing)
- Accessible FAQ accordion
- Responsive mobile navigation drawer with Escape/backdrop close
- Toast notifications and inline error states
- Password state resets correctly between drops

---

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Homepage: top bar, hero, composer, 35-tool grid, how-it-works, FAQ, CTA, footer |
| `dropits.css` | Production Dropits stylesheet (layout and design tokens) |
| `overrides.css` | Clone-only additions: file list, receive results, toast, FAQ animation, mobile drawer |
| `app.js` | All client logic: tabs, expiry/password, multi-file upload, receive, delete, QR, deep links, filters, navigation |
| `qr.js` | Self-contained QR encoder (numeric/byte modes, versions 1–10, ECC L/M/Q/H) rendered to `<canvas>` |
| `serve.js` | Zero-dependency static server + `/api` reverse proxy + `/receive` route |
| `fonts/` | Local Inter and JetBrains Mono variable fonts used by `dropits.css` |
| `favicon.*`, `logo-*.png`, `manifest.webmanifest`, `og-image.jpg` | Site icons, logos, manifest, and social image |
| `package.json` | `npm start` convenience script |

---

## Backend / API

Base URL: `https://dropit-backend.sharebox.workers.dev/api`

| Operation | Request | Notes |
| --- | --- | --- |
| Upload | `POST /uploads` (multipart) | Returns `{ storageBucket, storagePath, fileName, fileSize, mimeType, hasPassword }`; status `201` |
| Create | `POST /shares` (JSON) | Text/code: `{ contentType, content, language?, expiresIn, isOneTimeAccess, isPublic, isPasswordProtected, password? }`. Files add `files[]` plus mirrored first-file fields; status `201` |
| Receive | `POST /receive` (JSON) | `{ accessCode, password? }` |
| Delete | `DELETE /shares/:id` | Header `X-Management-Token` |

Receive responses:

- **No password required** → `200 { success: true, data: { share } }`
- **Password required, none supplied** → `200 { success: true, requiresPassword: true, data: { share: {…partial} } }`
- **Wrong password** → `401 { success: false, error: { code: "INVALID_PASSWORD" }, requiresPassword: true }`
- **Correct password** → `200 { success: true, requiresPassword: false, authorizationToken, data: { share } }`

Expiry values: `600`, `3600`, `86400` seconds. Max file size: **50 MB**.
Download URLs are relative (`/api/shares/:id/download?token=…`) and are
resolved against the current proxy origin.

---

## Configuration

Set `window.DROPITS_API_BASE` before loading `app.js` to override the API base:

```html
<script>window.DROPITS_API_BASE = "https://your-proxy.example.com/api";</script>
<script src="/app.js"></script>
```

When served over HTTP(S), `app.js` uses the current origin's `/api` path, so a
reverse proxy to the backend is still required. Opening `index.html` directly
from disk falls back to the absolute backend URL, which browsers block due to
CORS.

---

## Testing

The clone was verified end-to-end against the live backend:

- Text create → receive → delete
- Multi-file upload → create → receive → download → delete
- Image create → receive → inline preview → download
- Password-protected text and file flows (prompt, wrong password, correct password)
- `POST /receive` not-found and expired-drop handling
- Deep links: `/receive?code=1234` auto-fill and auto-unlock
- QR canvas generation and PNG export
- Static routing and assets (`/`, `/receive`, fonts, icons, manifest)

---

## Deployment

The site is fully static and can be hosted on any static host (GitHub Pages,
Cloudflare Pages, Netlify, etc.). Because the backend only allows the
`https://dropits.xyz` origin, you must also deploy the `/api` proxy from
`serve.js` (or an equivalent edge function) and point `app.js` at it with
`window.DROPITS_API_BASE`.

---

## Disclaimer

This project is a technical/demo clone created for study and interoperability
purposes. It is not affiliated with Dropits. All trademarks, branding, and
production assets remain the property of their respective owners.
