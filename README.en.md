<a id="top"></a>

<p align="center">
  <img src="docs/images/apextv-cover.png" alt="Apex TV project cover" width="100%">
</p>

<h1 align="center">Apex TV</h1>

<p align="center">
  <img src="https://img.shields.io/badge/English-0071E3?style=for-the-badge" alt="English">
  &nbsp;
  <a href="README.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-1C1C22?style=for-the-badge" alt="简体中文"></a>
</p>

<p align="center">
  <a href="src/lib/version.ts"><img src="https://img.shields.io/badge/Apex_TV-3.15.0-0071E3?style=flat-square" alt="Apex TV 3.15.0"></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-1C1C22?style=flat-square&amp;logo=nextdotjs&amp;logoColor=white" alt="Next.js"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-0071E3?style=flat-square&amp;logo=react&amp;logoColor=white" alt="React"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.9-1C1C22?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript"></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-0071E3?style=flat-square&amp;logo=tailwindcss&amp;logoColor=white" alt="Tailwind CSS"></a>
  <a href="https://vercel.com/"><img src="https://img.shields.io/badge/Vercel-Deployment-FF6363?style=flat-square&amp;logo=vercel&amp;logoColor=white" alt="Vercel"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-1C1C22?style=flat-square" alt="CC BY-NC-SA 4.0"></a>
</p>

<p align="center">
  <a href="#features">Features</a> &nbsp;·&nbsp; <a href="#interface">Interface &amp; devices</a> &nbsp;·&nbsp; <a href="#deploy">Deployment</a> &nbsp;·&nbsp; <a href="#services">Services</a>
  <br>
  <a href="#development">Development</a> &nbsp;·&nbsp; <a href="#scope">Scope of use</a> &nbsp;·&nbsp; <a href="#license">License &amp; credits</a>
</p>

---

**Apex TV** is a self-hosted media player for movies, shows, private libraries, live streams, music, e-books, and manga. Organize titles with favorites, lists, and viewing plans. Pick up where you left off from Continue Watching on the home page.

Apex TV primarily targets Vercel. Start with the [deployment guide](#deploy) for a new site or [connect services](#services) to an existing one.

> [!IMPORTANT]
> This repository does not include media, third-party accounts, or access credentials. Configure sources and services you are authorized to use after deployment.

<a id="features"></a>

## 🎬 Main features

| Module | Description |
| --- | --- |
| Video and short dramas | Aggregated search, categories, anime airing schedules, episode and source selection, and dedicated short-drama browsing and playback |
| Browser player | Speed controls, progress tracking, smart source switching, danmaku with offset calibration, online subtitles with timing offset, video upscaling, and external player links |
| Personal collection | Favorites, recent history, custom lists, and viewing plans: watch later, watching, completed, or on hold |
| Private library | Browse, search, and play your media through OpenList, Emby, or Xiaoya |
| TV channels | M3U channel lists, categories, favorites, and program guides |
| Live platforms | Platform rooms and custom streams, with available creator details, quality options, and playback routes |
| Music | Search, charts, playlists, high-quality priority with 4-tier auto-fallback, drag-to-reorder playlist tracks, lyrics, a playback queue, and floating playback controls |
| E-books | OPDS and compatible Legado sources, with search, chapters, reading, shelves, history, and read-aloud controls |
| Manga | Recommendations, search, details, chapter reading, shelves, and reading history |
| AI assistant | Ask about a title or plot, revisit synced conversations across devices, and generate reviews |
| Watch rooms | Invite others to watch together, listen in sync, chat, or share a screen |
| Administration | Users, permissions, content sources, appearance, connected services, and notifications |

Site settings and account permissions determine available features. With persistent storage, you can access favorites and playback history across devices using the same account. Other preferences, such as reader settings, may be device-specific.

<a id="interface"></a>

## 🎨 Interface and devices

| Where you use it | Controls and layout |
| --- | --- |
| Desktop | Hover over a category in the top bar to open its menu. Press `Esc` to close it. On wide screens, use cinema mode to hide the episode and source panel beside the player. |
| Tablets and touchscreens | Tap a category to open it. Tap again or outside the menu to close it. Long-press a video card or tap its More button for actions, even in desktop browsing mode. |
| Phones in portrait | Use the bottom navigation and swipe through lists and filters. Open More on the playback page for secondary controls. |
| Phones in landscape | Swipe up or down on a short drama to change episodes. Drag the timeline to seek. Episode drawers and reading controls leave room for display cutouts and system gestures. |
| Web TV | Use the remote’s arrow keys to move focus and the confirm button to select an item. |

**Playback layout** adapts to the space available. Below a viewport width of 1,200 pixels, episodes or channels appear below the player. Live pages also require at least 960 pixels of content width for two columns.

**Appearance and interaction** follow the system by default. Choose light or dark mode for the current session from the appearance menu. Primary actions are blue in light mode and coral in dark mode. Navigation and carousel controls over artwork use native frosted glass, while selected buttons, switches, and sliders use WebGL2 Liquid Glass with a CSS fallback. The interface pairs unified spring motion with rolling numeric transitions: drawers and bottom sheets support swipe-to-dismiss, the floating download bubble snaps to screen edges, and both home-page modules and custom playlist tracks support drag-to-reorder. Readers have independent paper and typography settings, and all motion respects reduced-motion preferences.

> [!NOTE]
> Codec support, autoplay, picture-in-picture, upscaling, and external player links vary by device and browser. Installing the PWA does not automatically download media.

<a id="deploy"></a>

## 🚀 Deploy to Vercel

You’ll need a Vercel account and a persistent database. Import your GitHub fork into Vercel or use the button below to create a project.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJettHayes%2FApexTV)

Select **Next.js** and **Node.js 24.x**, keeping the default output directory. The package manager version is specified in `package.json`. Use `pnpm install --frozen-lockfile` to install and `pnpm build` to build.

For Upstash Redis, set these five variables under **Settings → Environment Variables**.

| Variable | Description |
| --- | --- |
| `USERNAME` | Site owner account |
| `PASSWORD` | A strong, unique password, also used to sign login credentials |
| `NEXT_PUBLIC_STORAGE_TYPE` | Set to `upstash` |
| `UPSTASH_URL` | Database REST URL |
| `UPSTASH_TOKEN` | Database access token |

After deployment, sign in with the owner account and open the admin panel from the user menu to configure sources and services. Add custom domains under **Settings → Domains** in Vercel. Environment variable changes require a redeployment.

<details>
<summary>🗃️ Storage and deployment limits</summary>

The code retains storage adapters for Redis, Kvrocks, Postgres, Turso, and D1/SQLite. See the [storage implementation](src/lib/db.ts). Check runtime support, connection settings, and database initialization before choosing another backend.

Scans and proxies on Vercel are subject to function duration, instance lifetime, and bandwidth limits. Use persistent storage for files you need to keep.

</details>

<a id="services"></a>

## 🔌 Connected services

| Module | Connection |
| --- | --- |
| Video and short dramas | Add compatible video APIs or import a configuration; short-drama categories require corresponding source content |
| Title metadata | Configure providers such as TMDB or Douban as needed |
| Private library | Connect OpenList, Emby, or Xiaoya in the admin panel |
| TV channels | Import an authorized M3U channel list, optionally with a program guide |
| Live platforms | Adapters for Huya, Bilibili, Douyin, and Douyu; official player embeds for YouTube Live and Twitch; custom live streams |
| Music | Connect a compatible LX music backend and configure authentication |
| E-books | Add OPDS libraries or import Legado JSON subscriptions |
| Manga | Connect a compatible manga service or use configured manga parsing sources |
| Watch rooms | On Vercel, configure an external real-time service in the admin panel. The default deployment does not start the built-in service in [server.js](server.js) |
| AI and notifications | Configure model, email, Telegram, or other notification services as needed |

If a poster appears but playback fails, check that a working video source is configured. Artwork and playback URLs come from separate services. Live quality options, embedded players, and media playback depend on source permissions, network access, and browser support.

Legado compatibility remains experimental and covers only some parsing rules. Sources requiring Android, WebView, or interactive sign-in may not work. Importing a subscription does not guarantee access to chapters, text, or covers.

Most settings are available in the admin panel. See the [configuration code](src/lib/config.ts) and [configuration types](src/lib/admin.types.ts) for environment variables and fields. Source-script interfaces are documented in [SOURCE_SCRIPT.md](SOURCE_SCRIPT.md).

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

- Browse [pages and API routes](src/app), [shared components](src/components), and [services and storage](src/lib). See [layout.tsx](src/app/layout.tsx) for the global stylesheet order.
- Define colors, gradients, shadows, and glass materials in [theme-palette.css](src/styles/theme-palette.css). Use the semantic variables in [theme-tokens.css](src/styles/theme-tokens.css).
- For [ApexButton](src/components/ui/ApexButton.tsx), choose `primary` for the main action, `surface` for secondary actions on pages and in dialogs, and `media` for controls over posters or video. The last option uses native frosted glass by default so cross-origin artwork does not turn black during WebGL sampling.
- Shared easing curves and spring tokens live in [motion.ts](src/lib/motion.ts), loaded on demand through the root [MotionProvider](src/components/MotionProvider.tsx) in `LazyMotion` strict mode alongside the reusable primitives in [src/components/motion](src/components/motion) for rolling numbers, gestural sheets/drawers, and micro-interaction icons.

An optional [upstream synchronization workflow](.github/workflows/sync_fork.yml) prepares sync PRs for review. Review the differences before merging, and back up important settings and data before updates or database changes.

<a id="scope"></a>

## 📌 Scope of use

The project provides a media search and playback interface. Third-party service names describe compatibility and do not imply an official partnership, authorization, or endorsement.

Use APIs, media, and related assets in accordance with their terms and permissions. The repository license does not grant rights to third-party content or trademarks. Dependencies and assets retain their own licenses.

<a id="license"></a>

## 📄 License and acknowledgments

Original additions and modifications to Apex TV authored by [JettHayes](https://github.com/JettHayes) © 2026 JettHayes. This project is distributed under **[CC BY-NC-SA 4.0](LICENSE)** within the scope of the upstream permissions. Noncommercial use, modification and sharing are allowed subject to attribution; shared adaptations must use the same or a compatible license.

Thanks to [MoonTVPlus](https://github.com/mtvpls/MoonTVPlus) and its original upstream [MoonTV / LunaTV](https://github.com/MoonTechLab/LunaTV) (© 2025 MoonTV & Contributors) for the foundation that Apex TV customizes and extends. Rights in upstream code and third-party content remain with their respective rights holders; existing independent licenses and copyright notices remain in effect.

<p align="center"><a href="#top">↑ Back to top</a></p>
