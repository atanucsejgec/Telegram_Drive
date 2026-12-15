<p align="center">
  <img src="docs/hero.svg" alt="Telegram Drive, first version: a photo, a PDF, a song and a video are dropped onto a Drive-style web app and upload with progress bars; each lands as a message in the user's own Telegram Saved Messages on the phone, and the pinned filedb.json that holds the folder tree is saved again; then the Images view filters the grid to the photo and it is starred" width="100%">
</p>

<div align="center">

[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![Telegram](https://img.shields.io/badge/Telegram-GramJS-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://gram.js.org/)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Express](https://img.shields.io/badge/Express-v1_server-000000?style=for-the-badge&logo=express&logoColor=white)](server/server.js)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

**Telegram Drive (v1): a Google Drive–style file manager that stores your files in your own Telegram account — folders, previews, search, star and trash, running right in your browser**

<a href="https://atanu.tech/Telegram_Drive/"><img src="docs/website.svg" alt="Open Telegram Drive" width="266"></a>

[🌐 Open App](https://atanu.tech/Telegram_Drive/) • [🚀 Newer version: Telegram.com](https://github.com/atanucsejgec/Telegram.com) • [📖 Workflow](WORKFLOW.md) • [🐛 Report Bug](https://github.com/atanucsejgec/Telegram_Drive/issues/new)

</div>

> [!NOTE]
> This is the **first version** of Telegram Drive. The project continues in **[Telegram.com](https://github.com/atanucsejgec/Telegram.com)** — a bigger rewrite with more features. Use that one for new setups.

---

## ✨ Features

### 📂 A real drive, on Telegram

<p align="center"><img src="docs/features.svg" alt="Twelve features: upload, download, preview images, video, audio and PDF, folders, move and copy, star, trash with restore, bulk actions, search, eight views, keyboard shortcuts and a remembered session" width="100%"></p>

### ⚙️ In the browser, or with a server

<p align="center"><img src="docs/modes.svg" alt="Two ways to run: browser-only with GramJS talking to Telegram over MTProto, logging in with a phone (Saved Messages) or a bot token and channel; or the v1 Express server with REST routes for auth, files, folders and storage, configured by .env" width="100%"></p>

### 🧰 In detail

| Feature | What it does |
|---|---|
| ⬆️ **Upload** | Drag and drop or the Upload button, many files at once, with progress |
| 👁️ **Preview** | Images, video, audio and PDF open in the app |
| 📁 **Folders** | Create, rename, delete; move and copy files between them |
| ⭐ **Star · 🗑️ Trash** | A Starred view; trash with restore and Empty Trash |
| ☑️ **Bulk actions** | Select many files and act on all of them |
| 🗂️ **Views** | My Files, Recent, Starred, Images, Videos, Audio, Documents, Trash — sort by name, date, size or type |
| 🔍 **Search** | Find files by name |
| ⌨️ **Shortcuts** | `Ctrl+U` upload · `Ctrl+F` search · `Del` delete · `Esc` close · `←` `→` previous / next file · `?` help |
| 🔑 **Login** | Phone number + code (and 2FA password), or a bot token + channel |
| 💾 **Storage** | Files are Telegram messages; the folder tree is a `filedb.json` message (pinned in a channel) |

---

## 🌐 Use It Online

Open **[atanu.tech/Telegram_Drive](https://atanu.tech/Telegram_Drive/)**. You need your own Telegram **API ID** and **API hash** from [my.telegram.org](https://my.telegram.org) — the app asks for them on the login screen and keeps them in your browser.

- **📱 Phone login:** your files go to your **Saved Messages**.
- **🤖 Bot login:** create a bot with @BotFather, add it as an admin to a private channel, and enter the bot token and the channel ID (like `-1001234567890`). Files go to that channel.

---

## 🛠️ Build from Source

**Browser-only app (what the live site runs):**

```bash
git clone https://github.com/atanucsejgec/Telegram_Drive.git
cd Telegram_Drive
npm install
npm run dev        # http://localhost:3000
npm run build      # production build in dist/
npm run deploy     # build and publish dist/ to GitHub Pages
```

Optionally set `VITE_TELEGRAM_API_ID` and `VITE_TELEGRAM_API_HASH` in a `.env` file to skip typing them on the login screen. Anything with the `VITE_` prefix is built **into** the public bundle, so only do this for private use.

**v1 Express server (older):**

```bash
cd server
npm install
# server/.env — never commit it:
#   API_ID=...  API_HASH=...  CHANNEL_ID=...  SESSION_SECRET=...  PORT=3000
npm start
```

> [!WARNING]
> `index_v1.html` currently loads `js/app.js` (the browser-only app). To use the server, point its script tag at `js/app_v1.js`, which calls the `/api` routes. The server keeps its file list in `server/filedb.json` (ignored by git).

---

## 🏗️ Tech Stack

<div align="center">

[![My Skills](https://skillicons.dev/icons?i=html,css,js,vite,nodejs,express&theme=dark)](https://skillicons.dev)

</div>

- **Frontend:** vanilla JavaScript, HTML and CSS, bundled with Vite (with Node polyfills for GramJS)
- **Telegram:** [GramJS](https://gram.js.org/) (`telegram`) — the MTProto client, used in the browser and on the server
- **v1 server:** Express, express-session, multer, dotenv

---

## 🏛️ Architecture

```mermaid
flowchart LR
    subgraph Browser
      UI[index.html + js/app.js] --> G[GramJS client]
      LS[(localStorage<br/>API ID · hash · session)] --- G
    end
    G -- MTProto --> TG[(Telegram)]
    TG --> SM[Saved Messages<br/>phone login]
    TG --> CH[Private channel<br/>bot login]
    CH --> DB[📌 filedb.json<br/>folder tree]
```

The full walk-through — startup, login, upload, download, preview, folders, trash, search and the API routes — is in **[WORKFLOW.md](WORKFLOW.md)**.

---

## 📁 Project Structure

```text
Telegram_Drive/
├── index.html          # browser-only app (live site)
├── js/app.js           # GramJS client, uploads, folders, views, shortcuts
├── css/style.css       # dark theme
├── vite.config.js      # Vite + Node polyfills
├── index_v1.html       # v1 page for the Express server
├── js/app_v1.js        # v1 client that calls /api
├── server/
│   ├── server.js       # Express API: auth, files, folders, storage
│   └── package.json
├── WORKFLOW.md         # how every flow works, step by step
├── LICENSE
└── docs/               # README pictures (animated SVG)
```

---

## ❓ FAQ

**Is my data sent to your server?**
No. The live app talks only to Telegram. Your API credentials and session stay in your browser's local storage.

**How much can I store?**
As much as Telegram lets your account keep. Each file is one Telegram message, so Telegram's per-file size limit applies.

**What's the difference from Telegram.com?**
Telegram.com is the newer, larger version of this project. This repo keeps the first version, including the Express server.

---

## 👨‍💻 Developer

<div align="center">

**Atanu Biswas**

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/atanucsejgec)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/atanu-biswas-58aa0b28b/)
[![Instagram](https://img.shields.io/badge/Instagram-E4405F?style=for-the-badge&logo=instagram&logoColor=white)](https://www.instagram.com/atanubiswas7450/)

</div>

---

## 👥 Contributors

<div align="center">

[![Contributors](https://contrib.rocks/image?repo=atanucsejgec/Telegram_Drive)](https://github.com/atanucsejgec/Telegram_Drive/graphs/contributors)

</div>

---

## 📄 License

Released under the [MIT License](LICENSE).

The built web app (the deployed bundle) also includes third-party code under its own licenses — notably [`@cryptography/aes`](https://www.npmjs.com/package/@cryptography/aes) (GPL-3.0-or-later), pulled in by GramJS — so the bundle as a whole follows those terms.

---

## 🙏 Acknowledgements

* [GramJS](https://gram.js.org/) (MIT) — Telegram's MTProto API in JavaScript
* [Vite](https://vitejs.dev/) (MIT) and [vite-plugin-node-polyfills](https://github.com/davidmyersdev/vite-plugin-node-polyfills) (MIT)
* [Express](https://expressjs.com/) (MIT) for the v1 server

Telegram is a trademark of Telegram FZ-LLC. This project is not affiliated with or endorsed by Telegram.

---

<div align="center">

⭐ If this turns your Telegram into a drive for you, please star the repository! ⭐

[🌐 Open App](https://atanu.tech/Telegram_Drive/) • [🚀 Telegram.com](https://github.com/atanucsejgec/Telegram.com) • [🐛 Report Bug](https://github.com/atanucsejgec/Telegram_Drive/issues/new)

</div>

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0B0D14,50:0088CC,100:2AABEE&height=120&section=footer&animation=fadeIn" width="100%"/>
</p>
