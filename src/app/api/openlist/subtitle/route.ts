/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import {
  buildOpenListDownloadUrl,
  is115OpenListProvider,
} from '@/lib/openlist-play-url';
import {
  createClientForSource,
  resolveFolderSource,
} from '@/lib/openlist-sources';
import {
  decodeSubtitleBytes,
  getOpenListSubtitleExtension,
  normalizeOpenListHeaders,
  sanitizeOpenListSubtitleRelativePath,
} from '@/lib/openlist-subtitles';
import { requireFeaturePermission } from '@/lib/permissions';
import { convertSubtitleTextToVtt } from '@/lib/subtitle-converter';

export const runtime = 'nodejs';

const MAX_TEXT_SUBTITLE_BYTES = 15 * 1024 * 1024; // 15MB
const MAX_BITMAP_SUBTITLE_BYTES = 80 * 1024 * 1024; // 80MB（蓝光 PGS/SUP 位图字幕）
const UPSTREAM_TIMEOUT_MS = 25000;

interface FetchCandidate {
  label: string;
  url: string;
  headers: Record<string, string>;
}

async function fetchSubtitleBuffer(
  candidate: FetchCandidate,
  maxBytes: number
): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetch(candidate.url, {
      method: 'GET',
      redirect: 'follow',
      headers: candidate.headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        throw new Error('字幕文件体积超出限制');
      }
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new Error('字幕文件体积超出限制');
    }
    return buffer;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * GET /api/openlist/subtitle?folder=xxx&fileName=xxx&convert=vtt
 * 代理拉取 OpenList 同目录/子目录的外挂字幕文件，统一处理鉴权、防盗链请求头、字符编码与 WebVTT 转换。
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireFeaturePermission(
      request,
      'private_library',
      '无权限访问私人影库'
    );
    if (authResult instanceof NextResponse) return authResult;

    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const folderName = (searchParams.get('folder') || '').trim();
    const rawFileName = searchParams.get('fileName') || '';
    const convertMode = (searchParams.get('convert') || '').trim().toLowerCase();

    if (!folderName || !rawFileName) {
      return NextResponse.json(
        { error: '缺少 folder 或 fileName 参数' },
        { status: 400 }
      );
    }

    const safeRelativePath = sanitizeOpenListSubtitleRelativePath(rawFileName);
    if (!safeRelativePath) {
      return NextResponse.json(
        { error: '字幕文件路径非法或格式不受支持' },
        { status: 400 }
      );
    }

    const ext = getOpenListSubtitleExtension(safeRelativePath);
    if (!ext) {
      return NextResponse.json({ error: '不支持的字幕格式' }, { status: 400 });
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
      return NextResponse.json(
        { error: 'OpenList 未配置或未启用' },
        { status: 400 }
      );
    }

    const resolved = resolveFolderSource(config, folderName);
    if (!resolved) {
      return NextResponse.json({ error: 'OpenList 未配置' }, { status: 400 });
    }

    const { source } = resolved;
    const baseFolderPath = resolved.path.endsWith('/')
      ? resolved.path.slice(0, -1)
      : resolved.path;
    const fullSubtitlePath = `${baseFolderPath}/${safeRelativePath}`;

    const client = createClientForSource(source);
    const fileResponse = await client.getFile(fullSubtitlePath);

    if (fileResponse.code !== 200 || !fileResponse.data) {
      return NextResponse.json(
        { error: fileResponse.message || '未找到字幕文件' },
        { status: 404 }
      );
    }

    const fileData = fileResponse.data;
    const isBitmap = ext === 'sup' || ext === 'pgs';
    const maxBytes = isBitmap
      ? MAX_BITMAP_SUBTITLE_BYTES
      : MAX_TEXT_SUBTITLE_BYTES;

    if (typeof fileData.size === 'number' && fileData.size > maxBytes) {
      return NextResponse.json(
        { error: '字幕文件体积超出限制' },
        { status: 413 }
      );
    }

    const directUrl = (fileData.raw_url || '').trim();
    const signedProxyUrl = fileData.sign
      ? buildOpenListDownloadUrl(source.url, fullSubtitlePath, fileData.sign)
      : '';
    const defaultHeaders = normalizeOpenListHeaders();
    const upstreamHeaders = normalizeOpenListHeaders(fileData.header);

    const candidates: FetchCandidate[] = [];
    const preferSignedProxy =
      is115OpenListProvider(fileData.provider) && Boolean(signedProxyUrl);

    if (preferSignedProxy) {
      candidates.push({
        label: 'openlist-signed-download',
        url: signedProxyUrl,
        headers: defaultHeaders,
      });
      if (directUrl) {
        candidates.push({
          label: 'openlist-raw-url',
          url: directUrl,
          headers: upstreamHeaders,
        });
      }
    } else {
      if (directUrl) {
        candidates.push({
          label: 'openlist-raw-url',
          url: directUrl,
          headers: upstreamHeaders,
        });
      }
      if (signedProxyUrl && signedProxyUrl !== directUrl) {
        candidates.push({
          label: 'openlist-signed-download',
          url: signedProxyUrl,
          headers: defaultHeaders,
        });
      }
    }

    if (candidates.length === 0) {
      return NextResponse.json(
        { error: 'OpenList 未返回可用的字幕下载地址' },
        { status: 502 }
      );
    }

    let buffer: ArrayBuffer | null = null;
    let lastError: unknown = null;
    for (const candidate of candidates) {
      try {
        buffer = await fetchSubtitleBuffer(candidate, maxBytes);
        break;
      } catch (err) {
        lastError = err;
        console.warn('[OpenList Subtitle] 拉取字幕渠道失败，尝试降级:', {
          channel: candidate.label,
          path: fullSubtitlePath,
          error: (err as Error).message,
        });
      }
    }

    if (!buffer) {
      return NextResponse.json(
        {
          error: '拉取字幕文件失败',
          details: lastError instanceof Error ? lastError.message : '未知错误',
        },
        { status: 502 }
      );
    }

    const commonHeaders = {
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    };

    // 原盘位图字幕（PGS/SUP）：原样透传二进制流给 libbitsub
    if (isBitmap) {
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          ...commonHeaders,
          'Content-Type': 'application/octet-stream',
        },
      });
    }

    // 文本字幕：统一智能解码为 UTF-8（兼容 UTF-8 / UTF-16 / GB18030 / GBK）
    const decodedText = decodeSubtitleBytes(buffer);

    // ASS / SSA 默认原样返回 UTF-8 文本供 jassub 特效渲染；显式传 convert=vtt 时降级为 VTT
    if ((ext === 'ass' || ext === 'ssa') && convertMode !== 'vtt') {
      return new NextResponse(decodedText, {
        status: 200,
        headers: {
          ...commonHeaders,
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    // 其余文本字幕（SRT / VTT / SUB / SBV / TTML / LRC 等）或显式降级请求统一转为 WebVTT
    const vttText = convertSubtitleTextToVtt(decodedText, ext);
    return new NextResponse(vttText, {
      status: 200,
      headers: {
        ...commonHeaders,
        'Content-Type': 'text/vtt; charset=utf-8',
      },
    });
  } catch (error) {
    console.error('[OpenList Subtitle] 代理异常:', error);
    return NextResponse.json(
      { error: '获取字幕失败', details: (error as Error).message },
      { status: 500 }
    );
  }
}
