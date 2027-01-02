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
  <a href="https://vercel.com/"><img src="https://img.shields.io/badge/Vercel-Deployment-FF6363?style=flat-square&amp;logo=vercel&amp;logoColor=white" alt="Vercel"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-1C1C22?style=flat-square" alt="CC BY-NC-SA 4.0"></a>
</p>

<p align="center">
  <a href="#features">Features</a> &nbsp;·&nbsp; <a href="#interface">Across devices</a> &nbsp;·&nbsp; <a href="#deploy">Deployment</a> &nbsp;·&nbsp; <a href="#services">Services</a>
  <br>
  <a href="#development">Development</a> &nbsp;·&nbsp; <a href="#scope">Scope of use</a> &nbsp;·&nbsp; <a href="#license">License &amp; credits</a>
</p>

---

With **Apex TV**, you can search for movies and shows, play videos from your own library, watch live streams, listen to music, and read e-books and manga in your browser.

Save a movie to **Watch Later**, group titles into lists, or pick up where you left off with **Continue Watching** on the home page. With persistent storage enabled, sign in on another device to access your favorites and playback history.

Start with [Deployment](#deploy) (Vercel or Docker / self-hosted) for a new site, or [connect services](#services) to an existing one.

> [!IMPORTANT]
> This repository includes no media, third-party accounts, or credentials. Connect sources you have permission to use. Site settings and account permissions determine which features are available.

<a id="features"></a>

## 🎬 Features

| Feature | What you can do |
| --- | --- |
| Video and live streams | Search across video sources, browse categories and short dramas, and check anime schedules. Watch live streams, save TV channels, and browse program guides. |
| Personal library | Connect a private library to search and play your own videos. Organize titles into lists, save favorites, and filter your viewing plans by status. |
| Music and reading | Find songs, build playlists, follow lyrics, and manage the queue. Save e-books and manga to your shelves, return to recent chapters, or listen to e-books read aloud. |
| Playback and downloads | Choose episodes and sources, adjust playback speed, and fine-tune subtitle and danmaku timing. Open external players, manage downloads, and play cached videos in supported browsers. |
| AI assistant and watch rooms | Ask about a plot or find similar titles. Invite friends to watch together, listen in sync, chat, or share a screen. |
| Site administration | Three-tier roles (owner, admin, user); toggle modules, manage sources, appearance, and notifications, with masked third-party secrets in the admin panel. |

<a id="interface"></a>

## 📱 Across devices

| Device | Controls |
| --- | --- |
| Desktop | Choose episodes and sources beside the player on wide screens. Switch to cinema mode to hide the sidebar. |
| Tablets and touchscreens | Tap a category to browse. Long-press a video card or tap More to organize a title. |
| Phones | Use the bottom navigation to switch pages. Swipe up or down in the vertical short-drama player to change episodes. |
| TV browsers | Open the Web TV interface. Move with the remote’s arrow keys and press confirm to select an item. |

The interface follows your system appearance by default. You can also choose light or dark mode manually and adjust the reader’s page color and typography separately.

> [!NOTE]
> Supported browsers can install the site as a PWA. Installation does not download media, and local caches do not sync across devices. Video formats, picture-in-picture, upscaling, and external players depend on your device and browser.

<a id="deploy"></a>

## 🚀 Deployment

Apex TV supports both **Vercel** and **Docker / self-hosted** deployments. Cookie attributes, outbound network access policies, and cron authentication adapt automatically to the runtime environment.

### Option 1: Deploy to Vercel

You’ll need a Vercel account and a persistent database. Import your GitHub fork into Vercel or use the button below to create a project.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJettHayes%2FApexTV)

Select **Next.js** and **Node.js 24.x**, keeping the default output directory. The package manager version is specified in `package.json`. Use `pnpm install --frozen-lockfile` to install and `pnpm build` to build.

For Upstash Redis, set these variables under **Settings → Environment Variables**:

| Variable | Required | Description |
| --- | --- | --- |
| `USERNAME` | Yes | Site owner account |
| `PASSWORD` | Yes | A strong, unique password used to sign login credentials and netdisk handles |
| `NEXT_PUBLIC_STORAGE_TYPE` | Yes | Set to `upstash` (self-hosted also supports `redis` / `kvrocks` / `postgres` / `d1`) |
| `UPSTASH_URL` | Yes | Upstash Redis REST URL |
| `UPSTASH_TOKEN` | Yes | Upstash Redis access token |
| `CRON_SECRET` | Recommended | Bearer secret for `/api/cron/apextv` (cron fails closed when unconfigured) |

After deployment, sign in with the owner account and open the admin panel from the user menu to configure sources and services. Add custom domains under **Settings → Domains** in Vercel. Environment variable changes require a redeployment.

### Option 2: Docker / Self-Hosted

The project retains Next.js `standalone` output and [server.js](server.js) (including the built-in watch-room real-time server):

- **LAN compatibility**: Outside Vercel, HTTP local access is supported for auth cookies, and owner-configured LAN sources (IPTV, Emby, OpenList, Xiaoya, manga servers) remain reachable while cloud metadata endpoints stay blocked.
- **Scheduled jobs**: Call `/api/cron/apextv` with `Authorization: Bearer <CRON_SECRET>`, or configure a strong non-default `CRON_PASSWORD` and call `/api/cron/<CRON_PASSWORD>`.

<details>
<summary>🗃️ Storage adapters, optional security flags, and limits</summary>

- **Storage adapters**: Redis, Kvrocks, Postgres, Turso, and D1/SQLite adapters are included in [src/lib/db.ts](src/lib/db.ts). For an existing Postgres database, set `NEXT_PUBLIC_STORAGE_TYPE=postgres` and `POSTGRES_URL` (schema migrations are not bundled; ensure tables and unique indexes exist beforehand).
- **Optional security variables**:
  - `NETDISK_ID_SECRET`: dedicated key for encrypted netdisk handles (falls back to `PASSWORD` if unset).
  - `DISABLE_SOURCE_SCRIPTS=true`: globally disable custom video source scripts.
  - `TURNSTILE_EMERGENCY_BYPASS=true`: emergency recovery bypass if Turnstile is misconfigured or unreachable (keep unset normally).
- **Vercel limits**: Scans and proxies are subject to function duration, instance lifetime, and bandwidth limits; watch rooms require an external real-time service since `server.js` is not started on Vercel.

</details>

<a id="services"></a>

## 🔌 Connected services

| Module | Connection |
| --- | --- |
| Video and short dramas | Add compatible video APIs or import a configuration. Short dramas require a source that provides them. |
| Title metadata | Configure providers such as TMDB or Douban as needed |
| Private library | Connect OpenList, Emby, or Xiaoya in the admin panel |
| TV channels | Import an authorized M3U channel list, optionally with a program guide |
| Live platforms | Huya, Bilibili, Douyin, Douyu, official YouTube Live and Twitch embeds, and custom streams |
| Music | Connect a compatible LX music backend and configure authentication |
| E-books | Add OPDS libraries or import Legado JSON subscriptions |
| Manga | Connect a compatible manga service or use configured manga parsing sources |
| Watch rooms | On Vercel, configure an external real-time service in the admin panel. The default deployment does not start the built-in service in [server.js](server.js) |
| AI and notifications | Configure model, email, Telegram, or other notification services as needed |

If a poster appears but playback fails, check that a working video source is configured. Artwork and playback URLs come from separate services. Live quality options, embedded players, and media playback depend on source permissions, network access, and browser support.

Legado compatibility remains experimental and covers only some parsing rules. Sources requiring Android, WebView, or interactive sign-in may not work. Importing a subscription does not guarantee access to chapters, text, or covers.

Most settings are available in the admin panel. See the [configuration code](src/lib/config.ts) and [configuration types](src/lib/admin.types.ts) for environment variables and fields. Source-script interfaces are documented in [docs/source-script.md](docs/source-script.md).

<a id="development"></a>

## 🛠️ Local development

Use [Node.js 24](.node-version) and [pnpm 10.14.0](package.json) for local development.

```bash
git clone https://github.com/JettHayes/ApexTV.git
cd ApexTV
pnpm install --frozen-lockfile
```

Create `.env.local` in the project root. Use the [deployment settings](#deploy) with credentials for a separate development database. Keep this file out of version control.

```bash
pnpm dev
```

Open [localhost:3000](http://localhost:3000). Development and production builds both use Webpack.

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm build` | Build the application |
| `pnpm typecheck` | Check types |
| `pnpm lint` | Run lint checks |
| `pnpm test` | Run tests |
| `pnpm format:check` | Check formatting |

### Project structure and maintenance

See [src/app](src/app) for pages and API routes, [src/components](src/components) for shared components, [src/lib](src/lib) for service integrations and storage, and [src/styles](src/styles) for themes and layouts.

An optional [upstream synchronization workflow](.github/workflows/sync_fork.yml) prepares sync PRs for review. Review the differences before merging, and back up important settings and data before updates or database changes.

<a id="scope"></a>

## 📌 Scope of use

Third-party service names describe compatibility and do not imply an official partnership, authorization, or endorsement.

Use APIs, media, and related assets in accordance with their terms and permissions. The repository license does not grant rights to third-party content or trademarks. Dependencies and assets retain their own licenses.

<a id="license"></a>

## 📄 License and acknowledgments

Original additions and modifications to Apex TV authored by [JettHayes](https://github.com/JettHayes) © 2026 JettHayes. This project is distributed under **[CC BY-NC-SA 4.0](LICENSE)** within the scope of the upstream permissions. Noncommercial use, modification and sharing are allowed subject to attribution; shared adaptations must use the same or a compatible license.

Thanks to [MoonTVPlus](https://github.com/mtvpls/MoonTVPlus) and its original upstream [MoonTV / LunaTV](https://github.com/MoonTechLab/LunaTV) (© 2025 MoonTV & Contributors) for the foundation that Apex TV customizes and extends. Rights in upstream code and third-party content remain with their respective rights holders; existing independent licenses and copyright notices remain in effect.

<p align="center"><a href="#top">↑ Back to top</a></p>
