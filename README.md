# Nadia Mini App

Frontend Telegram Mini App 4-langkah (gaya *tap-first*) untuk sistem tempahan kenderaan Nadia KKPP.

- **Mod Simulasi Browser:** Apabila dibuka di pelayar biasa (`http://localhost:5173/`), aplikasi automatik masuk ke **Mod Mockup** lengkap dengan suis tema cerah/gelap, profil simulasi staf, kalendar kekosongan, dan penyimpanan tempatan (`localStorage`).
- **Mod Telegram Sebenar:** Apabila dibuka melalui butang WebApp dalam Telegram, aplikasi mengesahkan `Telegram.WebApp.initData` melalui backend Google Apps Script (`nadia-gas`).

## Pembangunan Lokal

```bash
npm install
npm run dev
```

## Build & Deploy

Setiap `git push` ke cabang `main` akan membina dan menerbitkan aplikasi secara automatik ke **GitHub Pages** melalui `.github/workflows/deploy.yml`.
