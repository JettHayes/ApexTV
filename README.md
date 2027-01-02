<a id="top"></a>

<p align="center">
  <img src="docs/images/apextv-cover.png" alt="Apex TV 项目封面" width="100%">
</p>

<h1 align="center">Apex TV</h1>
<p align="center">可自行部署的个人媒体中心</p>

<p align="center">
  <img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-0071E3?style=for-the-badge" alt="简体中文">
  &nbsp;
  <a href="README.en.md"><img src="https://img.shields.io/badge/English-1C1C22?style=for-the-badge" alt="English"></a>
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
  <a href="#features">🎬 功能</a> &nbsp;·&nbsp; <a href="#interface">📱 多端</a> &nbsp;·&nbsp; <a href="#deploy">🚀 部署</a> &nbsp;·&nbsp; <a href="#services">🔌 接入</a> &nbsp;·&nbsp; <a href="#license">📄 许可</a>
</p>

---

在 **Apex TV** 接入常用片源与私人影库，即可在一个界面中看影视、收直播、听音乐、读电子书与漫画，并通过持久化存储跨设备同步收藏、片单和观看进度。

> [!IMPORTANT]
> 仓库不包含任何媒体资源、第三方账号或访问凭据，请自行接入有权使用的来源。可用功能取决于站点配置与账号权限。

<a id="features"></a>

## 🎬 主要功能

| 模块 | 说明 |
| --- | --- |
| 🎞️ 影视与直播 | 多源聚合搜索、分类浏览、短剧与番剧时刻表；支持电视直播、网络直播、频道收藏与 EPG 节目单 |
| 🗂️ 个人媒体库 | 接入私人影库搜索播放；支持收藏、稍后观看、主题片单与「继续观看」进度同步 |
| 🎧 音乐与阅读 | 歌曲搜索、歌单与歌词播放；电子书（支持朗读）与漫画书架、章节阅读记录 |
| ⚡ 播放与下载 | 选集换源、倍速、字幕与弹幕偏移校准；支持外部播放器、离线下载与浏览器本地缓存播放 |
| 🤖 AI 与观影室 | AI 问片与相似推荐；邀请好友在观影室同步看片、听歌、聊天或共享屏幕 |
| 🛡️ 权限与管理 | 站长、管理员、用户三级权限；模块按需开关、外观自定义，后台第三方密钥默认脱敏防误覆盖 |

<a id="interface"></a>

## 📱 多端体验

| 设备 | 交互适配 |
| --- | --- |
| 💻 电脑 | 宽屏侧栏选集与换源，支持切换影院模式 |
| 📲 平板与手机 | 触控手势与底部导航，长按卡片整理影片，竖屏短剧上下滑动切集 |
| 📺 电视浏览器 | 专用 Web TV 界面，支持遥控器方向键焦点导航与确认操作 |

> [!NOTE]
> 界面默认跟随系统切换深浅色（支持手动切换），阅读器可单独调节纸色与排版；支持 PWA 安装到主屏幕，但本地缓存不随账号同步。画中画、超分与外部播放器支持因设备而异。

<a id="deploy"></a>

## 🚀 快速部署

同时适配 **Vercel** 与 **Docker／自部署**，Cookie 安全属性、服务端网络访问边界与定时任务鉴权均按运行环境自动适配。

### ☁️ Vercel 部署

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJettHayes%2FApexTV)

导入 Fork 后选择 **Next.js** 与 **Node.js 24.x**，安装命令填 `pnpm install --frozen-lockfile`，构建命令填 `pnpm build`。在 **Settings → Environment Variables** 中配置以下变量（以 Upstash Redis 为例）：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `USERNAME` | 是 | 站长账号 |
| `PASSWORD` | 是 | 独立强密码，用于登录凭据与网盘会话句柄签名 |
| `NEXT_PUBLIC_STORAGE_TYPE` | 是 | 填 `upstash`（自部署可选 `redis` / `kvrocks` / `postgres` / `d1`） |
| `UPSTASH_URL` | 是 | Upstash Redis REST URL |
| `UPSTASH_TOKEN` | 是 | Upstash Redis 访问令牌 |
| `CRON_SECRET` | 推荐 | 定时任务 `/api/cron/apextv` 的 Bearer 鉴权密钥（未配置时拒绝执行） |

部署完成后以站长账号登录进入管理后台配置片源与服务；修改环境变量后需重新部署。

### 🐳 Docker／自部署

默认保留 Next.js `standalone` 输出与内置观影室服务的 [server.js](server.js)：

- **内网直连**：非 Vercel 环境下，内网 HTTP 自动兼容登录 Cookie，站长配置的局域网 IPTV、Emby、OpenList、小雅与漫画源默认可访问（同时屏蔽云服务器元数据地址）。
- **定时任务**：外部调度器可携 `Authorization: Bearer <CRON_SECRET>` 请求 `/api/cron/apextv`，或配置非默认强 `CRON_PASSWORD` 后请求 `/api/cron/<CRON_PASSWORD>`。

<details>
<summary>⚙️ 存储后端、可选安全变量与部署说明</summary>

- **多存储适配**：内置 Redis、Kvrocks、Postgres、Turso 与 D1／SQLite 适配器（见 [src/lib/db.ts](src/lib/db.ts)）。使用已有 Postgres 需设 `NEXT_PUBLIC_STORAGE_TYPE=postgres` 与 `POSTGRES_URL`（仓库不含建表迁移脚本）。
- **可选安全变量**：
  - `NETDISK_ID_SECRET`：网盘加密句柄独立密钥（未设时自动由 `PASSWORD` 派生）
  - `DISABLE_SOURCE_SCRIPTS=true`：全局关闭视频源自定义脚本
  - `TURNSTILE_EMERGENCY_BYPASS=true`：Turnstile 异常时的站长应急恢复开关（平时勿开）
- **Vercel 边界**：扫描与代理受函数时长及流量限制；观影室需在后台配置外部实时服务（Vercel 不启动 `server.js`）。

</details>

<a id="services"></a>

## 🔌 服务接入

| 模块 | 接入方式 |
| --- | --- |
| 影视与短剧 | 后台添加兼容影视接口或导入配置 |
| 影片资料 | 按需配置 TMDB、豆瓣等资料源 |
| 私人影库 | 连接 OpenList、Emby 或小雅 |
| 电视直播 | 导入有权使用的 M3U 频道列表，可选配 EPG 节目单 |
| 网络直播 | 内置虎牙、哔哩哔哩、抖音、斗鱼适配，YouTube Live / Twitch 官方嵌入与自定义流 |
| 音乐与阅读 | 连接兼容的 LX 音乐后端、OPDS 书库、Legado JSON 订阅或漫画服务 |
| AI、观影室与通知 | 按需配置 AI 模型、外部观影室实时服务、邮件或 Telegram 通知 |

<details>
<summary>📝 接入提示与扩展文档</summary>

- 海报与播放地址来自不同服务；能看到海报但无法播放时，先检查可用片源配置。
- Legado 兼容仍处于实验阶段，依赖 Android、WebView 或交互登录的书源可能无法使用。
- 完整字段与配置定义见 [src/lib/config.ts](src/lib/config.ts) 和 [src/lib/admin.types.ts](src/lib/admin.types.ts)；视频源脚本编写见 [视频源脚本教程](docs/source-script.md)。

</details>

<a id="license"></a>

## 📄 使用范围与许可

第三方服务名称仅用于说明兼容关系，不代表官方合作、授权或背书；使用各类接口、媒体与素材时请遵守对应条款与许可。

Apex TV 中由 [JettHayes](https://github.com/JettHayes) 创作的原创新增与修改部分 © 2026 JettHayes，在上游授权范围内采用 **[CC BY-NC-SA 4.0](LICENSE)**（非商业使用、修改与分享须遵守署名及相同方式共享）。感谢 [MoonTVPlus](https://github.com/mtvpls/MoonTVPlus) 与原始上游 [MoonTV / LunaTV](https://github.com/MoonTechLab/LunaTV)（© 2025 MoonTV & Contributors）提供基础实现；原有代码与第三方内容的权利归各自权利人所有。

<p align="center"><a href="#top">↑ 回到顶部</a></p>
