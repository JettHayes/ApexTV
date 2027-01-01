import type { AdminConfig } from './admin.types';
import { SITE_FIELDS } from './admin-site-settings';

// 仅将运营所需字段交给管理员。新配置默认留在站长端。
export const operatorScopes = [
  'siteConfig',
  'brandingConfig',
  'searchConfig',
] as const;
export const operatorPages = new Set<string>([
  ...operatorScopes,
  'userConfig',
  'movieRequests',
  'videoSource',
  'categoryConfig',
  'liveSource',
  'webLive',
  'systemStatus',
]);

export function operatorConfig(config: AdminConfig) {
  const site = config.SiteConfig;
  const fields = [
    ...operatorScopes.flatMap((key) => [...SITE_FIELDS[key]]),
    'EnableMovieRequest',
    'MovieRequestCooldown',
  ] as const;
  return {
    ConfigFile: '',
    ConfigSubscribtion: { URL: '', AutoUpdate: false, LastCheck: '' },
    SiteConfig: Object.fromEntries(
      fields.map((key) => [key, site[key]])
    ) as unknown as AdminConfig['SiteConfig'],
    UserConfig: { Users: [], Tags: config.UserConfig.Tags },
    SourceConfig: config.SourceConfig,
    CustomCategories: config.CustomCategories,
    SpecialSourceApis: config.SpecialSourceApis,
    ClientAdSourceApis: config.ClientAdSourceApis,
    LiveConfig: config.LiveConfig,
    LiveRefreshIntervalHours: config.LiveRefreshIntervalHours,
    WebLiveConfig: config.WebLiveConfig,
    WebLiveEnabled: config.WebLiveEnabled,
  } satisfies AdminConfig;
}

// 旧表单提交整份配置时，只接受求片设置与直播刷新周期的变更。
export function applyOperatorChanges(
  current: AdminConfig,
  incoming: AdminConfig,
  version: (value: object) => string
) {
  const site = incoming?.SiteConfig;
  const enabled = site?.EnableMovieRequest;
  const cooldown = site?.MovieRequestCooldown;
  const hours = incoming?.LiveRefreshIntervalHours;
  if (enabled !== undefined && typeof enabled !== 'boolean') return false;
  if (
    cooldown !== undefined &&
    (!Number.isSafeInteger(cooldown) || cooldown < 0)
  )
    return false;
  if (hours !== undefined && (!Number.isSafeInteger(hours) || hours < 1))
    return false;
  const allowed = operatorConfig(current);
  if (enabled !== undefined) allowed.SiteConfig.EnableMovieRequest = enabled;
  if (cooldown !== undefined)
    allowed.SiteConfig.MovieRequestCooldown = cooldown;
  if (hours !== undefined) allowed.LiveRefreshIntervalHours = hours;
  // 对照客户端读取的投影，避免将隐藏设置当成空值写回。
  if (!incoming || version(incoming) !== version(allowed)) return false;
  if (enabled !== undefined) current.SiteConfig.EnableMovieRequest = enabled;
  if (cooldown !== undefined)
    current.SiteConfig.MovieRequestCooldown = cooldown;
  if (hours !== undefined) current.LiveRefreshIntervalHours = hours;
  return true;
}
