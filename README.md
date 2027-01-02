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
  <a href="https://vercel.com/"><img src="https://img.shields.io/badge/Vercel-Deployment-FF6363?style=flat-square&amp;logo=vercel&amp;logoColor=white" alt="Vercel"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-1C1C22?style=flat-square" alt="CC BY-NC-SA 4.0"></a>
</p>

<p align="center">
  <a href="#features">功能介绍</a> &nbsp;·&nbsp; <a href="#interface">多设备体验</a> &nbsp;·&nbsp; <a href="#deploy">快速部署</a> &nbsp;·&nbsp; <a href="#services">服务接入</a>
  <br>
  <a href="#development">本地开发</a> &nbsp;·&nbsp; <a href="#scope">使用范围</a> &nbsp;·&nbsp; <a href="#license">许可致谢</a>
</p>

---

在 **Apex TV** 接入常用的内容来源和私人影库，就能在浏览器里搜索电影和剧集、收看直播、听音乐，也能读电子书和漫画。

想看的影片可以先加入「稍后观看」，也可以按主题整理成片单。没看完的剧集，下次从首页的「继续观看」接着看。站点配置持久化存储后，登录同一账号就能在不同设备上查看收藏和播放记录。

首次搭建请参阅[快速部署](#deploy)（支持 Vercel 与 Docker／自部署）。已有站点可直接查看[服务接入](#services)。

> [!IMPORTANT]
> 仓库不附带媒体资源、第三方账号或访问凭据。请自行接入有权使用的来源。可用功能取决于站点配置和账号权限。

<a id="features"></a>

## 🎬 主要功能

| 功能 | 可以做什么 |
| --- | --- |
| 影视与直播 | 搜索多个影视来源，按分类找片，浏览短剧和番剧时刻表。收看电视频道或网络直播，收藏常看频道，查看节目单。 |
| 个人媒体库 | 接入私人影库，搜索和播放自己的视频。用收藏、片单和观看计划整理影片，按观看状态筛选。 |
| 音乐与阅读 | 搜索歌曲、整理歌单、查看歌词和管理播放队列。把电子书和漫画加入书架，从阅读记录回到上次读到的章节。电子书还支持朗读。 |
| 播放与下载 | 选集、换源、调节倍速，校准字幕和弹幕时间。可使用外部播放器，也可管理下载任务，在支持的浏览器中播放已缓存的视频。 |
| AI 问片与观影室 | 按片名或剧情提问、查找相似影片。在观影室邀请朋友一起看片、同步听歌、聊天或共享屏幕。 |
| 站点管理 | 站长、管理员、用户三级权限管理；按需启用各个模块，配置内容来源、外观与通知，后台第三方密钥默认脱敏防误覆盖。 |

<a id="interface"></a>

## 📱 多设备体验

| 设备 | 操作方式 |
| --- | --- |
| 电脑 | 宽屏下可在播放器旁选集、换源，切换到影院模式可收起侧栏。 |
| 平板与触屏电脑 | 点按展开分类，长按影片卡片或点「更多操作」整理影片。 |
| 手机 | 从底部导航切换页面，在竖屏短剧播放器中上下滑动切集。 |
| 电视浏览器 | 打开 Web TV 界面，用遥控器方向键移动焦点，按确认键选择内容。 |

界面默认跟随系统切换深浅色，也可以手动选择。阅读器可单独调整纸色和排版。

> [!NOTE]
> 支持 PWA 的浏览器可将站点安装到主屏幕。安装不会自动下载媒体，设备上的缓存也不会随账号同步。视频格式、画中画、超分和外部播放器支持因设备和浏览器而异。

<a id="deploy"></a>

## 🚀 快速部署

Apex TV 同时适配 **Vercel** 与 **Docker／自部署**，会话 Cookie 属性、服务端网络访问边界与定时任务鉴权均会按运行环境自动适配。

### 方式一：部署到 Vercel

准备好 Vercel 账号和持久化数据库后，可将自己的 GitHub Fork 导入 Vercel，或点击下方按钮创建项目。

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJettHayes%2FApexTV)

选择 **Next.js** 和 **Node.js 24.x**，保留默认输出目录。安装命令为 `pnpm install --frozen-lockfile`，构建命令为 `pnpm build`。

使用 Upstash Redis 时，在 **Settings → Environment Variables** 中配置以下变量：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `USERNAME` | 是 | 站长账号 |
| `PASSWORD` | 是 | 独立的强密码，同时用于登录凭据与网盘会话句柄签名 |
| `NEXT_PUBLIC_STORAGE_TYPE` | 是 | 填写 `upstash`（自部署可选 `redis` / `kvrocks` / `postgres` / `d1`） |
| `UPSTASH_URL` | 是 | Upstash Redis REST URL |
| `UPSTASH_TOKEN` | 是 | Upstash Redis 访问令牌 |
| `CRON_SECRET` | 推荐 | 定时任务 `/api/cron/apextv` 的 Bearer 鉴权密钥（未配置时定时任务默认拒绝执行） |

部署完成后使用站长账号登录，从用户菜单进入管理后台，配置需要的媒体来源和服务。自定义域名在 Vercel 的 **Settings → Domains** 中添加；环境变量变更需要重新部署。

### 方式二：Docker／自部署

项目默认保留 Next.js `standalone` 输出与 [server.js](server.js)（内置观影室实时服务）：

- **内网兼容**：非 Vercel 环境下，内网 HTTP 自动兼容登录 Cookie，站长后台配置的局域网 IPTV、Emby、OpenList、小雅及漫画源默认可直连（同时屏蔽云服务器元数据地址）。
- **定时任务**：使用外部调度器定时请求 `/api/cron/apextv` 并携带 `Authorization: Bearer <CRON_SECRET>`；若使用路径方式，也可配置非默认的强 `CRON_PASSWORD` 后请求 `/api/cron/<CRON_PASSWORD>`。

<details>
<summary>🗃️ 存储后端、安全选项与部署边界</summary>

- **多存储适配**：代码保留 Redis、Kvrocks、Postgres、Turso 和 D1／SQLite 适配器，参见 [存储实现](src/lib/db.ts)。使用已有 Postgres 时配置 `NEXT_PUBLIC_STORAGE_TYPE=postgres` 与 `POSTGRES_URL`（仓库不附带建表迁移脚本，需提前准备对应表结构与唯一索引）。
- **可选安全环境变量**：
  - `NETDISK_ID_SECRET`：独立网盘句柄加密密钥（不配时自动从 `PASSWORD` 派生）。
  - `DISABLE_SOURCE_SCRIPTS=true`：全局关闭视频源自定义脚本执行。
  - `TURNSTILE_EMERGENCY_BYPASS=true`：Turnstile 异常或误配时的站长应急恢复开关（平时勿开启）。
- **Vercel 限制**：扫描和代理受函数时长、实例生命周期及流量配额限制；观影室需在后台配置外部实时服务（Vercel 默认不启动 `server.js`）。

</details>

<a id="services"></a>

## 🔌 服务接入

| 模块 | 接入方式 |
| --- | --- |
| 影视与短剧 | 添加兼容的影视接口或导入配置。短剧分类需要来源提供相应内容 |
| 影片资料 | 按需配置 TMDB、豆瓣等资料来源 |
| 私人影库 | 在后台连接 OpenList、Emby 或小雅 |
| 电视直播 | 导入有权使用的 M3U 频道列表，可附节目单 |
| 网络直播 | 虎牙、哔哩哔哩、抖音、斗鱼适配，以及 YouTube Live、Twitch 官方播放器嵌入；也可添加自定义直播流 |
| 音乐 | 连接兼容的 LX 音乐后端并配置认证信息 |
| 电子书 | 添加 OPDS 书库或导入 Legado JSON 订阅 |
| 漫画 | 连接兼容的漫画服务，或使用已配置的漫画解析来源 |
| 观影室 | 在 Vercel 上部署时，需在后台配置外部实时服务。默认部署不会启动 [server.js](server.js) 中的内置服务 |
| AI 与通知 | 按需配置模型、邮件、Telegram 或其他通知服务 |

能看到海报却无法播放时，先检查是否已配置可用片源。海报和播放地址来自不同服务。直播画质、平台嵌入和媒体播放受来源权限、网络与浏览器支持影响。

Legado 兼容仍处于实验阶段，只支持部分解析规则。依赖 Android、WebView 或交互登录的书源可能无法使用。订阅导入成功不代表目录、正文和封面都可访问。

日常配置以后台为主，环境变量与字段定义可查阅 [配置代码](src/lib/config.ts) 和 [配置类型](src/lib/admin.types.ts)。视频源脚本接口见 [视频源脚本教程](docs/source-script.md)。

<a id="development"></a>

## 🛠️ 本地开发

本地开发使用 [Node.js 24](.node-version) 和 [pnpm 10.14.0](package.json)。

```bash
git clone https://github.com/JettHayes/ApexTV.git
cd ApexTV
pnpm install --frozen-lockfile
```

在项目根目录创建 `.env.local`，按[部署配置](#deploy)填写登录信息和独立的开发数据库凭据。请勿将该文件提交到仓库。

```bash
pnpm dev
```

打开 [localhost:3000](http://localhost:3000)。开发服务和生产构建均使用 Webpack。

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 启动开发服务 |
| `pnpm build` | 构建应用 |
| `pnpm typecheck` | 类型检查 |
| `pnpm lint` | 代码检查 |
| `pnpm test` | 运行测试 |
| `pnpm format:check` | 格式检查 |

### 项目结构与维护

页面和 API 位于 [src/app](src/app)，通用组件位于 [src/components](src/components)，服务接入与存储逻辑位于 [src/lib](src/lib)。全局主题和布局见 [src/styles](src/styles)。

仓库提供可选的 [上游同步工作流](.github/workflows/sync_fork.yml)，用于准备同步 PR，合并前需自行审查差异。更新或更换数据库前请备份重要配置与数据。

<a id="scope"></a>

## 📌 使用范围

第三方服务名称仅用于说明兼容关系，不代表官方合作、授权或背书。

使用接口、媒体及相关素材时，应遵守各自的服务条款与授权条件。仓库许可证不授予第三方内容或商标的使用权，依赖与素材仍适用各自的许可。

<a id="license"></a>

## 📄 许可与致谢

Apex TV 中由 [JettHayes](https://github.com/JettHayes) 创作的原创新增与修改部分 © 2026 JettHayes。本项目在上游授权范围内采用 **[CC BY-NC-SA 4.0](LICENSE)**；允许非商业使用、修改与分享，须遵守署名条件，公开分享衍生作品时须采用相同或兼容的许可证。

感谢 [MoonTVPlus](https://github.com/mtvpls/MoonTVPlus) 和原始上游 [MoonTV / LunaTV](https://github.com/MoonTechLab/LunaTV)（© 2025 MoonTV & Contributors）提供基础实现。Apex TV 已对其进行定制和扩展。原有代码及第三方内容的权利归各自权利人所有；已有的独立许可与版权声明继续有效。

<p align="center"><a href="#top">↑ 回到顶部</a></p>
