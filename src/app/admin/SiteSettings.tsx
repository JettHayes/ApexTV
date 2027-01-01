'use client';

import { Copy, Loader2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { ApexButton } from '@/components/ui/ApexButton';
import { useBangumiProxyScript } from '@/hooks/useBangumiProxyScript';
import type { AdminConfig } from '@/lib/admin.types';
import { getAdminConfigVersion } from '@/lib/admin-config-client';
import {
  isSiteScope,
  pickSiteFields,
  validateAnalytics,
} from '@/lib/admin-site-settings';
import {
  ANIME_SCHEDULE_LABELS,
  resolveAnimeScheduleDataSourceSetting,
} from '@/lib/anime-schedule-source';
import { resolveDefaultBangumiServerProxyMode } from '@/lib/bangumi-mirrors';

import { AdminSecretInput, AdminSwitch } from './AdminControls';
import {
  AlertModal,
  showError,
  showSuccess,
  useAlertModal,
  useLoadingState,
} from './AdminShared';
import { NetworkOptions, ServiceCheck } from './ProxySettings';

type Settings = AdminConfig['SiteConfig'];
type FieldOf<T> = {
  [K in keyof Settings]-?: NonNullable<Settings[K]> extends T ? K : never;
}[keyof Settings];

// 豆瓣数据源选项
const doubanDataSourceOptions = [
  { value: 'direct', label: '直连（服务器直接请求豆瓣）' },
  { value: 'cors-proxy-zwei', label: 'Cors Proxy By Zwei' },
  {
    value: 'cmliussss-cdn-tencent',
    label: '豆瓣 CDN By CMLiussss（腾讯云）',
  },
  { value: 'cmliussss-cdn-ali', label: '豆瓣 CDN By CMLiussss（阿里云）' },
  { value: 'custom', label: '自定义代理' },
];

// 豆瓣图片代理选项
const doubanImageProxyTypeOptions = [
  { value: 'server', label: '服务器代理（由服务器代理请求豆瓣）' },
  {
    value: 'cmliussss-cdn-tencent',
    label: '豆瓣 CDN By CMLiussss（腾讯云）',
  },
  { value: 'cmliussss-cdn-ali', label: '豆瓣 CDN By CMLiussss（阿里云）' },
  { value: 'custom', label: '自定义代理' },
  {
    value: 'direct',
    label: '直连（浏览器直接请求豆瓣，可能需要浏览器插件才能正常显示）',
  },
  {
    value: 'img3',
    label: '豆瓣官方精品 CDN（阿里云，可能需要浏览器插件才能正常显示）',
  },
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      className='apex-admin-config-group apex-admin-site-group space-y-5'
      aria-label={title}
    >
      <h3 className='apex-admin-group-title'>{title}</h3>
      {children}
    </section>
  );
}

function Field({
  name,
  label,
  hint,
  children,
}: {
  name: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='apex-admin-field-row' data-admin-field={name}>
      <label
        className='block text-sm font-medium text-apex-text'
        htmlFor={name}
      >
        {label}
      </label>
      <div className='min-w-0 space-y-1.5'>
        {children}
        {hint && (
          <p className='text-xs text-apex-muted' id={name + '-hint'}>
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

function defaults(value: Settings): Settings {
  return {
    ...value,
    FluidSearch: value.FluidSearch ?? true,
    SearchConcurrency: value.SearchConcurrency ?? 0,
    SearchTimeoutSeconds: value.SearchTimeoutSeconds ?? 8,
    AggregateSearchDefault: value.AggregateSearchDefault ?? true,
    DefaultPlaybackRate: value.DefaultPlaybackRate ?? 1,
    AutoPlayNextDefault: value.AutoPlayNextDefault ?? true,
    DefaultSkipIntroSeconds: value.DefaultSkipIntroSeconds ?? 0,
    DefaultSkipOutroSeconds: value.DefaultSkipOutroSeconds ?? 0,
    AutoSwitchOnErrorDefault: value.AutoSwitchOnErrorDefault ?? false,
    DanmakuFallbackEnabled: value.DanmakuFallbackEnabled ?? false,
    EnableSimilarRecommendations:
      value.EnableSimilarRecommendations ?? value.EnableComments,
    DanmakuSourceType: value.DanmakuSourceType ?? 'custom',
    DanmakuAutoLoadDefault: value.DanmakuAutoLoadDefault ?? true,
    DoubanProxyType: value.DoubanProxyType || 'cmliussss-cdn-tencent',
    DoubanImageProxyType: value.DoubanImageProxyType || 'cmliussss-cdn-tencent',
    AnnouncementDisplayMode: value.AnnouncementDisplayMode ?? 'once',
    LocalSettingsSyncMode: value.LocalSettingsSyncMode ?? 'off',
    BannerDataSource: value.BannerDataSource ?? 'Douban',
    RecommendationDataSource: value.RecommendationDataSource ?? 'Mixed',
    BangumiDataSource: value.BangumiDataSource ?? 'direct',
    BangumiServerProxyMode:
      value.BangumiServerProxyMode ??
      resolveDefaultBangumiServerProxyMode(
        value.BangumiApiBaseUrl,
        value.BangumiImageBaseUrl
      ),
    AnimeScheduleDataSource: resolveAnimeScheduleDataSourceSetting(
      value.AnimeScheduleDataSource
    ),
    AnalyticsProvider: value.AnalyticsProvider ?? 'umami',
  };
}

const inputStyle =
  'min-h-11 w-full rounded-lg border border-apex-line px-3 py-2 text-sm';
const userDefault = '仅作为初始值，用户的个人选择优先。';

export function SiteConfigComponent({
  section = 'siteConfig',
  config,
  refreshConfig,
}: {
  section?: string;
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const { preview, handleToggle, copyScript, copyLabel } =
    useBangumiProxyScript();
  const [form, setForm] = useState<Settings | null>(
    () => config && defaults(config.SiteConfig)
  );
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setForm(config && defaults(config.SiteConfig));
  }, [config, section]);

  if (!form || !config || !isSiteScope(section)) return null;

  const saved = defaults(config.SiteConfig);
  const hasChanges = (...fields: FieldOf<string>[]) =>
    fields.some((field) => form[field] !== saved[field]);

  function update(change: Partial<Settings>) {
    setForm((previous) => previous && { ...previous, ...change });
  }

  const text = (
    name: FieldOf<string>,
    label: string,
    placeholder = '',
    hint?: ReactNode,
    kind?: 'secret' | 'area'
  ) => {
    const props = {
      id: name,
      placeholder,
      className: inputStyle,
      value: form[name] ?? '',
      'aria-describedby': hint ? name + '-hint' : undefined,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
      ) => update({ [name]: e.target.value }),
    };
    return (
      <Field name={name} label={label} hint={hint}>
        {kind === 'secret' ? (
          <AdminSecretInput {...props} />
        ) : kind === 'area' ? (
          <textarea
            {...props}
            rows={name === 'AnalyticsCustomScript' ? 7 : 4}
          />
        ) : (
          <input type='text' {...props} />
        )}
      </Field>
    );
  };

  const choice = (
    name: FieldOf<string>,
    label: string,
    values: Record<string, string> | Array<{ value: string; label: string }>,
    hint?: ReactNode
  ) => {
    const items = Array.isArray(values)
      ? values
      : Object.entries(values).map(([value, label]) => ({ value, label }));
    return (
      <Field name={name} label={label} hint={hint}>
        <select
          className={inputStyle}
          id={name}
          value={form[name] ?? ''}
          aria-describedby={hint ? name + '-hint' : undefined}
          onChange={(e) => update({ [name]: e.target.value })}
        >
          {items.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </Field>
    );
  };

  const number = (
    name: FieldOf<number>,
    label: string,
    hint: string,
    min = 1,
    max?: number,
    step = 1
  ) => (
    <Field name={name} label={label} hint={hint}>
      <input
        type='number'
        id={name}
        className={inputStyle + ' max-w-56'}
        required
        min={min}
        max={max}
        step={step}
        value={form[name] ?? ''}
        aria-describedby={name + '-hint'}
        onChange={(e) =>
          update({
            [name]: e.target.value === '' ? undefined : e.target.valueAsNumber,
          })
        }
      />
    </Field>
  );

  const toggle = (
    name: FieldOf<boolean>,
    label: string,
    hint: string,
    invert = false
  ) => (
    <div
      data-admin-field={name}
      className='flex items-center justify-between gap-4'
    >
      <div>
        <h4 className='text-sm font-medium text-apex-text'>{label}</h4>
        <p className='text-xs text-apex-muted' id={name + '-hint'}>
          {hint}
        </p>
      </div>
      <AdminSwitch
        label={label}
        aria-describedby={name + '-hint'}
        checked={invert ? !form[name] : !!form[name]}
        onChange={(checked) => {
          const change = { [name]: invert ? !checked : checked };
          if (name === 'EnableComments' && checked) {
            showAlert({
              type: 'warning',
              title: '开启豆瓣评论',
              showConfirm: true,
              confirmText: '我已知晓，确认开启',
              message:
                '评论来自豆瓣抓取，仅供学习。请确认了解相关限制并自行承担使用风险。',
              onConfirm: () => {
                update(change);
                hideAlert();
              },
            });
          } else update(change);
        }}
      />
    </div>
  );

  const save = () =>
    withLoading('saveSiteConfig', async () => {
      try {
        const settings = pickSiteFields(section, form);
        if (section === 'analyticsConfig') validateAnalytics(settings);
        const response = await fetch('/api/admin/site', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({ scope: section, settings }),
        });
        if (!response.ok) {
          const error = await response.json().catch(() => null);
          throw new Error(error?.error || '保存设置失败，请重试');
        }
        await refreshConfig();
        showSuccess('修改已保存。刷新已打开的前台页面后生效。', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败，请重试',
          showAlert
        );
      }
    });

  return (
    <form
      className='apex-admin-fields space-y-5'
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {section === 'siteConfig' && (
        <>
          <Group title='站点信息'>
            {text('SiteName', '站点名称', 'Apex TV')}
            {choice(
              'LocalSettingsSyncMode',
              '用户偏好云同步',
              { off: '关闭', manual: '手动同步', auto: '自动同步' },
              '手动模式在个人设置中提供备份与恢复。自动模式在登录后拉取云端副本，并在打开个人设置时同步。'
            )}
          </Group>
          <Group title='公告管理'>
            {text(
              'Announcement',
              '站点公告',
              '填写公告正文',
              '显示开关和生效时间可在「品牌与首页」中调整。',
              'area'
            )}
            {choice('AnnouncementDisplayMode', '公告显示频率', {
              once: '每条公告仅显示一次',
              every: '每次会话显示一次',
            })}
            <ApexButton
              type='button'
              size='sm'
              tone='surface'
              pull={false}
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen(!previewOpen)}
            >
              {previewOpen ? '收起预览' : '预览公告'}
            </ApexButton>
            {previewOpen && (
              <div
                className='rounded-lg border border-apex-line p-4'
                aria-live='polite'
              >
                <h4 className='text-sm font-semibold'>
                  {form.SiteName || 'Apex TV'} · 站点公告
                </h4>
                <p className='whitespace-pre-wrap break-words text-sm'>
                  {form.Announcement || '尚未填写公告正文'}
                </p>
              </div>
            )}
          </Group>
        </>
      )}

      {section === 'searchConfig' && (
        <>
          <Group title='搜索策略'>
            {number(
              'SearchDownstreamMaxPage',
              '单个视频源最大搜索页数',
              '页数越多，单次搜索请求量越大。'
            )}
            {number(
              'SearchTimeoutSeconds',
              '单页请求超时（秒）',
              '每个视频源分页请求等待 1–20 秒，默认 8 秒。',
              1,
              20
            )}
            {number(
              'SearchConcurrency',
              '视频源搜索并发数',
              '每次搜索同时查询的视频源数量，0 表示不限制。',
              0,
              100
            )}
            {toggle(
              'FluidSearch',
              '默认启用流式搜索',
              '逐源返回结果。' + userDefault
            )}
            {toggle(
              'AggregateSearchDefault',
              '默认聚合搜索结果',
              '按标题和年份合并相同影片。' + userDefault
            )}
          </Group>
          <Group title='内容过滤'>
            {toggle(
              'DisableYellowFilter',
              '启用成人内容过滤',
              '过滤分类中含成人内容关键词的结果。',
              true
            )}
            {text(
              'SearchKeywordBlocklist',
              '影视搜索屏蔽词',
              '每行一个，或用逗号分隔',
              '包含屏蔽词的查询不返回结果。网盘搜索有独立的屏蔽词设置。',
              'area'
            )}
          </Group>
        </>
      )}

      {section === 'cacheConfig' && (
        <Group title='接口缓存'>
          {number(
            'SiteInterfaceCacheTime',
            '站点接口缓存时长（秒）',
            '影响使用站点缓存时长的接口。主题样式和电子书源有独立的缓存策略。'
          )}
        </Group>
      )}

      {section === 'metadataConfig' && (
        <>
          <Group title='首页与详情页'>
            {choice('BannerDataSource', '首页轮播图来源', {
              Douban: '豆瓣',
              TMDB: 'TMDB',
              TX: '腾讯视频',
            })}
            {choice(
              'RecommendationDataSource',
              '详情页相关推荐来源',
              { Mixed: '混合', Douban: '豆瓣', TMDB: 'TMDB' },
              '混合模式优先使用豆瓣相似推荐。没有豆瓣 ID 或关闭相似推荐时使用 TMDB。'
            )}
            {toggle(
              'EnableComments',
              '启用豆瓣评论',
              '在播放页显示豆瓣评论，不影响 AI 评论。'
            )}
            {toggle(
              'EnableSimilarRecommendations',
              '启用豆瓣相似推荐',
              '仅影响豆瓣推荐，不影响 TMDB 推荐。'
            )}
            {form.RecommendationDataSource === 'Douban' &&
              !form.EnableSimilarRecommendations && (
                <p role='status' className='text-xs text-apex-muted'>
                  当前仅使用豆瓣，关闭相似推荐后将不显示相关推荐。
                </p>
              )}
          </Group>
          <Group title='豆瓣访问方式'>
            <p>
              数据与图片可分别选择访问方式。用户个人设置优先，自定义地址会下发至浏览器，请勿填入密钥。
            </p>
            {choice(
              'DoubanProxyType',
              '豆瓣数据访问方式',
              doubanDataSourceOptions
            )}
            {form.DoubanProxyType === 'custom' &&
              text(
                'DoubanProxy',
                '豆瓣代理地址',
                'https://proxy.example.com/fetch?url=',
                '在地址后追加编码后的目标网址。留空时回退到直连。'
              )}
            {choice(
              'DoubanImageProxyType',
              '豆瓣图片访问方式',
              doubanImageProxyTypeOptions
            )}
            {form.DoubanImageProxyType === 'custom' &&
              text(
                'DoubanImageProxy',
                '豆瓣图片代理地址',
                'https://proxy.example.com/fetch?url=',
                '在地址后追加编码后的图片网址。留空时使用服务器代理。'
              )}
            <ServiceCheck service='douban' saved={config.SiteConfig} />
          </Group>
          <Group title='TMDB 影视资料'>
            {text(
              'TMDBApiKey',
              'TMDB API Key',
              '多个 Key 用英文逗号分隔',
              <>
                多个密钥轮询使用。
                <a
                  className='underline'
                  href='https://www.themoviedb.org/settings/api'
                  target='_blank'
                  rel='noopener noreferrer'
                >
                  获取 TMDB API Key
                </a>
              </>,
              'secret'
            )}
            <NetworkOptions
              addresses={[
                form.TMDBProxy,
                form.TMDBReverseProxy,
                form.TMDBImageBaseUrl,
              ]}
            >
              <p className='admin-message'>
                反向代理替换官方 API 地址。Node.js
                可再通过系统代理连接该地址，Cloudflare 部署会忽略系统代理。
              </p>
              {text('TMDBProxy', 'TMDB 系统代理', 'http://127.0.0.1:7890')}
              {text(
                'TMDBReverseProxy',
                'TMDB 反向代理',
                'https://api.themoviedb.org',
                '留空使用官方 API。无需添加 /3 路径。'
              )}
              {text(
                'TMDBImageBaseUrl',
                'TMDB 图片默认地址',
                'https://image.tmdb.org',
                userDefault
              )}
            </NetworkOptions>
            <ServiceCheck
              service='tmdb'
              saved={config.SiteConfig}
              changed={hasChanges(
                'TMDBApiKey',
                'TMDBProxy',
                'TMDBReverseProxy'
              )}
            />
          </Group>
          <Group title='动漫资料与番剧日历'>
            {choice(
              'BangumiDataSource',
              '默认动漫数据源',
              {
                direct: '直连',
                'server-proxy': '服务器代理',
                sakura: '镜像站（自动寻址）',
                'custom-baseurl': '自定义 Base URL',
              },
              userDefault
            )}
            {form.BangumiDataSource === 'custom-baseurl' && (
              <>
                {text(
                  'BangumiCustomBaseUrl',
                  '动漫自定义 Base URL',
                  'https://bangumi-proxy.example.com'
                )}
                {text(
                  'BangumiCustomImageBaseUrl',
                  '动漫自定义图片地址',
                  'https://bangumi-proxy.example.com'
                )}
              </>
            )}
            {choice(
              'AnimeScheduleDataSource',
              '番剧时刻表数据源',
              ANIME_SCHEDULE_LABELS,
              '网页与 TV 共用。自动模式会在数据源失败或无数据时尝试其他来源。'
            )}
            <NetworkOptions
              addresses={[
                form.LiveChartProxy,
                form.BangumiApiBaseUrl,
                form.BangumiImageBaseUrl,
                form.BangumiProxy,
              ]}
            >
              <p className='admin-message'>
                服务器按下方连接方式选择 Bangumi
                上游，再通过系统代理发起请求。Cloudflare 与 EdgeOne 部署会忽略
                Bangumi 系统代理。
              </p>
              {(form.AnimeScheduleDataSource === 'bangumi' ||
                form.AnimeScheduleDataSource === 'auto') &&
                text(
                  'LiveChartProxy',
                  'LiveChart 系统代理',
                  'http://127.0.0.1:7890',
                  '时刻表使用 Bangumi + LiveChart 来源时生效。留空直连。'
                )}
              {choice(
                'BangumiServerProxyMode',
                '服务器代理连接方式',
                {
                  direct: '直连',
                  'custom-baseurl': '自定义',
                  sakura: '镜像站（自动寻址）',
                },
                '用于服务器代理模式及站内日历接口，与用户选择的直连或自定义地址相互独立。'
              )}
              {form.BangumiServerProxyMode === 'custom-baseurl' && (
                <>
                  {text(
                    'BangumiApiBaseUrl',
                    'Bangumi Base URL',
                    'https://api.bgm.tv'
                  )}
                  {text(
                    'BangumiImageBaseUrl',
                    'Bangumi 图片 Base URL',
                    'https://proxy.example.com',
                    '留空时使用服务器图片代理。'
                  )}
                </>
              )}
              {text(
                'BangumiProxy',
                'Bangumi 系统代理',
                'http://127.0.0.1:7890',
                '留空时服务器直接连接所选上游。'
              )}
              <details onToggle={handleToggle}>
                <summary className='cursor-pointer text-sm font-semibold'>
                  Bangumi Cloudflare Workers 代理脚本
                </summary>
                <p className='mb-3 text-xs text-apex-muted'>
                  部署后的域名可填入 Bangumi Base URL 和图片 Base URL。
                </p>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  icon={<Copy size={14} />}
                  onClick={async () => {
                    try {
                      if (await copyScript())
                        showSuccess('已复制 Bangumi Workers 脚本', showAlert);
                    } catch {
                      showError('复制失败，请重试', showAlert);
                    }
                  }}
                >
                  {copyLabel}
                </ApexButton>
                <pre className='mt-3 max-h-48 overflow-auto rounded-lg border border-apex-line p-3 text-xs'>
                  <code>{preview}</code>
                </pre>
              </details>
            </NetworkOptions>
            <ServiceCheck
              service='bangumi'
              saved={config.SiteConfig}
              changed={hasChanges(
                'BangumiServerProxyMode',
                'BangumiApiBaseUrl',
                'BangumiProxy'
              )}
            />
          </Group>
        </>
      )}

      {section === 'playbackConfig' && (
        <>
          <Group title='播放默认值'>
            {number(
              'DefaultPlaybackRate',
              '默认播放倍速',
              '0.5–3 倍。' + userDefault,
              0.5,
              3,
              0.05
            )}
            {toggle(
              'AutoPlayNextDefault',
              '默认自动连播',
              '当前集结束后自动播放下一集。' + userDefault
            )}
            {toggle(
              'AutoSwitchOnErrorDefault',
              '默认播放失败自动换源',
              '每集失败后最多自动尝试一次智能切源，可在个人设置中覆盖。'
            )}
            {number(
              'DefaultSkipIntroSeconds',
              '默认跳过片头（秒）',
              '仅应用于未设置跳过规则的影片。0 表示不跳过。',
              0,
              600
            )}
            {number(
              'DefaultSkipOutroSeconds',
              '默认跳过片尾（秒）',
              '仅应用于未设置跳过规则的影片。0 表示不跳过。',
              0,
              600
            )}
            {toggle(
              'DanmakuAutoLoadDefault',
              '默认自动加载弹幕',
              '自动匹配并加载弹幕。' + userDefault
            )}
          </Group>
          <Group title='弹幕服务'>
            {choice(
              'DanmakuSourceType',
              '弹幕源类型',
              { builtin: '内置源', custom: '自定义源' },
              form.DanmakuSourceType === 'builtin'
                ? '内置源为共享服务，高峰期可能不稳定。'
                : undefined
            )}
            {form.DanmakuSourceType === 'custom' && (
              <>
                {text(
                  'DanmakuApiBase',
                  '弹幕 API 地址',
                  'http://localhost:9321',
                  <a
                    className='underline'
                    href='https://github.com/huangxd-/danmu_api.git'
                    target='_blank'
                    rel='noopener noreferrer'
                  >
                    查看弹幕服务部署说明
                  </a>
                )}
                {text(
                  'DanmakuApiToken',
                  '弹幕 API Token',
                  '填写服务访问令牌',
                  undefined,
                  'secret'
                )}
                {toggle(
                  'DanmakuFallbackEnabled',
                  '自定义服务失败时回退内置源',
                  '网络或服务异常时，搜索词、匹配文件名或剧集 ID 会发给内置服务。不会转发视频 URL 和访问令牌。'
                )}
              </>
            )}
            <div className='flex flex-wrap items-center gap-3'>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                disabled={isLoading('testDanmaku')}
                onClick={() =>
                  void withLoading('testDanmaku', async () => {
                    try {
                      const response = await fetch(
                        '/api/danmaku/search?keyword=test&probe=1',
                        {
                          cache: 'no-store',
                          signal: AbortSignal.timeout(15000),
                        }
                      );
                      const data = await response.json();
                      if (
                        !response.ok ||
                        data?.success === false ||
                        !Array.isArray(data?.animes)
                      )
                        throw new Error();
                      showSuccess(
                        '当前已保存的弹幕源可正常响应搜索请求',
                        showAlert
                      );
                    } catch {
                      showError(
                        '弹幕源未正常响应，请检查已保存的地址、令牌和网络。',
                        showAlert
                      );
                    }
                  })
                }
              >
                {isLoading('testDanmaku') ? '测试中…' : '测试弹幕连接'}
              </ApexButton>
              <span className='text-xs text-apex-muted'>
                通过已保存的弹幕源搜索 test，不使用回退源。
              </span>
            </div>
          </Group>
        </>
      )}

      {section === 'magnetConfig' && (
        <Group title='磁链搜索源与代理'>
          <p>
            默认访问原站。各站点可单独设置反向代理，修改后也会影响使用对应来源的追番订阅。
          </p>
          <NetworkOptions
            addresses={[
              form.MagnetProxy,
              form.MagnetMikanReverseProxy,
              form.MagnetDmhyReverseProxy,
              form.MagnetAcgripReverseProxy,
              form.MagnetNyaaReverseProxy,
            ]}
          >
            {text(
              'MagnetProxy',
              '系统代理',
              'http://127.0.0.1:7890',
              'Node.js 可通过此代理访问原站或指定的反向代理地址。Cloudflare 部署会忽略系统代理。'
            )}
            {text(
              'MagnetMikanReverseProxy',
              'Mikan 反向代理',
              '可选，填写基础地址'
            )}
            {text(
              'MagnetDmhyReverseProxy',
              '动漫花园反向代理',
              '可选，填写基础地址'
            )}
            {text(
              'MagnetAcgripReverseProxy',
              'ACG.RIP 反向代理',
              '可选，填写基础地址'
            )}
            {text(
              'MagnetNyaaReverseProxy',
              'Nyaa 反向代理',
              '可选，填写基础地址'
            )}
          </NetworkOptions>
        </Group>
      )}

      {section === 'pansouConfig' && (
        <Group title='Pansou 网盘搜索'>
          {text(
            'PansouApiUrl',
            'Pansou API 地址',
            'http://localhost:8888',
            <a
              className='underline'
              href='https://github.com/fish2018/pansou'
              target='_blank'
              rel='noopener noreferrer'
            >
              查看 Pansou 部署说明
            </a>
          )}
          {text('PansouUsername', 'Pansou 账号', '可选，服务启用认证时填写')}
          {text(
            'PansouPassword',
            'Pansou 密码',
            '可选，服务启用认证时填写',
            undefined,
            'secret'
          )}
          {text(
            'PansouKeywordBlocklist',
            '网盘搜索屏蔽词',
            '使用逗号分隔',
            '过滤包含这些词的网盘搜索结果。'
          )}
        </Group>
      )}

      {section === 'analyticsConfig' && (
        <Group title='网站访问统计'>
          {toggle(
            'AnalyticsEnabled',
            '启用流量统计',
            '在站点页面加载所选服务的统计脚本。'
          )}
          {form.AnalyticsEnabled && (
            <>
              {choice('AnalyticsProvider', '统计服务', {
                umami: 'Umami',
                google: 'Google Analytics',
                clarity: 'Microsoft Clarity',
                custom: '自定义代码',
              })}
              {form.AnalyticsProvider === 'umami' &&
                text(
                  'AnalyticsScriptUrl',
                  'Umami 脚本地址',
                  'https://example.com/script.js'
                )}
              {form.AnalyticsProvider !== 'custom' &&
                text(
                  'AnalyticsWebsiteId',
                  form.AnalyticsProvider === 'google'
                    ? 'Measurement ID'
                    : form.AnalyticsProvider === 'clarity'
                      ? 'Project ID'
                      : '网站 ID (Website ID)',
                  '填写所选服务的 ID'
                )}
              {form.AnalyticsProvider === 'custom' &&
                text(
                  'AnalyticsCustomScript',
                  '自定义统计代码',
                  '仅粘贴 JavaScript 代码正文',
                  '此代码将在全站执行。请确认来源可信，不要包含 <script> 标签。',
                  'area'
                )}
            </>
          )}
        </Group>
      )}

      <div className='apex-admin-action-bar'>
        <ApexButton
          type='submit'
          data-admin-save
          tone='primary'
          size='md'
          pull={false}
          disabled={isLoading('saveSiteConfig')}
          icon={
            isLoading('saveSiteConfig') ? (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            ) : undefined
          }
        >
          {isLoading('saveSiteConfig') ? '保存中…' : '保存修改'}
        </ApexButton>
      </div>
      <AlertModal {...alertModal} onClose={hideAlert} />
    </form>
  );
}
