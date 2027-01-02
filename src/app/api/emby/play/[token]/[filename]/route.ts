/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getEmbyClient, validateEmbyProxyAccess } from '@/lib/emby-proxy-auth';
import { createUpstreamStreamResponse } from '@/lib/stream-proxy';

export const runtime = 'nodejs';

/**
 * GET /api/emby/play/{token}/{filename}?itemId=xxx
 * 代理 Emby 视频播放链接，URL 中包含文件扩展名（如 video.mp4）
 * 实际返回的内容根据 Emby 服务器的 Content-Type 决定
 *
 * 权限验证：TVBox Token（路径参数） 或 用户登录（满足其一即可）
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string; filename: string }> }
) {
  const params = await context.params;
  try {
    const { searchParams } = new URL(request.url);

    // 双重验证：TVBox Token（全局或用户） 或 用户登录
    const allowed = await validateEmbyProxyAccess(request, params.token);
    if (!allowed) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const itemId = searchParams.get('itemId');
    const embyKey = searchParams.get('embyKey') || undefined;

    if (!itemId) {
      return NextResponse.json({ error: '缺少 itemId 参数' }, { status: 400 });
    }

    // 获取 Emby 客户端
    let client = await getEmbyClient(embyKey);

    // 构建 Emby 原始播放链接（强制获取直接URL，避免代理循环）
    let embyStreamUrl = await client.getStreamUrl(itemId, true, true);

    // 构建请求头，转发 Range 请求，并添加自定义 User-Agent
    const requestHeaders: HeadersInit = {
      'User-Agent': client.getUserAgent(),
    };
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      requestHeaders['Range'] = rangeHeader;
    }

    // 创建 AbortController 用于超时控制
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 300000); // 5分钟超时

    try {
      // 流式代理视频内容
      let videoResponse = await fetch(embyStreamUrl, {
        headers: requestHeaders,
        signal: abortController.signal,
      });

      // 如果返回 401，尝试重新认证并重试
      if (videoResponse.status === 401) {
        console.log('[Emby Play] 收到 401 错误，尝试重新认证');
        const { embyManager } = await import('@/lib/emby-manager');
        embyManager.clearCache();
        client = await getEmbyClient(embyKey);
        embyStreamUrl = await client.getStreamUrl(itemId, true, true);

        // 重置超时
        clearTimeout(timeoutId);
        const retryAbortController = new AbortController();
        const retryTimeoutId = setTimeout(() => retryAbortController.abort(), 300000);

        try {
          videoResponse = await fetch(embyStreamUrl, {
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
      console.error('[Emby Play] 获取视频流失败:', {
        itemId,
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
      logPrefix: '[Emby Play]',
      logInterrupt: true,
    });
    } catch (error) {
      // 清除超时定时器
      clearTimeout(timeoutId);

      if (error instanceof Error && error.name === 'AbortError') {
        console.error('[Emby Play] 请求超时');
        return NextResponse.json(
          { error: '请求超时' },
          { status: 504 }
        );
      }
      throw error;
    }
  } catch (error) {
    console.error('[Emby Play] 错误:', error);
    return NextResponse.json(
      { error: '播放失败', details: (error as Error).message },
      { status: 500 }
    );
  }
}
