import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { operatorScopes } from '@/lib/admin-access';
import { normalizeBranding } from '@/lib/admin-branding';
import { AdminConfigConflictError } from '@/lib/admin-config-snapshot';
import { adminConfigVersion } from '@/lib/admin-config-version';
import {
  isSiteScope,
  pickSiteFields,
  SiteFieldError,
  validateAnalytics,
} from '@/lib/admin-site-settings';
import { configSelfCheck, getConfig } from '@/lib/config';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行管理员配置',
      },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();

    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const username = authInfo.username;

    // 权限校验 - 使用v2用户系统
    if (username !== process.env.USERNAME) {
      const userInfo = await db.getUserInfoV2(username, { bypassCache: true });
      if (!userInfo || userInfo.role !== 'admin' || userInfo.banned) {
        return NextResponse.json({ error: '权限不足' }, { status: 401 });
      }
    }

    const scope: unknown = body?.scope;
    if (scope !== undefined && !isSiteScope(scope)) {
      return NextResponse.json({ error: '未知配置页面' }, { status: 400 });
    }
    if (
      username !== process.env.USERNAME &&
      !operatorScopes.some((key) => key === scope)
    ) {
      return NextResponse.json(
        { error: '该设置仅限站长修改' },
        { status: 403 }
      );
    }
    const revision = request.headers.get('if-match')?.replace(/^"|"$/g, '');
    if (scope && !revision) {
      return NextResponse.json(
        { error: '配置版本已失效，请刷新后保存' },
        { status: 428 }
      );
    }
    const patch = pickSiteFields(scope, scope ? body.settings : body);
    if (scope === 'brandingConfig') {
      try {
        const branding = normalizeBranding(patch.Branding);
        if (branding.hidden.length === branding.order.length) {
          throw new Error('请至少保留一个首页内容模块');
        }
        patch.Branding = branding;
      } catch (error) {
        throw new SiteFieldError(
          error instanceof Error ? error.message : '品牌设置格式无效'
        );
      }
    }

    await getConfig();
    await db.updateAdminConfig((latest) => {
      if (
        revision &&
        adminConfigVersion(configSelfCheck(structuredClone(latest))) !==
          revision
      ) {
        throw new AdminConfigConflictError();
      }
      const merged = { ...latest.SiteConfig, ...patch };
      if (scope === 'analyticsConfig' || (!scope && patch.AnalyticsEnabled))
        validateAnalytics(merged);
      latest.SiteConfig = merged;
    });

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store', // 不缓存结果
        },
      }
    );
  } catch (error) {
    if (error instanceof SiteFieldError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof AdminConfigConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    reportAppError(error, '更新站点配置失败');
    return NextResponse.json(
      {
        ...{
          error: '更新站点配置失败',
          details: (error as Error).message,
        },
        ...appErrorPayload(error, '后台配置服务', 500),
      },
      { status: 500 }
    );
  }
}
