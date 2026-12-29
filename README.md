<a id="top"></a>

<p align="center">
  <img src="docs/images/apextv-cover.png" alt="Apex TV 项目封面" width="100%">
</p>

<h1 align="center">Apex TV</h1>

<p align="center">
  <img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-0071E3?style=for-the-badge" alt="简体中文">
  &nbsp;
  <a href="README.en.md"><img src="https://img.shields.io/badge/English-1C1C22?style=for-the-badge" alt="English"></a>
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
  <a href="#features">功能介绍</a> &nbsp;·&nbsp; <a href="#interface">界面与设备</a> &nbsp;·&nbsp; <a href="#deploy">快速部署</a> &nbsp;·&nbsp; <a href="#services">服务接入</a>
  <br>
  <a href="#development">本地开发</a> &nbsp;·&nbsp; <a href="#scope">使用范围</a> &nbsp;·&nbsp; <a href="#license">许可致谢</a>
</p>

---

**Apex TV** 是一个可自行部署的媒体聚合播放器。你可以在同一处搜索影视、播放私人影库、收看直播，也可以听音乐、读电子书和漫画。用收藏、片单和观看计划整理内容，或从首页的「继续观看」接着上次的进度播放。

项目主要面向 Vercel 部署。首次搭建可从[快速部署](#deploy)开始，已有站点可直接查看[服务接入](#services)。

> [!IMPORTANT]
> 仓库不附带媒体资源、第三方账号或访问凭据。部署后需要自行配置有权使用的来源与服务。

<a id="features"></a>

## 🎬 主要功能

| 模块 | 说明 |
| --- | --- |
| 影视与短剧 | 聚合搜索、分类浏览、番剧时刻表、选集换源，以及独立的短剧浏览与播放页面 |
| 网页播放器 | 倍速、进度记录、智能换源探测、弹幕与偏移校准、双源在线字幕及时间轴微调、视频超分和外部播放器跳转 |
| 我的内容 | 收藏、最近观看、自建片单，以及稍后看、正在看、已看完、暂时搁置等观看计划 |
| 私人影库 | 接入 OpenList、Emby 或小雅，浏览、搜索并播放自己的媒体 |
| 电视直播 | M3U 频道列表、分类切换、收藏与节目单 |
| 网络直播 | 多平台直播间与自定义直播流，展示可获取的主播资料、画质及线路 |
| 音乐空间 | 搜索、榜单、歌单、高音质优先与四档自动降级、自建歌单曲目拖拽排序、歌词、播放队列与悬浮播放控制 |
| 电子书馆 | OPDS 书库与兼容的 Legado 书源，支持搜索、目录、阅读、书架、历史及听书 |
| 漫画书库 | 推荐、搜索、详情、章节阅读、书架与阅读记录 |
| AI 问片 | 根据片名或剧情提问、跨设备查看已同步的历史对话、生成影片评论 |
| 观影室 | 邀请他人一起看片、同步听歌、聊天或共享屏幕 |
| 管理后台 | 用户权限、内容来源、站点外观、服务接入与通知设置 |

可用功能取决于站点设置和账号权限。配置持久化存储后，登录同一账号可跨设备查看收藏和播放记录。阅读偏好等设置的保存范围因功能而异。

<a id="interface"></a>

## 🎨 界面与设备

| 使用场景 | 操作与布局 |
| --- | --- |
| 电脑 | 悬停展开顶部分类菜单，按 `Esc` 收起。宽屏播放时，选集和换源面板位于播放器右侧，可切换到影院模式收起面板。 |
| 平板和触屏电脑 | 点按顶部分类即可展开菜单，再点一次或点菜单外部收起。即使浏览器开启桌面模式，也可以长按影片卡片或点「更多操作」。 |
| 手机竖屏 | 从底部导航切换页面，左右滑动浏览片单和筛选项。播放页的次要操作收在「更多」里。 |
| 手机横屏 | 短剧播放时上下滑动画面切集，拖动进度条调整进度。选集抽屉和阅读工具栏会为屏幕边缘与手势区留出空间。 |
| Web TV | 使用遥控器方向键移动焦点，按确认键选择内容。 |

**播放布局**随可用宽度变化。视口窄于 1200 像素时，选集或频道列表移到播放器下方。直播页还会检查内容区宽度，至少有 960 像素才会分栏。

**外观与交互**默认跟随系统，可在外观菜单中为当前会话选择浅色或深色。浅色以蓝色突出主操作，深色使用珊瑚红。海报上的导航和轮播按钮使用原生毛玻璃，部分按钮、开关与滑块使用 WebGL2 液态玻璃（不支持 WebGL2 时回退到 CSS 效果）。全站采用统一的物理弹簧动效与滚动数字反馈：抽屉与底部弹层支持手势滑动关闭、下载悬浮球支持边缘磁吸，首页模块顺序与自建歌单曲目支持拖拽排序。阅读器可单独设置纸色和排版，界面全面遵循系统的「减少动态效果」。

> [!NOTE]
> 视频编码、自动播放、画中画、超分和外部播放器支持因设备和浏览器而异。安装 PWA 不会自动下载媒体内容。

<a id="deploy"></a>

## 🚀 部署到 Vercel

准备好 Vercel 账号和持久化数据库后，可将自己的 GitHub Fork 导入 Vercel，或点击下方按钮创建项目。

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJettHayes%2FApexTV)

选择 **Next.js** 和 **Node.js 24.x**，保留默认输出目录。安装命令为 `pnpm install --frozen-lockfile`，构建命令为 `pnpm build`。

使用 Upstash Redis 时，在 **Settings → Environment Variables** 中配置以下五项。

| 变量 | 说明 |
| --- | --- |
| `USERNAME` | 站长账号 |
| `PASSWORD` | 独立的强密码，同时用于登录凭据签名 |
| `NEXT_PUBLIC_STORAGE_TYPE` | 填写 `upstash` |
| `UPSTASH_URL` | 数据库 REST URL |
| `UPSTASH_TOKEN` | 数据库访问令牌 |

部署完成后使用站长账号登录，从用户菜单进入管理后台，配置需要的媒体来源和服务。自定义域名在 Vercel 的 **Settings → Domains** 中添加；环境变量变更需要重新部署。

<details>
<summary>🗃️ 存储与部署边界</summary>

代码保留了 Redis、Kvrocks、Postgres、Turso 和 D1／SQLite 等存储适配器，参见 [存储实现](src/lib/db.ts)。使用其他后端前需确认运行环境、连接配置与数据库初始化方式。

Vercel 上的扫描和代理受函数执行时长、实例生命周期及流量配额限制。需要长期保存下载文件时，请使用持久化存储。

</details>

<a id="services"></a>

## 🔌 服务接入

| 模块 | 接入方式 |
| --- | --- |
| 影视与短剧 | 添加兼容的影视接口或导入配置；短剧分类需要来源提供相应内容 |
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

Legado 兼容仍处于实验阶段，只支持部分解析规则；依赖 Android、WebView 或交互登录的书源可能无法使用。订阅导入成功不代表目录、正文和封面都可访问。

日常配置以后台为主，环境变量与字段定义可查阅 [配置代码](src/lib/config.ts) 和 [配置类型](src/lib/admin.types.ts)。视频源脚本接口见 [SOURCE_SCRIPT.md](SOURCE_SCRIPT.md)。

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

- [页面与 API](src/app)、[通用组件](src/components) 和[服务与存储](src/lib) 分目录维护。全局样式的加载顺序见 [layout.tsx](src/app/layout.tsx)。
- 在 [theme-palette.css](src/styles/theme-palette.css) 定义颜色、渐变、阴影和玻璃材质，通过 [theme-tokens.css](src/styles/theme-tokens.css) 提供语义变量。
- 使用 [ApexButton](src/components/ui/ApexButton.tsx) 时，主操作选 `primary`，页面和弹窗内的次操作选 `surface`，海报或视频上的悬浮操作选 `media`。后者默认使用原生毛玻璃，避免跨域海报在 WebGL 采样时变黑。
- 动效曲线与弹簧参数统一定义在 [motion.ts](src/lib/motion.ts)，由根级 [MotionProvider](src/components/MotionProvider.tsx) 以 `LazyMotion` 严格模式按需加载，并配合 [motion 组件库](src/components/motion) 提供滚动数字、手势弹层与微交互图标。

仓库提供可选的 [上游同步工作流](.github/workflows/sync_fork.yml)，用于准备同步 PR，合并前需自行审查差异。更新或更换数据库前请备份重要配置与数据。

<a id="scope"></a>

## 📌 使用范围

项目提供媒体检索和播放界面。第三方服务名称仅用于说明兼容关系，不代表官方合作、授权或背书。

使用接口、媒体及相关素材时，应遵守各自的服务条款与授权条件。仓库许可证不授予第三方内容或商标的使用权，依赖与素材仍适用各自的许可。

<a id="license"></a>

## 📄 许可与致谢

Apex TV 中由 [JettHayes](https://github.com/JettHayes) 创作的原创新增与修改部分 © 2026 JettHayes。本项目在上游授权范围内采用 **[CC BY-NC-SA 4.0](LICENSE)**；允许非商业使用、修改与分享，须遵守署名条件，公开分享衍生作品时须采用相同或兼容的许可证。

感谢 [MoonTVPlus](https://github.com/mtvpls/MoonTVPlus) 和原始上游 [MoonTV / LunaTV](https://github.com/MoonTechLab/LunaTV)（© 2025 MoonTV & Contributors）提供基础实现。Apex TV 已对其进行定制和扩展。原有代码及第三方内容的权利归各自权利人所有；已有的独立许可与版权声明继续有效。

<p align="center"><a href="#top">↑ 回到顶部</a></p>
