/**
 * 本地下载视频播放代理 API
 */

import { NextRequest, NextResponse } from 'next/server';

import {
  checkOfflineDownloadPermission,
  serveOfflineDownloadLocalFile,
} from '@/lib/offline-download-auth';

/**
 * GET - 代理本地视频文件
 */
export async function GET(request: NextRequest) {
  if (!(await checkOfflineDownloadPermission(request))) {
    return NextResponse.json({ error: '无权限' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const source = searchParams.get('source');
  const videoId = searchParams.get('videoId');
  const episodeIndex = searchParams.get('episodeIndex');
  const file = searchParams.get('file'); // 'playlist.m3u8', 'segment_00001.ts', 'key.key' 等

  return serveOfflineDownloadLocalFile({
    source,
    videoId,
    episodeIndex,
    fileName: file,
    rewriteUrlBuilder: (targetFile) =>
      `/api/offline-download/local?source=${source}&videoId=${videoId}&episodeIndex=${episodeIndex}&file=${targetFile}`,
  });
}
