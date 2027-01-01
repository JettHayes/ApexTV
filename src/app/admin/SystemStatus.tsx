'use client';

import { useEffect, useState } from 'react';

import type { SourceCheck } from './SourceSettings';
import type { AdminConfig } from '@/lib/admin.types';
import { ApexButton } from '@/components/ui/ApexButton';

type Runtime = {
  Version: string;
  StorageType: string;
  TVModeEnabled: boolean;
  TV_REMOTE_AVAILABLE: boolean;
  EnableOfflineDownload: boolean;
  WatchRoom?: { enabled: boolean; serverType: string };
};
export type AdminChange = {
  time: number;
  actor: string;
  section: string;
  fields: string[];
};

function dateText(value?: number | string) {
  if (!value) return '暂无记录';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('zh-CN')
    : '暂无记录';
}
const status = (on?: boolean) => (on ? '已启用' : '未启用');

export function SystemStatus({
  config,
  owner,
  changes,
  go,
  mode,
  sourceCheck,
  refresh,
}: {
  refresh: (showLoading: boolean, fromStatus: boolean) => Promise<void>;
  owner: boolean;
  mode: string;
  sourceCheck: SourceCheck | null;
  config: AdminConfig;
  changes: AdminChange[];
  go: (key: string) => void;
}) {
  const [runtime, setRuntime] = useState<Runtime | undefined>(undefined);
  const [tick, setTick] = useState(0);
  const [updating, setUpdating] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    setFailed(false);
    fetch('/api/server-config', { cache: 'no-store', signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((result) => {
        if (!ctrl.signal.aborted) setRuntime(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [tick]);
  const site = config.SiteConfig;
  const sources = config.SourceConfig || [];
  const videoCount = sources.filter((source) => !source.disabled).length;
  const emby = config.EmbyConfig;
  const rows = [
    [
      '视频源',
      videoCount + ' 启用 / ' + (sources.length - videoCount) + ' 停用',
      'videoSource',
    ],
    ['TMDB', site.TMDBApiKey?.trim() ? '已配置' : '未配置', 'metadataConfig'],
    ['豆瓣', site.DoubanProxyType || '默认', 'metadataConfig'],
    ['Bangumi', site.BangumiDataSource || '默认', 'metadataConfig'],
    ['OpenList', status(config.OpenListConfig?.Enabled), 'openListConfig'],
    [
      'Emby',
      emby?.Sources
        ? emby.Sources.filter((item) => item.enabled).length + ' 个已启用'
        : status(emby?.Enabled),
      'embyConfig',
    ],
    ['小雅', status(config.XiaoyaConfig?.Enabled), 'xiaoyaConfig'],
    ['音乐服务', status(config.MusicConfig?.Enabled), 'musicConfig'],
    ['漫画服务', status(config.SuwayomiConfig?.Enabled), 'suwayomiConfig'],
    ['电子书服务', status(config.OPDSConfig?.Enabled), 'opdsConfig'],
    ['网盘搜索', site.PansouApiUrl ? '已配置' : '未配置', 'pansouConfig'],
    [
      '弹幕服务',
      site.DanmakuSourceType === 'builtin' ? '内置源' : '自定义源',
      'playbackConfig',
    ],
    ['网络直播', status(config.WebLiveEnabled), 'webLive'],
    ['AI 问片', status(config.AIConfig?.Enabled), 'aiConfig'],
    ['邮件通知', status(config.EmailConfig?.enabled), 'emailConfig'],
    ['Telegram Bot', status(config.TelegramConfig?.enabled), 'telegramConfig'],
  ];
  return (
    <div className='apex-admin-fields space-y-6'>
      <section className='apex-admin-config-group space-y-4'>
        <div className='admin-inline'>
          <h3>运行环境</h3>
          <ApexButton
            type='button'
            tone='surface'
            size='sm'
            disabled={updating}
            onClick={async () => {
              setUpdating(true);
              try {
                await refresh(false, true);
                setTick((t) => t + 1);
              } catch {
                setFailed(true);
              } finally {
                setUpdating(false);
              }
            }}
          >
            {updating ? '读取中…' : '刷新运行信息'}
          </ApexButton>
        </div>
        {failed ? (
          <p role='alert'>读取运行信息失败，请重试。</p>
        ) : runtime ? (
          <dl className='admin-status'>
            {Object.entries({
              站点版本: runtime.Version,
              运行模式:
                mode === 'lite' ? 'Lite' : mode === 'full' ? '完整版' : '未知',
              存储类型: runtime.StorageType,
              观影室: runtime.WatchRoom?.enabled
                ? runtime.WatchRoom.serverType === 'external'
                  ? '外部服务'
                  : '内置服务'
                : '未启用',
              'TV 模式': status(runtime.TVModeEnabled),
              电视遥控: runtime.TV_REMOTE_AVAILABLE ? '可用' : '不可用',
              离线下载: status(runtime.EnableOfflineDownload),
            }).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p role='status'>读取中…</p>
        )}
        <p>观影室、TV 模式和离线下载由部署环境决定。</p>
      </section>
      <section className='apex-admin-config-group space-y-4'>
        <h3 className='apex-admin-group-title'>服务配置状态</h3>
        <p>
          以下为已保存的设置。点击服务进入对应页面，可在支持检测的页面验证连接。
        </p>
        <div className='admin-status'>
          {rows
            .filter(
              ([, , key]) => owner || key === 'videoSource' || key === 'webLive'
            )
            .map(([label, value, key]) => (
              <button key={label} type='button' onClick={() => go(key)}>
                <span>{label}</span>
                <strong>{value}</strong>
              </button>
            ))}
        </div>
      </section>
      <section className='apex-admin-config-group space-y-4'>
        <h3 className='apex-admin-group-title'>最近任务</h3>
        <dl className='admin-status'>
          <div>
            <dt>视频源检测 · 本次会话</dt>
            <dd>{sourceCheck ? dateText(sourceCheck.time) : '尚未检测'}</dd>
            {sourceCheck && (
              <span>
                共 {sourceCheck.total} 个，连接失败 {sourceCheck.failed}{' '}
                个，无结果 {sourceCheck.empty} 个
              </span>
            )}
          </div>
          {owner && (
            <>
              <div>
                <dt>书源订阅同步</dt>
                <dd>
                  {dateText(
                    (config.OPDSConfig?.LegadoSubscriptions || []).reduce(
                      (last, item) => Math.max(last, item.lastSyncAt || 0),
                      0
                    )
                  )}
                </dd>
                <span>
                  最近同步有错误的订阅{' '}
                  {
                    (config.OPDSConfig?.LegadoSubscriptions || []).filter(
                      (item) => item.lastError
                    ).length
                  }{' '}
                  个
                </span>
              </div>
              <div>
                <dt>配置订阅检查</dt>
                <dd>{dateText(config.ConfigSubscribtion?.LastCheck)}</dd>
              </div>
              <div>
                <dt>OpenList 扫描</dt>
                <dd>{dateText(config.OpenListConfig?.LastRefreshTime)}</dd>
              </div>
              <div>
                <dt>追番检查</dt>
                <dd>
                  {dateText(
                    (
                      config.AnimeSubscriptionConfig?.Subscriptions || []
                    ).reduce(
                      (last, sub) => Math.max(last, sub.lastCheckTime || 0),
                      0
                    )
                  )}
                </dd>
              </div>
            </>
          )}
        </dl>
      </section>
      <section className='apex-admin-config-group space-y-4'>
        <h3 className='apex-admin-group-title'>配置修改记录</h3>
        <p>
          仅显示本次打开后台后重新读取到的配置变化，最多 30
          条。账号为当前操作者，不含配置值。其他管理员同时修改的内容也可能出现在对比结果中。
        </p>
        {!changes.length ? (
          <p>本次暂无配置变更</p>
        ) : (
          <ol>
            {changes.map((entry, i) => (
              <li key={i}>
                <strong>
                  {entry.section} · {entry.actor}
                </strong>
                　{dateText(entry.time)}
                <p>{entry.fields.join('、')}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
