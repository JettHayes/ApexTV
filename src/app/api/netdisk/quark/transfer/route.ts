import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { transferQuarkShare } from '@/lib/netdisk/quark.client';
import { requireActiveFeatureUser } from '@/lib/user-api-auth';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireActiveFeatureUser(
      request,
      'netdisk_transfer',
      '无权限使用网盘转存'
    );
    if (authResult instanceof NextResponse) return authResult;

    const { shareUrl, passcode } = await request.json();
    if (!shareUrl) {
      return NextResponse.json({ error: '分享链接不能为空' }, { status: 400 });
    }

    const config = await getConfig();
    const quarkConfig = config.NetDiskConfig?.Quark;

    if (!quarkConfig?.Enabled || !quarkConfig.Cookie) {
      return NextResponse.json({ error: '夸克网盘未配置或未启用' }, { status: 400 });
    }

    const result = await transferQuarkShare(quarkConfig.Cookie, {
      shareUrl,
      passcode,
      savePath: quarkConfig.SavePath,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '转存失败' },
      { status: 500 }
    );
  }
}
