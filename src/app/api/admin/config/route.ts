import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireAdminOrOwner } from '@/app/api/admin/_owner';
import { applyOperatorChanges, operatorConfig } from '@/lib/admin-access';
import {
  maskAdminConfig,
  restoreMaskedAdminConfig,
} from '@/lib/admin-config-mask';
import { SiteFieldError, validateAnalytics } from '@/lib/admin-site-settings';
import { pendingUsers } from '@/lib/admin-user-migration';
import { db } from '@/lib/db';
import { AdminConfigResult } from '@/lib/admin.types';
import { adminConfigVersion } from '@/lib/admin-config-version';
import { configSelfCheck, getConfig } from '@/lib/config';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const operator = await requireAdminOrOwner(request, {
      forbiddenError: '当前账号没有后台管理权限',
      forbiddenStatus: 403,
    });
    if (operator instanceof NextResponse) return operator;

    const owner = operator.role === 'owner';
    const config = await getConfig({ bypassCache: true });
    const revision = adminConfigVersion(config);
    const result: AdminConfigResult = {
      Role: owner ? 'owner' : 'admin',
      Config: owner ? maskAdminConfig(config) : operatorConfig(config),
      Revision: revision,
    };
    const pending =
      result.Role === 'owner'
        ? pendingUsers(await db.getAdminConfig()).length
        : 0;
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store', // 管理员配置不缓存
        'X-Apex-Pending-Users': String(pending),
        'X-Apex-Mode':
          process.env.APEXTV_LITE === 'true' ||
          process.env.MOONTV_LITE === 'true'
            ? 'lite'
            : 'full',
      },
    });
  } catch (error) {
    reportAppError(error, '获取管理员配置失败');
    return NextResponse.json(
      appErrorPayload(error, '后台配置服务', 500),
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const operator = await requireAdminOrOwner(request, {
      forbiddenStatus: 401,
    });
    if (operator instanceof NextResponse) return operator;

    const newConfig = await request.json();
    const revision = request.headers.get('if-match')?.replace(/^"|"$/g, '');
    if (!revision)
      return NextResponse.json(
        { error: '页面配置版本已过期，请刷新后重新保存' },
        { status: 428 }
      );

    // 保存配置

    await db.updateAdminConfig((latest) => {
      const current = configSelfCheck(structuredClone(latest));
      if (adminConfigVersion(current) !== revision)
        throw new Error('CONFIG_VERSION_CONFLICT');
      if (operator.role !== 'owner') {
        if (!applyOperatorChanges(current, newConfig, adminConfigVersion))
          throw new Error('ADMIN_SCOPE');
        latest.SiteConfig.EnableMovieRequest =
          current.SiteConfig.EnableMovieRequest;
        latest.SiteConfig.MovieRequestCooldown =
          current.SiteConfig.MovieRequestCooldown;
        latest.LiveRefreshIntervalHours = current.LiveRefreshIntervalHours;
        return;
      }
      const checkedConfig = restoreMaskedAdminConfig(
        configSelfCheck(newConfig),
        latest
      );
      validateAnalytics(checkedConfig.SiteConfig);
      // 分片版本只由同步和恢复流程发布。普通设置页面只可切换启用状态。
      if (checkedConfig.OPDSConfig) {
        const submitted = checkedConfig.OPDSConfig.LegadoSubscriptions || [];
        checkedConfig.OPDSConfig.LegadoSubscriptions = (latest.OPDSConfig?.LegadoSubscriptions || []).map(item => {
          const toggle = submitted.find(entry => entry.id === item.id)?.enabled;
          return typeof toggle === 'boolean' ? { ...item, enabled: toggle } : item;
        });
      }
      checkedConfig.UserConfig.Users = latest.UserConfig?.Users || [];
      Object.assign(latest, checkedConfig);
    });

    return NextResponse.json({ success: true, message: '配置已保存' });
  } catch (error) {
    if (error instanceof SiteFieldError)
      return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof Error && error.message === 'ADMIN_SCOPE')
      return NextResponse.json(
        { error: '仅允许修改求片设置和直播刷新周期' },
        { status: 403 }
      );
    if (error instanceof Error && error.message === 'CONFIG_VERSION_CONFLICT')
      return NextResponse.json(
        { error: '配置已被其他操作修改，请刷新后重新保存' },
        { status: 409 }
      );
    reportAppError(error, '保存配置失败');
    return NextResponse.json(
      appErrorPayload(error, '后台配置服务', 500),
      { status: 500 }
    );
  }
}
