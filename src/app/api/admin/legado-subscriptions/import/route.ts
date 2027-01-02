import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { legadoSubscriptionStore } from '@/lib/legado/subscription-store';
import {
  ProxyResponseSizeLimitError,
  readResponseTextWithLimit,
} from '@/lib/server/ssrf';

import { requireSiteOwner } from '@/app/api/admin/_owner';

export const runtime = 'nodejs';

const MAX_LEGADO_IMPORT_BODY_BYTES = 20 * 1024 * 1024;
const MAX_LEGADO_SUBSCRIPTION_NAME_LENGTH = 200;

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;
  try {
    let body: Record<string, unknown>;
    try {
      const rawBody = await readResponseTextWithLimit(
        request as unknown as Response,
        MAX_LEGADO_IMPORT_BODY_BYTES
      );
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return NextResponse.json(
          { success: false, error: '请求体格式错误' },
          { status: 400 }
        );
      }
      body = parsed as Record<string, unknown>;
    } catch (error) {
      if (error instanceof ProxyResponseSizeLimitError) {
        return NextResponse.json(
          { success: false, error: '请求体过大，最大支持 20MB' },
          { status: 413 }
        );
      }
      return NextResponse.json(
        { success: false, error: '请求体格式错误，请检查 JSON 语法' },
        { status: 400 }
      );
    }

    const url = String(body?.url || '').trim();
    const name = String(body?.name || '').trim() || 'Legado 订阅';
    if (name.length > MAX_LEGADO_SUBSCRIPTION_NAME_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          error: `订阅名称长度不能超过 ${MAX_LEGADO_SUBSCRIPTION_NAME_LENGTH} 个字符`,
        },
        { status: 400 }
      );
    }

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
