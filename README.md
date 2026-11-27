# Nadia Mini App

Frontend Telegram Mini App untuk sistem tempahan kenderaan Nadia.
Backend: Google Apps Script (`~/nadia/nadia-gas`, fail `src/MiniApp.gs`).

## Prasyarat WAJIB (sekali sahaja)

Dalam projek Apps Script Nadia → **Project Settings → Script Properties**, tambah:

| Key | Nilai |
|---|---|
| `TELEGRAM_TOKEN` | token bot Nadia dari BotFather |

Tanpa ini, semua panggilan Mini App akan balas `bot_token_missing`.
Token tidak pernah disimpan di frontend — ia hanya dipakai di GAS untuk
mengesahkan tandatangan `initData` Telegram (HMAC-SHA256).

## Pembangunan lokal

```bash
npm install
npm run dev
```

> `initData` Telegram hanya wujud bila app dibuka **dalam klien Telegram**.
> Buka dalam browser biasa akan papar amaran "perlu dibuka dalam Telegram".
> Ini disengajakan — tiada bypass untuk ujian bagi mengekalkan keselamatan.

## Build & deploy

```bash
npm run build      # output: dist/
```

Deploy `dist/` ke hosting HTTPS (Vercel / Cloudflare Pages / Netlify) dan set
environment variable:

```
VITE_GAS_URL=https://script.google.com/macros/s/<id>/exec
```

Kemudian daftar / kemas kini Web App URL dengan BotFather (`/newapp`) atau
`setChatMenuButton` melalui Bot API.

## Kontrak API

Semua request: `POST` ke `VITE_GAS_URL`,
`Content-Type: text/plain`, body JSON:

```json
{ "action": "miniapp:<nama>", "initData": "<Telegram WebApp.initData>", "...payload" }
```

| Action | Payload | Respons |
|---|---|---|
| `hello` | — | `ok, version, user{id,displayName,staff}` |
| `config` | — | `ok, vehicles[], timeSlots[]` |
| `availability` | `date`, `vehicle` | `ok, date, vehicle, full` |
| `my_bookings` | — | `ok, bookings[]` |
| `create_booking` | `payload{dest,purpose,date,time,vehicle,pax,returnDate,returnTime}` | `ok, bid` |

Semua respons mengandungi `ok: boolean`; bila `ok:false`, ada `error` code.

## Nota keselamatan

- `initData` disahkan di server dengan `secret_key = HMAC(key="WebAppData", msg=bot_token)`.
- `auth_date` ditolak jika lebih tua daripada 24 jam.
- `GAS_SECRET` yang lama **tidak** digunakan oleh Mini App (ia untuk bot Python → GAS).
- Jangan tanam `TELEGRAM_TOKEN` atau `GAS_SECRET` dalam kod frontend / `.env` Vite.
