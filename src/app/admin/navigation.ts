import {
  Activity,
  BarChart3,
  BookMarked,
  BookOpen,
  Bot,
  Cat,
  Cloud,
  Code2,
  Database,
  FileText,
  FolderOpen,
  Globe,
  Inbox,
  Library,
  ListFilter,
  Magnet,
  Mail,
  MessageSquare,
  Music,
  Palette,
  PanelsTopLeft,
  Search,
  Send,
  Settings,
  Tv,
  UserPlus,
  Users,
  Video,
  Wrench,
} from 'lucide-react';

export const adminNavigation = [
  {
    title: '站点与外观',
    items: [
      { key: 'siteConfig', title: '基本设置', icon: Settings },
      { key: 'brandingConfig', title: '品牌与首页', icon: PanelsTopLeft },
      { key: 'themeConfig', title: '外观与主题', icon: Palette },
    ],
  },
  {
    title: '用户与访问',
    items: [
      { key: 'userConfig', title: '用户与权限', icon: Users },
      { key: 'registrationConfig', title: '注册与登录', icon: UserPlus },
      { key: 'movieRequests', title: '求片管理', icon: Inbox },
    ],
  },
  {
    title: '影视与播放',
    items: [
      { key: 'videoSource', title: '视频源管理', icon: Video },
      { key: 'categoryConfig', title: '影视分类', icon: FolderOpen },
      { key: 'searchConfig', title: '搜索与过滤', icon: Search },
      { key: 'metadataConfig', title: '影视资料与推荐', icon: Database },
      { key: 'playbackConfig', title: '播放与弹幕', icon: MessageSquare },
      { key: 'sourceScriptLab', title: '视频源脚本', icon: Code2 },
      { key: 'customAdFilter', title: '去广告规则', icon: ListFilter },
    ],
  },
  {
    title: '影库与下载',
    items: [
      { key: 'openListConfig', title: 'OpenList 影库', icon: FolderOpen },
      { key: 'embyConfig', title: 'Emby 媒体库', icon: Database },
      { key: 'xiaoyaConfig', title: '小雅媒体库', icon: Library },
      { key: 'netDiskConfig', title: '网盘与转存', icon: Cloud },
      { key: 'pansouConfig', title: '网盘搜索', icon: Search },
      { key: 'magnetConfig', title: '磁链搜索', icon: Magnet },
      { key: 'animeSubscription', title: '追番订阅', icon: Cat },
    ],
  },
  {
    title: '直播服务',
    items: [
      { key: 'liveSource', title: '电视直播', icon: Tv },
      { key: 'webLive', title: '网络直播', icon: Globe },
    ],
  },
  {
    title: '音乐与阅读',
    items: [
      { key: 'musicConfig', title: '音乐服务', icon: Music },
      { key: 'suwayomiConfig', title: '漫画服务', icon: BookOpen },
      { key: 'opdsConfig', title: '电子书服务', icon: BookMarked },
    ],
  },
  {
    title: '服务与通知',
    items: [
      { key: 'aiConfig', title: 'AI 问片', icon: Bot },
      { key: 'emailConfig', title: '邮件通知', icon: Mail },
      { key: 'telegramConfig', title: 'Telegram Bot', icon: Send },
      { key: 'analyticsConfig', title: '流量统计', icon: BarChart3 },
    ],
  },
  {
    title: '系统维护',
    items: [
      { key: 'systemStatus', title: '系统状态', icon: Activity },
      {
        key: 'configFile',
        title: '配置文件与订阅',
        icon: FileText,
      },
      {
        key: 'dataMigration',
        title: '数据备份与恢复',
        icon: Database,
      },
      { key: 'cacheConfig', title: '高级维护', icon: Wrench },
    ],
  },
] as const;
export type AdminSection =
  (typeof adminNavigation)[number]['items'][number]['key'];
