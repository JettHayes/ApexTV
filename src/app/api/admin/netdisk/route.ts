import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { adminConfigVersion } from '@/lib/admin-config-version';
import type { AdminConfig } from '@/lib/admin.types';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { configSelfCheck } from '@/lib/config';
import { db } from '@/lib/db';
import { assertBaiduCookieHeaderSafe, normalizeBaiduCookie } from '@/lib/netdisk/baidu.client';
import {
  assertMobileAuthorizationHeaderSafe,
  normalizeMobileAuthorization,
} from '@/lib/netdisk/mobile.client';
import {
  normalizePan123Account,
  normalizePan123Password,
  validatePan123Credentials,
} from '@/lib/netdisk/pan123.client';
import { assertPan115CookieHeaderSafe, normalizePan115Cookie, validatePan115Cookie } from '@/lib/netdisk/pan115.client';
import {
  assertQuarkCookieHeaderSafe,
  normalizeQuarkCookie,
  validateQuarkCookieReadable,
} from '@/lib/netdisk/quark.client';
import { normalizeTianyiAccount, normalizeTianyiPassword, validateTianyiCredentials } from '@/lib/netdisk/tianyi.client';
import {
  assertUCCookieHeaderSafe,
  normalizeUCCookie,
  validateUCCookieReadable,
} from '@/lib/netdisk/uc.client';

export const runtime = 'nodejs';

// 默认值仅用于首次添加服务。旧版未提交的网盘和字段一律保留。
const diskDefaults = {
  Quark: { Enabled: false, Cookie: '', SavePath: '/', PlayMode: 'transcode_first', MultiThreadPlayback: false },
  Mobile: { Enabled: false, Authorization: '' },
  Baidu: { Enabled: false, Cookie: '' },
  Tianyi: { Enabled: false, Account: '', Password: '' },
  Pan123: { Enabled: false, Account: '', Password: '' },
  UC: { Enabled: false, Cookie: '', Token: '', SavePath: '/' },
  Pan115: { Enabled: false, Cookie: '' },
} satisfies Required<NonNullable<AdminConfig['NetDiskConfig']>>;

type Disk = keyof typeof diskDefaults;
const diskNames = Object.keys(diskDefaults) as Disk[];
const normalizeFields: Record<Disk, Partial<Record<string, (value: string) => string>>> = {
  Quark: { Cookie: assertQuarkCookieHeaderSafe },
  Mobile: { Authorization: assertMobileAuthorizationHeaderSafe },
  Baidu: { Cookie: assertBaiduCookieHeaderSafe },
  Tianyi: { Account: normalizeTianyiAccount, Password: normalizeTianyiPassword },
  Pan123: { Account: normalizePan123Account, Password: normalizePan123Password },
  UC: { Cookie: assertUCCookieHeaderSafe, Token: (value) => value.trim() },
  Pan115: { Cookie: assertPan115CookieHeaderSafe },
};

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      { error: '不支持本地存储进行管理员配置' },
      { status: 400 }
    );
  }

  try {
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo?.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (authInfo.username !== process.env.USERNAME) {
      return NextResponse.json({ error: '仅站长可管理网盘' }, { status: 403 });
    }

    const body = await request.json();
    const { action, Quark, Mobile, Baidu, Tianyi, Pan123, UC, Pan115, provider } = body;

    if (action === 'save') {
      const disk = diskNames.find((key) => key.toLowerCase() === provider);
      if (provider !== undefined && (!disk || typeof body[disk]?.Enabled !== 'boolean')) {
        return NextResponse.json({ error: '网盘配置无效' }, { status: 400 });
      }

      const updates = new Map<Disk, Record<string, string | boolean>>();
      for (const key of disk ? [disk] : diskNames) {
        const input = body[key];
        if (input === undefined) continue;
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          return NextResponse.json({ error: '网盘配置格式无效' }, { status: 400 });
        }
        const patch: Record<string, string | boolean> = {};
        for (const [field, fallback] of Object.entries(diskDefaults[key])) {
          const value = input[field];
          if (value === undefined) continue;
          if (typeof value !== typeof fallback ||
              (field === 'PlayMode' && !['direct_first', 'transcode_first'].includes(value))) {
            return NextResponse.json({ error: '请检查网盘设置：' + key + '.' + field }, { status: 400 });
          }
          const normalize = normalizeFields[key][field];
          try {
            patch[field] = normalize && value ? normalize(value) : (value || fallback);
          } catch {
            return NextResponse.json({ error: '网盘凭据格式有误：' + key + '.' + field }, { status: 400 });
          }
        }
        if (Object.keys(patch).length) updates.set(key, patch);
      }
      if (!updates.size) {
        return NextResponse.json({ error: '未提供可保存的网盘设置' }, { status: 400 });
      }
      const revision = request.headers.get('if-match')?.replace(/^"|"$/g, '');
      if (disk && !revision) {
        return NextResponse.json({ error: '请刷新配置后重试' }, { status: 428 });
      }
      await db.updateAdminConfig((current) => {
        if (revision && adminConfigVersion(configSelfCheck(structuredClone(current))) !== revision) {
          throw new Error('CONFIG_VERSION_CONFLICT');
        }
        const next = { ...current.NetDiskConfig };
        updates.forEach((patch, key) => {
          Object.assign(next, { [key]: { ...(next[key] ?? diskDefaults[key]), ...patch } });
        });
        current.NetDiskConfig = next;
      });

      return NextResponse.json({ success: true, message: '保存成功' });
    }

    if (action === 'validate') {
      if (provider === 'mobile') {
        if (!Mobile?.Authorization) {
          return NextResponse.json({ error: '请先填写移动云盘 Authorization' }, { status: 400 });
        }

        normalizeMobileAuthorization(Mobile.Authorization);
        return NextResponse.json({
          success: true,
          message: '移动云盘 Authorization 格式正常',
        });
      }
      if (provider === 'baidu') {
        if (!Baidu?.Cookie) {
          return NextResponse.json({ error: '请先填写百度网盘 Cookie' }, { status: 400 });
        }
        normalizeBaiduCookie(Baidu.Cookie);
        return NextResponse.json({
          success: true,
          message: '百度网盘 Cookie 格式正常',
        });
      }
      if (provider === 'tianyi') {
        if (!Tianyi?.Account || !Tianyi?.Password) {
          return NextResponse.json({ error: '请先填写天翼云盘账号和密码' }, { status: 400 });
        }
        await validateTianyiCredentials(
          normalizeTianyiAccount(Tianyi.Account),
          normalizeTianyiPassword(Tianyi.Password)
        );
        return NextResponse.json({
          success: true,
          message: '天翼云盘账号密码可用',
        });
      }
      if (provider === 'pan123') {
        if (!Pan123?.Account || !Pan123?.Password) {
          return NextResponse.json({ error: '请先填写123网盘账号和密码' }, { status: 400 });
        }
        await validatePan123Credentials(
          normalizePan123Account(Pan123.Account),
          normalizePan123Password(Pan123.Password)
        );
        return NextResponse.json({
          success: true,
          message: '123网盘账号密码可用',
        });
      }
      if (provider === 'uc') {
        if (!UC?.Cookie) {
          return NextResponse.json({ error: '请先填写UC Cookie' }, { status: 400 });
        }
        await validateUCCookieReadable(normalizeUCCookie(UC.Cookie));
        return NextResponse.json({
          success: true,
          message: 'UC Cookie 可读',
        });
      }
      if (provider === 'pan115') {
        if (!Pan115?.Cookie) {
          return NextResponse.json({ error: '请先填写115 Cookie' }, { status: 400 });
        }
        await validatePan115Cookie(normalizePan115Cookie(Pan115.Cookie));
        return NextResponse.json({
          success: true,
          message: '115 Cookie 格式正常',
        });
      }

      if (!Quark?.Cookie) {
        return NextResponse.json({ error: '请先填写夸克 Cookie' }, { status: 400 });
      }
      await validateQuarkCookieReadable(normalizeQuarkCookie(Quark.Cookie));

      return NextResponse.json({
        success: true,
        message: '夸克cookie正常',
      });
    }

    return NextResponse.json({ error: '未知操作' }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && error.message === 'CONFIG_VERSION_CONFLICT') {
      return NextResponse.json({ error: '配置已变更，请刷新后重试' }, { status: 409 });
    }
    reportAppError(error, "[Admin NetDisk] 操作失败");
    return NextResponse.json(
      {...{ error: error instanceof Error ? error.message : '操作失败' }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
