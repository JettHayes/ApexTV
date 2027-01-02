/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import {
  buildOpenListDownloadUrl,
  is115OpenListProvider,
  resolveOpenListDirectPlayUrl,
} from '@/lib/openlist-play-url';
import {
  createClientForSource,
  resolveFolderSource,
} from '@/lib/openlist-sources';
import { requireFeaturePermission } from '@/lib/permissions';
import {
  resolveRedirectFinalUrl,
  selectBestPreviewVideoUrl,
} from '@/lib/stream-proxy';

export const runtime = 'nodejs';

/**
 * 判断 OpenList 地址是否可能由用户本机外部播放器直接访问：
 * 若为 Docker Compose 内部服务名（如 http://openlist:5244，无点号且非 IPv6）或容器回环地址，
 * 外部客户端设备无法解析该主机名，此时应回退到网盘直链 raw_url。
 */
function isReachableExternalOpenListUrl(rawBaseUrl?: string): boolean {
  const trimmed = (rawBaseUrl || '').trim();
  if (!trimmed) return false;
  try {
    const { hostname } = new URL(trimmed);
    const lower = hostname.toLowerCase();
    if (
      lower === 'localhost' ||
      lower === '127.0.0.1' ||
      lower === '0.0.0.0' ||
      lower === '::1' ||
      lower === 'host.docker.internal'
    ) {
      return false;
    }
    // 纯容器名（如 openlist / alist）不含点号且非 IPv6，外部设备无法解析
    if (!lower.includes('.') && !lower.includes(':')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveDirectFilePlayUrl(
  openListBaseUrl: string,
  filePath: string,
  file: { raw_url?: string; sign?: string; provider?: string },
  unwrapRedirects: boolean
): Promise<string> {
  const playUrl = resolveOpenListDirectPlayUrl({
    openListBaseUrl,
    filePath,
    rawUrl: file.raw_url,
    sign: file.sign,
    provider: file.provider,
  });
  if (!playUrl) {
    throw new Error('获取到的播放链接为空');
  }
  if (
    !unwrapRedirects ||
    is115OpenListProvider(file.provider) ||
    playUrl !== (file.raw_url || '').trim()
  ) {
    return playUrl;
  }
  return resolveRedirectFinalUrl(playUrl, { logPrefix: '[openlist/play]' });
}

/**
 * 探测播放 URL 的媒体类型，供前端分流（mkv/mp4 等单文件直链由浏览器原生播放，
 * 避免无扩展名直链被误判为 m3u8 走 HLS 解析导致播放失败）：
 * - hls：m3u8/fmp4 流
 * - file：单文件视频容器（浏览器 <video> no-cors 可直接播放）
 * - unknown：无法判断（前端回退到 URL 扩展名逻辑）
 */
async function detectOpenListMediaType(
  playUrl: string
): Promise<'hls' | 'file' | 'unknown'> {
  try {
    const path = playUrl.split('?')[0].toLowerCase();
    if (/\.m3u8?$/i.test(path) || path.includes('m3u8')) return 'hls';
    if (/\.(mp4|mkv|webm|mov|avi|m4v|flv|ts|mpeg|mpg|3gp|rmvb|rm|wmv|vob)$/i.test(path)) {
      return 'file';
    }
  } catch {
    return 'unknown';
  }

  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), 6000);
  let response: Response | undefined;
  try {
    response = await fetch(playUrl, {
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        accept: '*/*',
        range: 'bytes=0-0',
      },
      redirect: 'follow',
      signal: abortController.signal,
    });
    if (response.status !== 200 && response.status !== 206) {
      return 'unknown';
    }
    const contentType = (response.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (
      contentType.includes('mpegurl') ||
      contentType === 'application/x-mpegurl' ||
      contentType.includes('x-mpegurl')
    ) {
      return 'hls';
    }
    if (contentType.startsWith('video/') || contentType === 'application/octet-stream') {
      return 'file';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
    response?.body?.cancel().catch(() => {});
  }
}

/**
 * GET /api/openlist/play?folder=xxx&fileName=xxx&format=json
 * 获取单个视频文件的播放链接（优先使用视频预览流，失败时降级到直连）
 * format=json: 返回 JSON 格式（用于 play 页面）
 * 默认: 返回重定向（用于 tvbox 等）
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireFeaturePermission(request, 'private_library', '无权限访问私人影库');
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const folderName = searchParams.get('folder');
    const fileName = searchParams.get('fileName');
    const format = searchParams.get('format'); // 新增 format 参数
    const forceDirect = searchParams.get('direct') === 'true'; // 外部播放器直连原画，跳过转码预览流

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

    // folderName 是完整路径，可能带「源名@」前缀，解析出源与真实路径
    const resolved = resolveFolderSource(config, folderName);
    if (!resolved) {
      return NextResponse.json({ error: 'OpenList 未配置' }, { status: 400 });
    }
    const { source } = resolved;
    const folderPath = resolved.path;
    const filePath = `${folderPath}/${fileName}`;

    const { resolvePathMetaForSource } = await import('@/lib/openlist-path-meta');
    const pathMetaResolved = resolvePathMetaForSource(
      source.name,
      folderPath,
      openListConfig.PathMeta
    );

    // 路径开启了代理播放：直接返回服务器代理地址（代理端负责解析链接与缓存）
    const { buildOpenListProxyUrl } = await import('@/lib/openlist-play-url');
    const proxyUrl = pathMetaResolved.proxyPlay
      ? buildOpenListProxyUrl({
          token: 'proxy', // 固定 token，由登录 cookie 校验
          folder: folderName,
          fileName,
        })
      : '';

    if (proxyUrl) {
      if (format === 'json') {
        return NextResponse.json({
          url: proxyUrl,
          refresh14m: false, // 代理链接稳定，无需 14 分钟续期
          category: pathMetaResolved.category,
          proxied: true,
        });
      }

      // 默认返回重定向到代理地址（用于外部播放器）
      const host =
        request.headers.get('host') || request.headers.get('x-forwarded-host');
      const proto =
        request.headers.get('x-forwarded-proto') ||
        (host?.includes('localhost') || host?.includes('127.0.0.1')
          ? 'http'
          : 'https');
      const baseUrl = process.env.SITE_BASE || `${proto}://${host}`;
      return NextResponse.redirect(`${baseUrl}${proxyUrl}`);
    }

    const client = createClientForSource(source);

    const isDirectMode = Boolean(
      openListConfig.DisableVideoPreview || forceDirect
    );

    const selected = await selectBestPreviewVideoUrl({
      disableVideoPreview: isDirectMode,
      logPrefix: '[openlist/play]',
      getPreviewData: () => client.getVideoPreview(filePath),
      getDirectUrl: async () => {
        const fileResponse = await client.getFile(filePath);

        if (
          fileResponse.code !== 200 ||
          !fileResponse.data ||
          (!isDirectMode && !fileResponse.data.raw_url)
        ) {
          console.error('[OpenList Play] 获取播放URL失败:', {
            fileName,
            code: fileResponse.code,
            message: fileResponse.message,
          });
          return '';
        }

        // 外部播放器（direct=true）优先返回 OpenList 官方标准 /d/<path>?sign= 下载地址：
        // 1) 保留真实文件名与扩展名，避免长链 & 参数被 Windows potplayer:// 截断；
        // 2) 自动遵循 OpenList 后台存储的「Web 代理 / 302」策略，解决阿里云盘直链缺 Referer 转圈。
        if (forceDirect && isReachableExternalOpenListUrl(source.url)) {
          return buildOpenListDownloadUrl(
            source.url,
            filePath,
            fileResponse.data.sign
          );
        }

        return resolveDirectFilePlayUrl(
          source.url,
          filePath,
          fileResponse.data,
          format === 'json'
        );
      },
    });

    if (selected.isPreview && selected.qualities) {
      // 如果指定了 format=json，尝试解析到最终直链后再返回 JSON
      if (format === 'json') {
        const resolvedQualities = await Promise.all(
          selected.qualities.map(async (quality) => ({
            ...quality,
            url: await resolveRedirectFinalUrl(quality.url, {
              logPrefix: '[openlist/play]',
            }),
          }))
        );

        return NextResponse.json({
          url: resolvedQualities[0].url,
          mediaType: await detectOpenListMediaType(resolvedQualities[0].url),
          qualities: resolvedQualities,
          refresh14m: pathMetaResolved.refresh14m,
          category: pathMetaResolved.category,
        });
      }

      // 默认返回重定向（用于 tvbox）
      return NextResponse.redirect(selected.url);
    }

    if (!selected.url) {
      return NextResponse.json(
        { error: '获取播放链接失败' },
        { status: 500 }
      );
    }

    if (format === 'json') {
      return NextResponse.json({
        url: selected.url,
        mediaType: forceDirect
          ? 'file'
          : await detectOpenListMediaType(selected.url),
        refresh14m: pathMetaResolved.refresh14m,
        category: pathMetaResolved.category,
      });
    }

    return NextResponse.redirect(selected.url);
  } catch (error) {
    console.error('获取播放链接失败:', error);
    return NextResponse.json(
      { error: '获取失败', details: (error as Error).message },
      { status: 500 }
    );
  }
}