<a id="top"></a>

<p align="center">
  <img src="docs/images/apextv-cover.png" alt="Apex TV project cover" width="100%">
</p>

<h1 align="center">Apex TV</h1>
<p align="center">A self-hosted personal media center</p>

<p align="center">
  <img src="https://img.shields.io/badge/English-0071E3?style=for-the-badge" alt="English">
  &nbsp;
  <a href="README.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-1C1C22?style=for-the-badge" alt="简体中文"></a>
</p>

<p align="center">
  <a href="src/lib/version.ts"><img src="https://img.shields.io/badge/Apex_TV-4.0.0-0071E3?style=flat-square" alt="Apex TV 4.0.0"></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-1C1C22?style=flat-square&amp;logo=nextdotjs&amp;logoColor=white" alt="Next.js"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-0071E3?style=flat-square&amp;logo=react&amp;logoColor=white" alt="React"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.9-1C1C22?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript"></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-0071E3?style=flat-square&amp;logo=tailwindcss&amp;logoColor=white" alt="Tailwind CSS"></a>
  <a href="#deploy"><img src="https://img.shields.io/badge/Vercel_%26_Docker-FF6363?style=flat-square&amp;logo=vercel&amp;logoColor=white" alt="Vercel & Docker"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-1C1C22?style=flat-square" alt="CC BY-NC-SA 4.0"></a>
</p>

<p align="center">
  <a href="#features">🎬 Features</a> &nbsp;·&nbsp; <a href="#interface">📱 Devices</a> &nbsp;·&nbsp; <a href="#deploy">🚀 Deploy</a> &nbsp;·&nbsp; <a href="#services">🔌 Services</a> &nbsp;·&nbsp; <a href="#license">📄 License</a>
</p>

---

Connect your video sources and private libraries to **Apex TV** to watch movies and live streams, listen to music, and read e-books and manga in one place—with persistent storage keeping your favorites, lists, and progress synced across devices.

> [!IMPORTANT]
> This repository includes no media, third-party accounts, or credentials. Connect only sources you have permission to use. Available features depend on site settings and account roles.

<a id="features"></a>

## 🎬 Features

| Module | Highlights |
| --- | --- |
| 🎞️ Video & Live | Multi-source search, category browsing, short dramas, anime schedules, TV channels, live platforms, and EPG guides |
| 🗂️ Personal Library | Connect private libraries to search and play your own videos; organize favorites, watch-later lists, and Continue Watching |
| 🎧 Music & Reading | Song search, playlists, and lyrics; e-book (with read-aloud) and manga shelves with chapter progress |
| ⚡ Playback & Downloads | Episode/source switching, playback speed, subtitle & danmaku offset tuning, external players, and cached offline playback |
| 🤖 AI & Watch Rooms | AI title Q&A and recommendations; watch together, listen in sync, chat, or share a screen |
| 🛡️ Roles & Admin | Three-tier roles (owner, admin, user), toggleable modules, custom appearance, and masked third-party secrets |

<a id="interface"></a>

## 📱 Across Devices

| Device | Controls |
| --- | --- |
| 💻 Desktop | Side-by-side episode & source selector on wide screens with cinema mode |
| 📲 Tablets & Phones | Touch gestures, bottom navigation, long-press card actions, and vertical swipe for short dramas |
| 📺 TV Browsers | Dedicated Web TV layout with D-pad focus navigation and remote confirm controls |

> [!NOTE]
> The UI follows your system light/dark theme (with manual toggle), and the reader customizes paper tint and typography separately. PWA installation is supported, though local caches do not sync across devices. PiP, upscaling, and external player support vary by browser.

<a id="deploy"></a>

## 🚀 Deployment

Supports both **Vercel** and **Docker / self-hosted** deployments—cookie security attributes, outbound network policies, and cron authentication adapt automatically to the runtime.

### ☁️ Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJettHayes%2FApexTV)

Import your fork with **Next.js** and **Node.js 24.x**, install command `pnpm install --frozen-lockfile`, and build command `pnpm build`. Set the following in **Settings → Environment Variables** (Upstash Redis example):

| Variable | Required | Description |
| --- | --- | --- |
| `USERNAME` | Yes | Site owner account |
| `PASSWORD` | Yes | Strong, unique password used to sign login credentials and netdisk handles |
| `NEXT_PUBLIC_STORAGE_TYPE` | Yes | `upstash` (self-hosted also supports `redis` / `kvrocks` / `postgres` / `d1`) |
| `UPSTASH_URL` | Yes | Upstash Redis REST URL |
| `UPSTASH_TOKEN` | Yes | Upstash Redis access token |
| `CRON_SECRET` | Recommended | Bearer secret for `/api/cron/apextv` (fails closed when unconfigured) |

Sign in with the owner account to configure sources and services in the admin panel. Redeploy after changing environment variables.

### 🐳 Docker / Self-Hosted

Retains Next.js `standalone` output and [server.js](server.js) with the built-in watch-room real-time server:

- **LAN access**: Outside Vercel, local HTTP auth cookies work automatically, and owner-configured LAN sources (IPTV, Emby, OpenList, Xiaoya, manga) stay reachable while cloud metadata endpoints remain blocked.
- **Scheduled jobs**: Call `/api/cron/apextv` with `Authorization: Bearer <CRON_SECRET>`, or configure a strong non-default `CRON_PASSWORD` and call `/api/cron/<CRON_PASSWORD>`.

<details>
<summary>⚙️ Storage backends, optional security flags & limits</summary>

- **Storage adapters**: Includes Redis, Kvrocks, Postgres, Turso, and D1/SQLite adapters ([src/lib/db.ts](src/lib/db.ts)). For an existing Postgres database, set `NEXT_PUBLIC_STORAGE_TYPE=postgres` and `POSTGRES_URL` (schema migrations are not bundled).
- **Optional security variables**:
  - `NETDISK_ID_SECRET`: dedicated encryption key for netdisk handles (derived from `PASSWORD` if unset)
  - `DISABLE_SOURCE_SCRIPTS=true`: globally disable custom video source scripts
  - `TURNSTILE_EMERGENCY_BYPASS=true`: emergency recovery switch if Turnstile fails or is misconfigured (leave unset normally)
- **Vercel limits**: Scans and proxies are bound by function duration and bandwidth quotas; watch rooms require an external real-time service since Vercel does not run `server.js`.

</details>

<a id="services"></a>

## 🔌 Connected Services

| Module | Connection |
| --- | --- |
| Video & Short Dramas | Add compatible video APIs or import a configuration in the admin panel |
| Metadata | Configure TMDB, Douban, or other metadata providers as needed |
| Private Library | Connect OpenList, Emby, or Xiaoya |
| TV Channels | Import an authorized M3U playlist with optional EPG |
| Live Platforms | Huya, Bilibili, Douyin, Douyu, official YouTube Live / Twitch embeds, and custom streams |
| Music & Reading | Connect a compatible LX music backend, OPDS libraries, Legado JSON subscriptions, or manga sources |
| AI, Watch Rooms & Alerts | Configure AI models, external watch-room real-time server, email, or Telegram notifications |

<details>
<summary>📝 Notes & reference docs</summary>

- Artwork and playback URLs come from separate services; if posters load but playback fails, verify your video source settings.
- Legado support is experimental—sources requiring Android, WebView, or interactive sign-in may not work.
- See [src/lib/config.ts](src/lib/config.ts) and [src/lib/admin.types.ts](src/lib/admin.types.ts) for full fields, and [docs/source-script.md](docs/source-script.md) for custom source scripts.

</details>

<a id="license"></a>

## 📄 Scope & License

Third-party service names describe compatibility only and do not imply partnership, authorization, or endorsement. Follow the terms and licenses of any APIs, media, or assets you connect.

Original additions and modifications to Apex TV by [JettHayes](https://github.com/JettHayes) © 2026 JettHayes are licensed under **[CC BY-NC-SA 4.0](LICENSE)** (noncommercial use, modification, and sharing require attribution and share-alike). Thanks to [MoonTVPlus](https://github.com/mtvpls/MoonTVPlus) and original upstream [MoonTV / LunaTV](https://github.com/MoonTechLab/LunaTV) (© 2025 MoonTV & Contributors) for the foundation; rights in upstream and third-party content remain with their respective owners.

<p align="center"><a href="#top">↑ Back to top</a></p>
