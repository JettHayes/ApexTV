import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { legadoSubscriptionStore } from '@/lib/legado/subscription-store';

export const runtime = 'nodejs';

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;
  const { id } = await context.params;
  try {
    const config = await getConfig({ bypassCache: true });
    const opds = config.OPDSConfig || {
      Enabled: false,
      Sources: [],
      LegadoSubscriptions: [],
      CacheTTL: 10 * 60 * 1000,
    };
    const previous = opds.LegadoSubscriptions?.find((item) => item.id === id);
    if (!previous)
      return NextResponse.json(
        { success: false, error: '订阅不存在' },
        { status: 404 }
      );
    await db.updateAdminConfig((latest) => {
      const list = latest.OPDSConfig?.LegadoSubscriptions;
      const item = list?.find((entry) => entry.id === id);
      if (
        !list ||
        !item ||
        item.storageVersion !== previous.storageVersion ||
        item.lastSuccessAt !== previous.lastSuccessAt
      )
        throw new Error('订阅已变更，请刷新重试');
      list.splice(list.indexOf(item), 1);
    });
    await legadoSubscriptionStore.retire(previous);
    legadoSubscriptionStore.clearCache();
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : '删除 Legado 订阅失败',
      },
      { status: 400 }
    );
  }
}
