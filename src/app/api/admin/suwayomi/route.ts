import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { restoreSuwayomiSecrets } from '@/lib/admin-config-mask';
import { getConfig } from '@/lib/config';
import { SuwayomiClient } from '@/lib/suwayomi.client';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();
    const {
      ServerURL,
      AuthMode,
      Username,
      Password,
      DefaultLang,
    } = body as {
      ServerURL?: string;
      AuthMode?: 'none' | 'basic_auth' | 'simple_login';
      Username?: string;
      Password?: string;
      DefaultLang?: string;
    };

    if (!ServerURL?.trim()) {
      return NextResponse.json({ success: false, message: '请先填写 Suwayomi 服务地址' }, { status: 400 });
    }

    const latestConfig = await getConfig({ bypassCache: true });
    const restored = restoreSuwayomiSecrets(
      {
        Enabled: true,
        ServerURL: ServerURL.trim(),
        AuthMode,
        Username,
        Password,
        DefaultLang,
      },
      latestConfig.SuwayomiConfig
    );
    const resolvedPassword = restored?.Password;

    if ((AuthMode === 'basic_auth' || AuthMode === 'simple_login') && (!Username?.trim() || !resolvedPassword)) {
      return NextResponse.json({ success: false, message: '当前认证方式需要填写用户名和密码' }, { status: 400 });
    }

    const client = new SuwayomiClient({
      serverUrl: ServerURL.trim(),
      authMode: AuthMode || 'none',
      username: Username?.trim(),
      password: resolvedPassword,
    });

    const sources = await client.getSources((DefaultLang || 'zh').trim() || 'zh');

    return NextResponse.json({
      success: true,
      message: `连接成功，当前语言下检测到 ${sources.length} 个源`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : '测试连接失败',
      },
      { status: 400 }
    );
  }
}
