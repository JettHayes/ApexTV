import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireAdminOrOwner } from '@/app/api/admin/_owner';
import { operatorScopes } from '@/lib/admin-access';
import { normalizeBranding } from '@/lib/admin-branding';
import { restoreSiteSecrets } from '@/lib/admin-config-mask';
import { AdminConfigConflictError } from '@/lib/admin-config-snapshot';
import { adminConfigVersion } from '@/lib/admin-config-version';
import {
  isSiteScope,
  pickSiteFields,
  SiteFieldError,
  validateAnalytics,
  validateRegistration,
} from '@/lib/admin-site-settings';
import { configSelfCheck, getConfig } from '@/lib/config';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const operator = await requireAdminOrOwner(request, {
      forbiddenStatus: 401,
    });
    if (operator instanceof NextResponse) return operator;

    const body = await request.json();

    const scope: unknown = body?.scope;
    if (scope !== undefined && !isSiteScope(scope)) {
      return NextResponse.json({ error: '未知配置页面' }, { status: 400 });
    }
    if (
      operator.role !== 'owner' &&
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
      const restoredPatch = restoreSiteSecrets(patch, latest.SiteConfig);
      const merged = { ...latest.SiteConfig, ...restoredPatch };
      if (
        scope === 'analyticsConfig' ||
        (!scope && restoredPatch.AnalyticsEnabled)
      )
        validateAnalytics(merged);
      if (
        scope === 'registrationConfig' ||
        (!scope &&
          (restoredPatch.LoginRequireTurnstile ||
            restoredPatch.RegistrationRequireTurnstile))
      )
        validateRegistration(merged);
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
