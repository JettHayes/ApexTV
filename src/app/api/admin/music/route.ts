import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { restoreMusicSecrets } from '@/lib/admin-config-mask';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { lxGetJson } from '@/lib/music-v2';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();

    const {
      Enabled,
      BaseUrl,
      Token,
      ProxyEnabled,
    } = body as {
      Enabled?: boolean;
      BaseUrl?: string;
      Token?: string;
      ProxyEnabled?: boolean;
    };

    // 参数校验
    if (
      (Enabled !== undefined && typeof Enabled !== 'boolean') ||
      (BaseUrl !== undefined && typeof BaseUrl !== 'string') ||
      (Token !== undefined && typeof Token !== 'string') ||
      (ProxyEnabled !== undefined && typeof ProxyEnabled !== 'boolean')
    ) {
      return NextResponse.json({ error: '参数格式错误' }, { status: 400 });
    }

    const adminConfig = await getConfig({ bypassCache: true });

    // 与前台共用已保存的 lxserver 地址，仅检测只读接口，不请求播放资源。
    if (body.action === 'test') {
      try {
        const result = await lxGetJson<{ list?: unknown[] } | unknown[]>(
          '/api/music/hotSearch?source=mg', 'none', AbortSignal.timeout(8000)
        );
        if (!Array.isArray(result) && !Array.isArray(result?.list)) {
          return NextResponse.json({ error: '音乐服务已响应，但热搜数据格式不匹配' }, { status: 502 });
        }
        return NextResponse.json({ ok: true });
      } catch {
        return NextResponse.json({ error: '热搜接口连接失败，请检查服务地址及音源状态' }, { status: 502 });
      }
    }

    // 更新缓存中的音乐配置（保留未修改的脱敏密钥）
    adminConfig.MusicConfig = restoreMusicSecrets(
      {
        Enabled,
        BaseUrl: normalizeApiBaseUrl(BaseUrl),
        Token,
        ProxyEnabled: ProxyEnabled ?? true,
      },
      adminConfig.MusicConfig
    );

    // 写入数据库
    await db.saveAdminConfig(adminConfig);

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store', // 不缓存结果
        },
      }
    );
  } catch (error) {
    reportAppError(error, "更新音乐配置失败");
    return NextResponse.json(
      {...{
        error: '更新音乐配置失败',
        details: (error as Error).message,
      }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
