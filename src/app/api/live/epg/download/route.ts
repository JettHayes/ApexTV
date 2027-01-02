import { NextRequest, NextResponse } from 'next/server';

import { redactUrl } from '@/lib/app-error';
import {
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseBufferWithLimit,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';
import { requireActiveApiUser } from '@/lib/user-api-auth';

export const runtime = 'nodejs';

const MAX_EPG_DOWNLOAD_BYTES = 20 * 1024 * 1024;
const MAX_EPG_DECOMPRESSED_BYTES = 64 * 1024 * 1024;

export async function GET(request: NextRequest) {
  try {
    const activeUser = await requireActiveApiUser(request);
    if (activeUser instanceof NextResponse) return activeUser;

    const { searchParams } = new URL(request.url);
    const epgUrl = searchParams.get('url');

    if (!epgUrl) {
      return NextResponse.json({ error: '缺少EPG URL参数' }, { status: 400 });
    }

    console.log('[EPG Download] Fetching:', redactUrl(epgUrl));

    // 获取EPG文件
    const response = await safeProxyFetch(epgUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
      policy: resolveDefaultProxyPolicy('configured-source'),
      timeoutMs: 20000,
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'EPG文件下载失败' }, { status: 500 });
    }

    // 检查是否是gzip压缩
    const isGzip =
      epgUrl.endsWith('.gz') ||
      response.headers.get('content-encoding') === 'gzip';

    const rawBytes = await readResponseBufferWithLimit(
      response,
      MAX_EPG_DOWNLOAD_BYTES
    );

    if (isGzip) {
      console.log('[EPG Download] Decompressing gzip...');
      console.log('[EPG Download] Compressed size:', rawBytes.byteLength, 'bytes');

      // 解压（限制最大解压体积防止 Zip Bomb）
      const zlib = await import('zlib');
      const decompressed = zlib.gunzipSync(Buffer.from(rawBytes), {
        maxOutputLength: MAX_EPG_DECOMPRESSED_BYTES,
      });
      const decompressedText = decompressed.toString('utf-8');

      console.log('[EPG Download] Decompressed size:', decompressedText.length, 'bytes');

      // 返回解压后的XML
      return new NextResponse(decompressedText, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': 'attachment; filename="epg.xml"',
        },
      });
    } else {
      // 非压缩文件，直接返回
      const text = new TextDecoder('utf-8').decode(rawBytes);
      return new NextResponse(text, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': 'attachment; filename="epg.xml"',
        },
      });
    }
  } catch (error) {
    if (error instanceof SsrfBlockedError) {
      return NextResponse.json(
        { error: 'EPG地址未通过安全校验' },
        { status: 403 }
      );
    }
    if (
      error instanceof ProxyResponseSizeLimitError ||
      (error as { code?: string })?.code === 'ERR_BUFFER_TOO_LARGE'
    ) {
      return NextResponse.json(
        { error: 'EPG文件体积超出安全限制' },
        { status: 413 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json({ error: 'EPG文件下载超时' }, { status: 504 });
    }
    console.error('[EPG Download] Error:', error);
    return NextResponse.json(
      { error: '下载EPG文件失败' },
      { status: 500 }
    );
  }
}
