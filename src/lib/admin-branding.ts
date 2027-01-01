export const HOME_SECTIONS = {
  history: '继续观看',
  editorial: '编辑精选',
  ranking: '今日热门',
  gallery: '番剧日历与即将上映',
  ai: 'AI 问片横幅',
} as const;
export type HomeSection = keyof typeof HOME_SECTIONS;
export type AdminBranding = {
  description: string;
  logo: string;
  favicon: string;
  announcementEnabled: boolean;
  startsAt: string;
  endsAt: string;
  banner: boolean;
  order: HomeSection[];
  hidden: HomeSection[];
};

function assetUrl(value: unknown) {
  if (!value) return '';
  if (typeof value !== 'string' || value.length > 2048)
    throw new Error('图片地址格式有误');
  const path = value.trim();
  if (!path || /^\/(?![\/\\])/.test(path)) return path;
  try {
    const url = new URL(path);
    if (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    /* Show one consistent validation message. */
  }
  throw new Error('图片地址须为站内路径或 HTTP(S) 链接');
}

function timestamp(value: unknown) {
  if (!value) return '';
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))
    throw new Error('公告时间无效');
  return new Date(value).toISOString();
}

export function normalizeBranding(
  input?: Partial<AdminBranding> | null
): AdminBranding {
  const keys = Object.keys(HOME_SECTIONS) as HomeSection[];
  const validKeys = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((key): key is HomeSection => keys.includes(key))
      : [];
  const startsAt = timestamp(input?.startsAt);
  const endsAt = timestamp(input?.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt)
    throw new Error('公告结束时间须晚于开始时间');
  return {
    description:
      typeof input?.description === 'string'
        ? input.description.trim().slice(0, 300)
        : '',
    logo: assetUrl(input?.logo),
    favicon: assetUrl(input?.favicon),
    announcementEnabled: input?.announcementEnabled !== false,
    startsAt,
    endsAt,
    banner: input?.banner !== false,
    order: [...new Set([...validKeys(input?.order), ...keys])],
    hidden: [...new Set(validKeys(input?.hidden))],
  };
}

// 导入的旧备份可能只包含部分字段，异常品牌配置不应阻断站点渲染。
export function readBranding(input?: Partial<AdminBranding> | null) {
  try {
    return normalizeBranding(input);
  } catch {
    return normalizeBranding();
  }
}

export function isAnnouncementActive(value?: AdminBranding, now = Date.now()) {
  return (
    value?.announcementEnabled !== false &&
    (!value?.startsAt || Date.parse(value.startsAt) <= now) &&
    (!value?.endsAt || Date.parse(value.endsAt) > now)
  );
}
