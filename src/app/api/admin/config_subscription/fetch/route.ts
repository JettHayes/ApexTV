/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { appErrorPayload, reportAppError } from '@/lib/app-error';
import { getConfig } from '@/lib/config';
import { fetchConfigSubscription } from '@/lib/config-subscription';
import {
  ProxyResponseSizeLimitError,
  readResponseTextWithLimit,
} from '@/lib/server/ssrf';

import { requireSiteOwner } from '@/app/api/admin/_owner';

export const runtime = 'nodejs';

const MAX_CONFIG_SUBSCRIPTION_BYTES = 8 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    // 权限检查：仅站长可以拉取配置订阅
    const owner = requireSiteOwner(request, {
      allowLocalStorage: true,
      unauthorizedError: 'Unauthorized',
      forbiddenError: '权限不足，只有站长可以拉取配置订阅',
      forbiddenStatus: 401,
    });
    if (typeof owner !== 'string') return owner;

    const { url, proxy } = await request.json();

    if (!url) {
      return NextResponse.json({ error: '缺少URL参数' }, { status: 400 });
    }

    // 直接 fetch URL 获取配置内容：优先用面板当前填写的代理，其次用已保存的
    // 配置订阅代理，最后回退到环境变量 CONFIG_SUBSCRIPTION_PROXY
    const config = await getConfig();
    const response = await fetchConfigSubscription(
      url,
      proxy || config?.ConfigSubscribtion?.Proxy
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: `请求失败: ${response.status} ${response.statusText}` },
        { status: response.status }
      );
    }

    const configContent = await readResponseTextWithLimit(
      response,
      MAX_CONFIG_SUBSCRIPTION_BYTES
    );

    // 对 configContent 进行 base58 解码
    let decodedContent;
    try {
      const bs58 = (await import('bs58')).default;
      const decodedBytes = bs58.decode(configContent);
      decodedContent = new TextDecoder().decode(decodedBytes);
    } catch (decodeError) {
      console.warn('Base58 解码失败', decodeError);
      throw decodeError;
    }

    return NextResponse.json({
      success: true,
      configContent: decodedContent,
      message: '配置拉取成功'
    });

  } catch (error) {
    if (error instanceof ProxyResponseSizeLimitError) {
      return NextResponse.json(
        { error: '配置订阅内容过大，最大支持 8MB' },
        { status: 413 }
      );
    }
    reportAppError(error, "拉取配置失败");
    return NextResponse.json(
      {...{ error: '拉取配置失败' }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
