'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';

import { getAdminConfigVersion } from '@/lib/admin-config-client';
import {
  HOME_SECTIONS,
  normalizeBranding,
  readBranding,
  type AdminBranding,
} from '@/lib/admin-branding';
import type { AdminConfig } from '@/lib/admin.types';
import { ApexButton } from '@/components/ui/ApexButton';

import { AdminField, AdminSwitch } from './AdminControls';

function localTime(iso: string) {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

export function BrandSettings({
  config,
  refreshConfig,
}: {
  config: AdminConfig;
  refreshConfig: () => Promise<void>;
}) {
  const [value, setValue] = useState(() =>
    readBranding(config.SiteConfig.Branding)
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  function patch(change: Partial<AdminBranding>) {
    setSaved(false);
    setError('');
    setValue((prev) => ({ ...prev, ...change }));
  }
  function move(index: number, delta: number) {
    const order = [...value.order];
    const next = index + delta;
    [order[index], order[next]] = [order[next], order[index]];
    patch({ order });
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      const Branding = normalizeBranding(value);
      if (Branding.hidden.length === Branding.order.length)
        throw new Error('请至少保留一个首页内容模块');
      const response = await fetch('/api/admin/site', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'If-Match': getAdminConfigVersion(config),
        },
        body: JSON.stringify({
          scope: 'brandingConfig',
          settings: { Branding },
        }),
      });
      if (!response.ok)
        throw new Error((await response.json()).error || '未能保存站点外观');
      await refreshConfig();
      setValue(Branding);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className='apex-admin-fields space-y-6'>
      <fieldset className='apex-admin-config-group space-y-4' disabled={busy}>
        <h3 className='apex-admin-group-title'>站点品牌</h3>
        <AdminField
          label='站点描述'
          hint='用于网页和分享卡片，最多 300 字。留空使用默认描述。'
        >
          <textarea
            rows={3}
            maxLength={300}
            value={value.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </AdminField>
        {(['logo', 'favicon'] as const).map((key) => (
          <AdminField
            key={key}
            label={key === 'logo' ? '站点 Logo' : '浏览器图标 Favicon'}
            hint='支持站内路径或 HTTP(S) 图片链接，留空恢复默认。'
          >
            <input
              value={value[key]}
              placeholder={key === 'logo' ? '/logo.svg' : '/favicon.ico'}
              onChange={(e) => patch({ [key]: e.target.value })}
            />
          </AdminField>
        ))}
      </fieldset>
      <fieldset className='apex-admin-config-group space-y-4' disabled={busy}>
        <h3 className='apex-admin-group-title'>公告发布计划</h3>
        <div className='admin-inline'>
          <span>启用站点公告</span>
          <AdminSwitch
            label='启用站点公告'
            checked={value.announcementEnabled}
            onChange={(announcementEnabled) => patch({ announcementEnabled })}
          />
        </div>
        {(['startsAt', 'endsAt'] as const).map((key) => (
          <AdminField
            key={key}
            label={key === 'startsAt' ? '开始时间' : '结束时间'}
            hint='按当前设备时区填写，留空不限制。'
          >
            <input
              type='datetime-local'
              value={localTime(value[key])}
              onChange={(e) =>
                patch({
                  [key]: e.target.value
                    ? new Date(e.target.value).toISOString()
                    : '',
                })
              }
            />
          </AdminField>
        ))}
        <p>
          在基本设置中编辑公告内容。访客下次加载站点时按此时间判断是否展示。
        </p>
      </fieldset>
      <fieldset className='apex-admin-config-group space-y-4' disabled={busy}>
        <h3 className='apex-admin-group-title'>首页模块管理</h3>
        <p>
          首页轮播图固定在顶部。其余模块按以下顺序显示，用户偏好、功能权限和内容可用性仍然生效。
        </p>
        <div className='admin-inline'>
          <span>首页轮播图</span>
          <AdminSwitch
            label='首页轮播图'
            checked={value.banner}
            onChange={(banner) => patch({ banner })}
          />
        </div>
        {value.order.map((key, index) => (
          <div key={key} className='admin-inline'>
            <span>{HOME_SECTIONS[key]}</span>
            <button
              type='button'
              aria-label={'上移' + HOME_SECTIONS[key]}
              data-admin-edit
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp size={16} />
            </button>
            <button
              type='button'
              aria-label={'下移' + HOME_SECTIONS[key]}
              data-admin-edit
              disabled={index === value.order.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown size={16} />
            </button>
            <AdminSwitch
              label={HOME_SECTIONS[key]}
              checked={!value.hidden.includes(key)}
              onChange={(show) =>
                patch({
                  hidden: show
                    ? value.hidden.filter((id) => id !== key)
                    : [...value.hidden, key],
                })
              }
            />
          </div>
        ))}
      </fieldset>
      <div className='apex-admin-action-bar' data-admin-save>
        {error && (
          <span role='alert' className='text-red-600'>
            {error}
          </span>
        )}
        {saved && <span role='status'>已保存，重新加载站点后生效</span>}
        <ApexButton type='button' tone='primary' disabled={busy} onClick={save}>
          {busy ? '保存中…' : '保存修改'}
        </ApexButton>
      </div>
    </div>
  );
}
