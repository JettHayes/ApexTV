export const DEFAULT_SITE_NAME = 'Apex TV';
export const SITE_DESCRIPTION =
  '个人媒体中心，支持影视搜索、私人影库、直播、音乐与阅读。用片单整理影片，从上次的进度继续观看。';
export const DEFAULT_SITE_ANNOUNCEMENT =
  '欢迎使用 Apex TV。你可以在这里查找影片、整理片单、继续观看，也可以使用站点已开启的直播、音乐和阅读功能。内容来自已配置的第三方服务或用户接入的媒体库，相关权利归各自权利人所有。请在合法授权范围内使用相关内容，并遵守来源平台的服务条款。第三方内容的可用性、播放质量及访问条件可能发生变化，请勿轻信其中的广告、付费或下载提示。如发现涉嫌侵权、违法或其他不当内容，请联系站点管理员，并提供具体链接及相关说明，以便核查处理。';

const legacyNames = new Set(['moontv', 'moontvplus', 'moontv plus', 'petronas tv', 'apextv']);

export function resolveSiteName(value?: string | null): string {
  const name = value?.trim();
  return !name || legacyNames.has(name.toLowerCase()) ? DEFAULT_SITE_NAME : name;
}
