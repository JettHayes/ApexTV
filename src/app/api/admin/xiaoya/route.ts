import { appErrorPayload } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { restoreXiaoyaSecrets } from '@/lib/admin-config-mask';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { normalizeApiBaseUrl } from '@/lib/url';
import { XiaoyaClient } from '@/lib/xiaoya.client';

export const runtime = 'nodejs';

/**
 * POST /api/admin/xiaoya
 * 管理小雅配置
 */
export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();
    const { action, ...configData } = body;

    if (action === 'test') {
      // 测试连接
      try {
        const latestConfig = await getConfig({ bypassCache: true });
        const restored = restoreXiaoyaSecrets(
          {
            Enabled: Boolean(configData.Enabled),
            ServerURL: normalizeApiBaseUrl(configData.ServerURL),
            Token: configData.Token,
            Username: configData.Username,
            Password: configData.Password,
            DisableVideoPreview: Boolean(configData.DisableVideoPreview),
          },
          latestConfig.XiaoyaConfig
        );
        const client = new XiaoyaClient(
          normalizeApiBaseUrl(configData.ServerURL),
          configData.Username,
          restored?.Password,
          restored?.Token
        );

        // 尝试列出根目录
        await client.listDirectory('/');

        return NextResponse.json({ success: true, message: '连接成功' });
      } catch (error) {
        return NextResponse.json(
          { success: false, message: (error as Error).message },
          { status: 400 }
        );
      }
    }

    if (action === 'save') {
      // 保存配置
      const config = await getConfig({ bypassCache: true });

      config.XiaoyaConfig = restoreXiaoyaSecrets(
        {
          Enabled: configData.Enabled || false,
          ServerURL: normalizeApiBaseUrl(configData.ServerURL),
          Token: configData.Token,
          Username: configData.Username,
          Password: configData.Password,
          DisableVideoPreview: configData.DisableVideoPreview || false,
        },
        config.XiaoyaConfig
      );

      await db.saveAdminConfig(config);

      return NextResponse.json({ success: true, message: '保存成功' });
    }

    return NextResponse.json({ error: '无效的操作' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {...{ error: (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
