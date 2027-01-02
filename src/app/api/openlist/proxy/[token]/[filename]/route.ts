/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import {
  createClientForSource,
  resolveFolderSource,
} from '@/lib/openlist-sources';
import {
  getCachedOpenListProxyUrl,
  setCachedOpenListProxyUrl,
} from '@/lib/openlist-proxy-cache';
import { hasFeaturePermission } from '@/lib/permissions';
import {
  createUpstreamStreamResponse,
  DEFAULT_STREAM_USER_AGENT,
  resolveRedirectFinalUrl,
  selectBestPreviewVideoUrl,
} from '@/lib/stream-proxy';

export const runtime = 'nodejs';

const OPENLIST_PLAY_UA = DEFAULT_STREAM_USER_AGENT;

/**
 * 解析文件的最终播放 URL（优先视频预览流，失败降级到直连），并跟随重定向
 */
async function resolveFinalPlayUrl(
  client: ReturnType<typeof createClientForSource>,
  filePath: string,
  openListConfig: any
): Promise<string> {
  const selected = await selectBestPreviewVideoUrl({
    disableVideoPreview: Boolean(openListConfig.DisableVideoPreview),
    logPrefix: '[openlist/proxy]',
    getPreviewData: () => client.getVideoPreview(filePath),
    getDirectUrl: async () => {
      const fileResponse = await client.getFile(filePath);
      if (fileResponse.code !== 200 || !fileResponse.data.raw_url) {
        throw new Error('获取播放链接失败');
      }
      return fileResponse.data.raw_url;
    },
  });

  return resolveRedirectFinalUrl(selected.url, {
    userAgent: OPENLIST_PLAY_UA,
    logPrefix: '[openlist/proxy]',
  });
}

/**
 * GET /api/openlist/proxy/{token}/{filename}?folder=xxx&fileName=xxx
 * 服务器代理播放 OpenList 视频（支持 Range / 断点续播）
 * 权限验证：TVBox Token（路径参数） 或 用户登录（满足其一即可）
 * 仅允许 PathMeta 中开启了代理播放的路径使用，最终播放链接带重定向缓存（默认 1 小时）
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string; filename: string }> }
) {
  const params = await context.params;
  try {
    const { searchParams } = new URL(request.url);

    // 双重验证：TVBox Token（全局或用户） 或 用户登录
    const requestToken = params.token;
    const globalToken = process.env.TVBOX_SUBSCRIBE_TOKEN;
    const authInfo = getAuthInfoFromCookie(request);

    // 验证 TVBox Token（全局token或用户token）
    let hasValidToken = false;
    if (requestToken === 'proxy') {
      // 使用固定的 'proxy' token，跳过token验证，依赖用户登录验证
      hasValidToken = false;
    } else if (globalToken && requestToken === globalToken) {
      // 全局token
      hasValidToken = true;
    } else {
      // 检查是否是用户token
      const username = await db.getUsernameByTvboxToken(requestToken);
      if (username) {
        // 检查用户是否被封禁
        const userInfo = await db.getUserInfoV2(username);
        const allowed = await hasFeaturePermission(username, 'private_library');
        if (userInfo && !userInfo.banned && allowed) {
          hasValidToken = true;
        }
      }
    }

    // 验证用户登录
    const hasValidAuth = !!(
      authInfo?.username &&
      (await hasFeaturePermission(authInfo.username, 'private_library'))
    );

    // 两者至少满足其一
    if (!hasValidToken && !hasValidAuth) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const folderName = searchParams.get('folder');
    const fileName = searchParams.get('fileName');

    if (!folderName || !fileName) {
      return NextResponse.json({ error: '缺少参数' }, { status: 400 });
    }

    const config = await getConfig();
    const openListConfig = config.OpenListConfig;

    if (
      !openListConfig ||
      !openListConfig.Enabled ||
      !openListConfig.URL ||
      !openListConfig.Username ||
      !openListConfig.Password
    ) {
      return NextResponse.json({ error: 'OpenList 未配置或未启用' }, { status: 400 });
    }

    // folderName 是 metainfo 中的完整路径，可能带「源名@」前缀，解析出源与真实路径
    const resolved = resolveFolderSource(config, folderName);
    if (!resolved) {
      return NextResponse.json({ error: 'OpenList 未配置' }, { status: 400 });
    }
    const { source } = resolved;
    const folderPath = resolved.path;

    // 解析路径元信息：仅允许开启了代理播放的路径走服务器代理
    const { resolvePathMetaForSource } = await import('@/lib/openlist-path-meta');
    const pathMetaResolved = resolvePathMetaForSource(
      source.name,
      folderPath,
      openListConfig.PathMeta
    );
    if (!pathMetaResolved.proxyPlay) {
      return NextResponse.json(
        { error: '该路径未开启代理播放' },
        { status: 403 }
      );
    }

    // 真实路径用于调用 OpenList API，带源前缀的完整路径作为代理缓存键（跨源不串扰）
    const filePath = `${folderPath}/${fileName}`;
    const cacheKey = `${folderName}/${fileName}`;

    const client = createClientForSource(source);

    // 1. 优先使用缓存的最终播放 URL
    let finalUrl = getCachedOpenListProxyUrl(cacheKey);

    // 2. 缓存未命中：解析最终播放 URL 并写入缓存
    if (!finalUrl || !finalUrl.trim()) {
      finalUrl = await resolveFinalPlayUrl(client, filePath, openListConfig);
      if (!finalUrl || !finalUrl.trim()) {
        return NextResponse.json(
          { error: '获取播放链接失败' },
          { status: 500 }
        );
      }
      setCachedOpenListProxyUrl(
        cacheKey,
        finalUrl,
        pathMetaResolved.proxyCacheMinutes
      );
    }

    // 3. 流式代理视频内容，转发 Range 请求，并添加自定义 User-Agent
    const requestHeaders: HeadersInit = {
      'User-Agent': OPENLIST_PLAY_UA,
    };
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      requestHeaders['Range'] = rangeHeader;
    }

    // 创建 AbortController 用于超时控制
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 300000); // 5分钟超时

    try {
      let videoResponse = await fetch(finalUrl, {
        headers: requestHeaders,
        signal: abortController.signal,
      });

      // 缓存链接失效（签名过期等），重新解析并重试一次
      if (videoResponse.status === 401 || videoResponse.status === 403) {
        console.log('[OpenList Proxy] 缓存的播放链接失效，重新解析');
        finalUrl = await resolveFinalPlayUrl(client, filePath, openListConfig);
        if (!finalUrl || !finalUrl.trim()) {
          return NextResponse.json(
            { error: '获取播放链接失败' },
            { status: 500 }
          );
        }
        setCachedOpenListProxyUrl(
          cacheKey,
          finalUrl,
          pathMetaResolved.proxyCacheMinutes
        );

        // 重置超时
        clearTimeout(timeoutId);
        const retryAbortController = new AbortController();
        const retryTimeoutId = setTimeout(
          () => retryAbortController.abort(),
          300000
        );

        try {
          videoResponse = await fetch(finalUrl, {
            headers: requestHeaders,
            signal: retryAbortController.signal,
          });
        } finally {
          clearTimeout(retryTimeoutId);
        }
      }

      // 清除超时定时器
      clearTimeout(timeoutId);

      if (!videoResponse.ok) {
        console.error('[OpenList Proxy] 获取视频流失败:', {
          fileName,
          status: videoResponse.status,
          statusText: videoResponse.statusText,
        });
        return NextResponse.json(
          { error: '获取视频流失败' },
          { status: 500 }
        );
      }

      return createUpstreamStreamResponse(videoResponse, {
        filename: params.filename,
        defaultContentType: 'video/mp4',
        logPrefix: '[OpenList Proxy]',
      });
    } catch (error) {
      // 清除超时定时器
      clearTimeout(timeoutId);

      if (error instanceof Error && error.name === 'AbortError') {
        console.error('[OpenList Proxy] 请求超时');
        return NextResponse.json(
          { error: '请求超时' },
          { status: 504 }
        );
      }
      throw error;
    }
  } catch (error) {
    console.error('[OpenList Proxy] 错误:', error);
    return NextResponse.json(
      { error: '播放失败', details: (error as Error).message },
      { status: 500 }
    );
  }
}
