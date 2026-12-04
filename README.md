<div align="center">

<img src="assets/readme-banner.svg" alt="Dropits — Drop. Share. Done." width="100%" />

<br/>

<img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-vanilla-f7df1e?style=flat-square&logo=javascript&logoColor=000" />
<img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white" />
<img alt="No runtime dependencies" src="https://img.shields.io/badge/runtime%20dependencies-0-22c55e?style=flat-square" />
<img alt="No build step" src="https://img.shields.io/badge/build%20step-none-0ea5e9?style=flat-square" />
<img alt="Status" src="https://img.shields.io/badge/status-working-22c55e?style=flat-square" />

<p>
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#api">API</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#testing">Testing</a>
</p>

</div>

> [!WARNING]
> **Educational demo — not affiliated with Dropits.** This project reproduces a
> public frontend and talks to the live Dropits backend for demonstration. Do
> not use it for sensitive files or messages. All Dropits branding and
> production assets remain the property of their respective owners.

## What is this?

A dependency-free, high-fidelity clone of **[dropits.xyz](https://dropits.xyz/)**
built from its public frontend structure and live API. It implements the full
sharing lifecycle:

```text
create → 4-digit PIN + link/QR → receive → optional password → delete
```

The interesting constraint: **no framework, no bundler, and no runtime
dependencies.** The entire client is plain HTML, CSS, and JavaScript; the only
server code is a small Node static server and `/api` reverse proxy.

### At a glance

| | |
| --- | --- |
| **Client** | Vanilla HTML / CSS / JavaScript |
| **Server** | ~120-line Node static server + API proxy |
| **Runtime dependencies** | None — Node 18+ only |
| **Build step** | None |
| **Drop types** | Files, images, code snippets, text, links |
| **Uploads** | Multiple files, up to 50 MB each |
| **Expiry** | 10 minutes, 1 hour, or 24 hours |
| **Sharing** | 4-digit PIN, copy link, in-app QR code |
| **Protection** | Optional password, prompt on receive |
| **Status** | Verified against the live backend (Dec 2026) |

---

## Quick start

```bash
git clone https://github.com/subhranshu28-tech/dropits.git
cd dropits
npm start
```

Open **http://localhost:8080**.

No `npm install` is required — the project has no dependencies.

```bash
PORT=3000 npm start     # custom port
node serve.js           # same thing without npm
```

### Routes

| Route | Description |
| --- | --- |
| `/` | Homepage composer (files, code, text/link) |
| `/receive` | 4-digit receive screen |
| `/receive?code=1234` | Receive screen pre-filled and auto-unlocked |

---

## Features

### Create

- **Files & images** — drag and drop or pick multiple files; uploads are sent as
  multipart form data and previewed before sharing.
- **Code snippets** — dark editor with 12 language choices.
- **Text / links** — share a note, message, or URL.
- **Expiry control** — 10 minutes, 1 hour, or 24 hours.
- **Optional password** — show/hide input with correct state reset between drops.
- **Real result state** — the backend-issued 4-digit PIN, large PIN boxes, copy
  buttons, QR download, open-in-receive, and delete.
- **Honest errors** — validation, upload failures, and API errors surface inline
  and as toasts instead of failing silently.

### Receive

- Four-digit code input with auto-advance, backspace, paste, and Enter support.
- Handles password prompts, wrong passwords, missing PINs, and expired drops.
- Renders text and code with copy and download actions.
- Lists every received file with individual download buttons and a download-all
  action.
- Inline previews for image drops.
- Deep links: `/receive?code=1234` fills the PIN and unlocks automatically.

### UI and accessibility

- Responsive layout with a mobile navigation drawer that closes on Escape or
  backdrop click.
- Accessible FAQ accordion and focus-visible styles.
- Functional tool-category filters (All / PDF / Image / File & Code sharing).
- Toast notifications and reduced-motion-friendly animations.
- Local Inter and JetBrains Mono variable fonts, logos, favicons, web manifest,
  and social metadata included.

### Visual parity

The hero, top bar, tools grid, how-it-works section, FAQ, CTA, and footer are
reconstructed from the real rendered homepage using the production stylesheet
and design tokens (`dropits.css`). The composer, result card, receive card, and
FAQ answers are rebuilt as plain DOM using the same production classes, so
layout, colors, spacing, and typography closely match the original.

---

## How it works

```text
┌──────────────────────────────────────┐
│ Browser                              │
│ index.html + app.js + qr.js          │
└──────────────────┬───────────────────┘
                   │  same-origin /api/*
┌──────────────────▼───────────────────┐
│ serve.js                             │
│ static files + reverse proxy         │
└──────────────────┬───────────────────┘
                   │  HTTPS
┌──────────────────▼───────────────────┐
│ Dropits backend (upstream)           │
│ dropit-backend.sharebox.workers.dev  │
└──────────────────────────────────────┘
```

The upstream backend only sends CORS headers for `https://dropits.xyz`, so a
browser on `localhost` cannot call it directly. `serve.js` proxies `/api/*`
server-to-server, where CORS does not apply, and serves the static files from
the same origin. That is why the app works locally without a backend rewrite.

### Project structure

| Path | Purpose |
| --- | --- |
| `index.html` | Homepage: top bar, hero, composer, 35-tool grid, how-it-works, FAQ, CTA, footer |
| `dropits.css` | Production Dropits stylesheet: layout, tokens, and component styles |
| `overrides.css` | Clone-only additions: file list, receive results, toast, FAQ animation, mobile drawer |
| `app.js` | Client logic: tabs, expiry/password, multi-file upload, receive, delete, QR, deep links, filters, navigation |
| `qr.js` | Self-contained QR encoder (numeric/byte modes, versions 1–10, ECC L/M/Q/H) rendered to `<canvas>` |
| `serve.js` | Zero-dependency static server, `/api` reverse proxy, and `/receive` route |
| `assets/readme-banner.svg` | README artwork |
| `fonts/` | Local Inter and JetBrains Mono variable fonts |
| `favicon.*`, `logo-*.png`, `manifest.webmanifest`, `og-image.jpg` | Icons, logos, manifest, and social image |
| `package.json` | `npm start` convenience script and Node engine hint |

---

## API

Base URL: `https://dropit-backend.sharebox.workers.dev/api`

| Operation | Request | Notes |
| --- | --- | --- |
| Upload | `POST /uploads` (multipart) | Returns `{ storageBucket, storagePath, fileName, fileSize, mimeType, hasPassword }`; status `201` |
| Create | `POST /shares` (JSON) | Text/code: `{ contentType, content, language?, expiresIn, isOneTimeAccess, isPublic, isPasswordProtected, password? }`. Files add `files[]` plus mirrored first-file fields; status `201` |
| Receive | `POST /receive` (JSON) | `{ accessCode, password? }` |
| Delete | `DELETE /shares/:id` | Requires header `X-Management-Token` |

Receive responses:

- **No password required** → `200 { success: true, data: { share } }`
- **Password required, none supplied** →
  `200 { success: true, requiresPassword: true, data: { share: {…partial} } }`
- **Wrong password** →
  `401 { success: false, error: { code: "INVALID_PASSWORD" }, requiresPassword: true }`
- **Correct password** →
  `200 { success: true, requiresPassword: false, authorizationToken, data: { share } }`

Expiry values are `600`, `3600`, and `86400` seconds. Maximum file size is
**50 MB**. Download URLs are returned relative (`/api/shares/:id/download?token=…`)
and resolved against the current proxy origin.

### Configuration

| Setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Port used by `serve.js` |
| `window.DROPITS_API_BASE` | same-origin `/api` | Override the API base when the client and proxy are on different origins |

Set the client override before loading `app.js`:

```html
<script>window.DROPITS_API_BASE = "https://your-proxy.example.com/api";</script>
<script src="/app.js"></script>
```

When served over HTTP(S), `app.js` uses the current origin's `/api` path.
Opening `index.html` directly from disk falls back to the absolute backend URL,
which browsers block due to CORS.

---

## Testing

The project was verified end-to-end against the live backend:

| Scenario | Coverage |
| --- | --- |
| Text drop | Create → receive → delete |
| Multi-file drop | Upload → create → receive → download → delete |
| Image drop | Create → receive → inline preview → download |
| Password-protected text | Prompt → wrong password → correct password |
| Password-protected file | Prompt → wrong password → correct password |
| Receive errors | Not found, expired drop, missing PIN |
| Deep links | `/receive?code=1234` auto-fill and auto-unlock |
| QR code | Canvas generation and PNG export |
| Static serving | `/`, `/receive`, fonts, icons, manifest |

The checks cover both DOM-level behavior and real network flows. There is no
test runner or CI yet; see the roadmap.

---

## Deployment

The client is fully static and can be hosted on GitHub Pages, Cloudflare Pages,
Netlify, or any static host. **The proxy is not optional:** because the upstream
backend only allows the `https://dropits.xyz` origin, the browser must talk to a
same-origin `/api` proxy that forwards to the backend.

1. Deploy `serve.js` (or an equivalent edge function) on a Node host such as
   Render, Railway, Fly.io, or a small VPS.
2. Host the static files on any static host.
3. Point the client at the proxy with `window.DROPITS_API_BASE` if they are on
   different origins.

Do **not** point a static deployment directly at
`dropit-backend.sharebox.workers.dev`; the browser will block the request.

---

## Limitations and notes

- This is a **frontend clone**, not a self-hosted sharing backend. It depends on
  a third-party API that may change or disappear.
- Password protection is provided by the upstream service. It is **not**
  end-to-end encryption; do not treat it as a secure vault.
- Uploaded content is handled by the upstream service. Avoid sensitive data.
- Limits are enforced upstream: 50 MB per file and a maximum 24-hour expiry.
- The delete action needs the management token returned at creation. Reloading
  the page clears it, so delete immediately if you need it.
- A public demo is not deployed because it would require hosting the proxy as
  well as the static site.

## Roadmap

- [ ] Deploy a public demo with a hosted proxy
- [ ] Add a Playwright end-to-end test suite and CI
- [ ] Make the upstream API base configurable per deployment
- [ ] Add drag-to-reorder for multi-file uploads
- [ ] Add a self-hosted backend adapter

## Contributing

Issues and pull requests are welcome. Please keep the project dependency-free
and test the full create → receive → delete flow before opening a PR.

## Acknowledgements

- [dropits.xyz](https://dropits.xyz/) for the original product and public
  frontend, which this project studies.
- Inter and JetBrains Mono, distributed under the SIL Open Font License.
- The QR encoder in `qr.js` is self-contained and has no third-party runtime
  dependency.

## Disclaimer

This project is a technical clone created for study and interoperability
purposes. It is not affiliated with, endorsed by, or sponsored by Dropits. All
trademarks, branding, and production assets remain the property of their
respective owners. No license is granted for those third-party assets; the
clone code is shared as an educational reference.
