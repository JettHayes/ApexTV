import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { getConfig } from '@/lib/config';
import { legadoSubscriptionStore } from '@/lib/legado/subscription-store';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;
  try {
    const body = await request.json();
    const url = String(body?.url || '').trim();
    const name = String(body?.name || '').trim() || 'Legado 订阅';
    const config = await getConfig({ bypassCache: true });
    const meta = await legadoSubscriptionStore.sync(config, { name, url });
    return NextResponse.json({ success: true, subscription: meta });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : '导入 Legado 订阅失败',
      },
      { status: 400 }
    );
  }
}
