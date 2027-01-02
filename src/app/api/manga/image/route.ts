import { NextRequest, NextResponse } from 'next/server';

import { reportAppError } from '@/lib/app-error';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';
import { getSuwayomiConfig, loginWithSimpleAuth } from '@/lib/suwayomi.client';

import { getAuthorizedUsername } from '../_utils';

export const runtime = 'nodejs';

function resolveUpstreamUrl(serverBaseUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    const target = new URL(pathOrUrl);
    const base = new URL(serverBaseUrl);
    if (target.origin !== base.origin) {
      throw new Error('不允许代理非当前 Suwayomi 服务的地址');
    }
    return target.toString();
  }

  if (!pathOrUrl.startsWith('/')) {
    pathOrUrl = `/${pathOrUrl}`;
  }

  return `${serverBaseUrl}${pathOrUrl}`;
}

export async function GET(request: NextRequest) {
  const username = await getAuthorizedUsername(request);
  if (username instanceof NextResponse) return username;

  try {
    const pathOrUrl = new URL(request.url).searchParams.get('path')?.trim();
    if (!pathOrUrl) {
      return NextResponse.json({ error: '缺少 path 参数' }, { status: 400 });
    }

    const config = await getSuwayomiConfig();
    const upstreamUrl = resolveUpstreamUrl(config.serverBaseUrl, pathOrUrl);
    const buildHeaders = async (
      forceRelogin: boolean
    ): Promise<HeadersInit | undefined> => {
      if (config.authMode === 'basic_auth') {
        if (!config.username || !config.password) {
          throw new Error('Suwayomi basic_auth 缺少用户名或密码');
        }

        return new Headers({
          Authorization: `Basic ${Buffer.from(`${config.username}:${config.password}`).toString('base64')}`,
        });
      }

      if (config.authMode === 'simple_login') {
        return new Headers({
          Cookie: await loginWithSimpleAuth(config, forceRelogin),
        });
      }

      return undefined;
    };

    const proxyPolicy = resolveDefaultProxyPolicy('configured-source');

    let response = await safeProxyFetch(upstreamUrl, {
      headers: await buildHeaders(false),
      cache: 'no-store',
      policy: proxyPolicy,
      timeoutMs: 15000,
      stripSensitiveHeadersOnCrossOrigin: true,
      signal: request.signal,
    });

    if (response.status === 401 && config.authMode === 'simple_login') {
      cancelResponseBody(response);
      response = await safeProxyFetch(upstreamUrl, {
        headers: await buildHeaders(true),
        cache: 'no-store',
        policy: proxyPolicy,
        timeoutMs: 15000,
        stripSensitiveHeadersOnCrossOrigin: true,
        signal: request.signal,
      });
    }

    if (!response.ok) {
      cancelResponseBody(response);
      return NextResponse.json(
        { error: `Suwayomi 图片请求失败: ${response.status}` },
        { status: response.status }
      );
    }

    const headers = new Headers();
    const contentType = response.headers.get('content-type');
    if (contentType) headers.set('content-type', contentType);
    headers.set('cache-control', 'private, max-age=300');
    headers.set('x-content-type-options', 'nosniff');

    return new NextResponse(response.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    if (error instanceof SsrfBlockedError) {
      return NextResponse.json(
        { error: '漫画图片地址未通过网络安全校验' },
        { status: 403 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json(
        { error: '加载漫画图片超时' },
        { status: 504 }
      );
    }
    return NextResponse.json(
      (({ code, message, status, upstreamStatus }) => ({ error: message, code, status, upstreamStatus }))(reportAppError(error, '加载漫画图片')),
      { status: 500 }
    );
  }
}
