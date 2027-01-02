import type { AdminConfig } from './admin.types';
import { isAnimeScheduleDataSourceSetting } from './anime-schedule-source';
import { normalizeApiBaseUrl } from './url';

type Settings = AdminConfig['SiteConfig'];
type Field = keyof Settings;

// 同一份白名单用于页面提交与服务端落库。未出现在当前请求的字段由数据库保留。
export const SITE_FIELDS = {
  siteConfig: [
    'SiteName',
    'Announcement',
    'AnnouncementDisplayMode',
    'LocalSettingsSyncMode',
  ],
  brandingConfig: ['Branding'],
  searchConfig: [
    'SearchDownstreamMaxPage',
    'DisableYellowFilter',
    'FluidSearch',
    'AggregateSearchDefault',
    'SearchConcurrency',
    'SearchTimeoutSeconds',
    'SearchKeywordBlocklist',
  ],
  cacheConfig: ['SiteInterfaceCacheTime'],
  playbackConfig: [
    'DanmakuSourceType',
    'DanmakuApiBase',
    'DanmakuApiToken',
    'DanmakuAutoLoadDefault',
    'AutoPlayNextDefault',
    'DefaultPlaybackRate',
    'DefaultSkipIntroSeconds',
    'DefaultSkipOutroSeconds',
    'AutoSwitchOnErrorDefault',
    'DanmakuFallbackEnabled',
  ],
  metadataConfig: [
    'DoubanProxyType',
    'DoubanProxy',
    'DoubanImageProxyType',
    'DoubanImageProxy',
    'BannerDataSource',
    'RecommendationDataSource',
    'EnableComments',
    'EnableSimilarRecommendations',
    'TMDBApiKey',
    'TMDBProxy',
    'TMDBReverseProxy',
    'TMDBImageBaseUrl',
    'BangumiDataSource',
    'BangumiCustomBaseUrl',
    'BangumiCustomImageBaseUrl',
    'BangumiServerProxyMode',
    'AnimeScheduleDataSource',
    'BangumiApiBaseUrl',
    'BangumiImageBaseUrl',
    'BangumiProxy',
    'LiveChartProxy',
  ],
  magnetConfig: [
    'MagnetProxy',
    'MagnetMikanReverseProxy',
    'MagnetDmhyReverseProxy',
    'MagnetAcgripReverseProxy',
    'MagnetNyaaReverseProxy',
  ],
  pansouConfig: [
    'PansouApiUrl',
    'PansouUsername',
    'PansouPassword',
    'PansouKeywordBlocklist',
  ],
  analyticsConfig: [
    'AnalyticsEnabled',
    'AnalyticsProvider',
    'AnalyticsScriptUrl',
    'AnalyticsWebsiteId',
    'AnalyticsCustomScript',
  ],
  registrationConfig: [
    'EnableRegistration',
    'RequireRegistrationInviteCode',
    'RegistrationInviteCode',
    'RegistrationRequireTurnstile',
    'LoginRequireTurnstile',
    'TurnstileSiteKey',
    'TurnstileSecretKey',
    'DefaultUserTags',
    'EnableOIDCLogin',
    'EnableOIDCRegistration',
    'OIDCIssuer',
    'OIDCAuthorizationEndpoint',
    'OIDCTokenEndpoint',
    'OIDCUserInfoEndpoint',
    'OIDCClientId',
    'OIDCClientSecret',
    'OIDCButtonText',
    'OIDCMinTrustLevel',
  ],
  customAdFilter: ['CustomAdFilterCode', 'CustomAdFilterVersion'],
} as const satisfies Record<string, readonly Field[]>;

export type SiteScope = keyof typeof SITE_FIELDS;

export function isSiteScope(value: unknown): value is SiteScope {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(SITE_FIELDS, value)
  );
}

const booleans = new Set<Field>([
  'DisableYellowFilter',
  'FluidSearch',
  'AggregateSearchDefault',
  'AutoPlayNextDefault',
  'AutoSwitchOnErrorDefault',
  'DanmakuFallbackEnabled',
  'DanmakuAutoLoadDefault',
  'EnableComments',
  'EnableSimilarRecommendations',
  'EnableRegistration',
  'RequireRegistrationInviteCode',
  'RegistrationRequireTurnstile',
  'LoginRequireTurnstile',
  'EnableOIDCLogin',
  'EnableOIDCRegistration',
  'AnalyticsEnabled',
]);
const baseUrls = new Set<Field>([
  'DoubanProxy',
  'DoubanImageProxy',
  'DanmakuApiBase',
  'TMDBProxy',
  'TMDBReverseProxy',
  'TMDBImageBaseUrl',
  'BangumiCustomBaseUrl',
  'BangumiCustomImageBaseUrl',
  'BangumiApiBaseUrl',
  'BangumiImageBaseUrl',
  'BangumiProxy',
  'LiveChartProxy',
  'PansouApiUrl',
  'MagnetProxy',
  'MagnetMikanReverseProxy',
  'MagnetDmhyReverseProxy',
  'MagnetAcgripReverseProxy',
  'MagnetNyaaReverseProxy',
  'OIDCIssuer',
]);
const choices: Partial<Record<Field, string[]>> = {
  AnnouncementDisplayMode: ['once', 'every'],
  DanmakuSourceType: ['builtin', 'custom'],
  BangumiDataSource: ['direct', 'server-proxy', 'custom-baseurl', 'sakura'],
  BangumiServerProxyMode: ['direct', 'custom-baseurl', 'sakura'],
  LocalSettingsSyncMode: ['off', 'manual', 'auto'],
  AnalyticsProvider: ['umami', 'google', 'clarity', 'custom'],
  BannerDataSource: ['Douban', 'TMDB', 'TX'],
  RecommendationDataSource: ['Douban', 'TMDB', 'Mixed'],
};
const ranges: Partial<Record<Field, [number, number]>> = {
  SearchDownstreamMaxPage: [1, Number.MAX_SAFE_INTEGER],
  SiteInterfaceCacheTime: [1, Number.MAX_SAFE_INTEGER],
  SearchTimeoutSeconds: [1, 20],
  SearchConcurrency: [0, 100],
  DefaultSkipIntroSeconds: [0, 600],
  DefaultSkipOutroSeconds: [0, 600],
  OIDCMinTrustLevel: [0, Number.MAX_SAFE_INTEGER],
  CustomAdFilterVersion: [0, Number.MAX_SAFE_INTEGER],
};

function validValue(key: Field, value: unknown) {
  if (booleans.has(key)) return typeof value === 'boolean';
  if (key === 'Branding')
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (key === 'DefaultUserTags')
    return (
      Array.isArray(value) && value.every((tag) => typeof tag === 'string')
    );
  if (key === 'AnimeScheduleDataSource')
    return isAnimeScheduleDataSourceSetting(value);
  if (key === 'DefaultPlaybackRate')
    return typeof value === 'number' && value >= 0.5 && value <= 3;
  const range = ranges[key];
  if (range)
    return (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= range[0] &&
      value <= range[1]
    );
  return typeof value === 'string' && (choices[key]?.includes(value) ?? true);
}

export class SiteFieldError extends Error {}

// 兼容旧页面直接发送整份 SiteConfig。旧接口从未负责求片和品牌配置。
const legacyFields = Object.values(SITE_FIELDS)
  .flat()
  .filter((field) => field !== 'Branding');

export function pickSiteFields(
  scope: SiteScope | undefined,
  value: unknown
): Partial<Settings> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new SiteFieldError('请检查提交的配置格式');
  }
  const input = value as Record<string, unknown>;
  const patch: Partial<Settings> = {};
  for (const field of scope ? SITE_FIELDS[scope] : legacyFields) {
    const raw = input[field];
    if (raw === undefined) continue;
    if (!validValue(field, raw))
      throw new SiteFieldError('请检查配置值或取值范围（' + field + '）');
    Object.assign(patch, {
      [field]: baseUrls.has(field) ? normalizeApiBaseUrl(raw as string) : raw,
    });
  }
  if (!Object.keys(patch).length) throw new SiteFieldError('没有可保存的设置');
  return patch;
}

export function validateAnalytics(settings: Partial<Settings>) {
  if (!settings.AnalyticsEnabled) return;
  const provider = settings.AnalyticsProvider ?? 'umami';
  if (provider === 'custom') {
    const script = settings.AnalyticsCustomScript?.trim();
    if (!script || /<\s*\/?\s*script/i.test(script)) {
      throw new SiteFieldError(
        '请输入 JavaScript 代码正文，不要包含 <script> 标签。'
      );
    }
    return;
  }
  const websiteId = settings.AnalyticsWebsiteId?.trim() ?? '';
  if (!websiteId) {
    throw new SiteFieldError('请填写统计服务对应的 ID');
  }
  if (
    provider === 'google' &&
    !/^(G|AW|GT|DC|UA)-[A-Za-z0-9-]+$/i.test(websiteId)
  ) {
    throw new SiteFieldError(
      'Google Analytics ID 格式无效，示例：G-XXXXXXXXXX 或 UA-XXXXXX-X'
    );
  }
  if (provider === 'clarity' && !/^[A-Za-z0-9]+$/.test(websiteId)) {
    throw new SiteFieldError('Microsoft Clarity ID 仅支持字母和数字');
  }
  if (provider === 'umami') {
    const scriptUrl = settings.AnalyticsScriptUrl?.trim() ?? '';
    if (
      !/^https?:\/\/\S+$/i.test(scriptUrl) &&
      !/^\/(?!\/)\S*$/.test(scriptUrl)
    ) {
      throw new SiteFieldError(
        '请输入 Umami 脚本地址，支持 HTTP、HTTPS 或站内路径（不能以 // 开头）。'
      );
    }
  }
}

export function validateRegistration(merged: Partial<Settings>) {
  if (
    merged.LoginRequireTurnstile ||
    merged.RegistrationRequireTurnstile
  ) {
    const siteKey = merged.TurnstileSiteKey?.trim() ?? '';
    const secretKey = merged.TurnstileSecretKey?.trim() ?? '';
    // 允许脱敏占位符 '******'，兼容后台配置回传
    const hasSiteKey = Boolean(siteKey) || siteKey === '******';
    const hasSecretKey = Boolean(secretKey) || secretKey === '******';
    if (!hasSiteKey || !hasSecretKey) {
      throw new SiteFieldError(
        '启用 Turnstile 人机验证时，请同时填写 Turnstile Site Key 与 Secret Key'
      );
    }
  }
}
