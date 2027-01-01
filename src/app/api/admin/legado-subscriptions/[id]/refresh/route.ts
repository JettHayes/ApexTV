import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { legadoSubscriptionStore } from '@/lib/legado/subscription-store';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;
  const { id } = await context.params;
  let previous:
    | import('@/lib/legado/subscription-store').LegadoSubscriptionMeta
    | undefined;
  try {
    const config = await getConfig({ bypassCache: true });
    const opds = config.OPDSConfig || {
      Enabled: false,
      Sources: [],
      LegadoSubscriptions: [],
      CacheTTL: 10 * 60 * 1000,
    };
    const current = (opds.LegadoSubscriptions || []).find(
      (item) => item.id === id
    );
    if (!current)
      return NextResponse.json(
        { success: false, error: '订阅不存在' },
        { status: 404 }
      );
    previous = current;
    const meta = await legadoSubscriptionStore.sync(config, current);
    return NextResponse.json({ success: true, subscription: meta });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : '刷新 Legado 订阅失败';
    const failed = previous;
    if (failed) {
      await db
        .updateAdminConfig((latest) => {
          const item = latest.OPDSConfig?.LegadoSubscriptions?.find(
            (entry) => entry.id === id
          );
          if (
            !item ||
            item.storageVersion !== failed.storageVersion ||
            item.lastSuccessAt !== failed.lastSuccessAt
          ) {
            throw new Error('订阅已变更');
          }
          item.lastSyncAt = Date.now();
          item.lastError = message;
        })
        .catch(() => undefined);
    }
    return NextResponse.json(
      { success: false, error: message },
      { status: 400 }
    );
  }
}
