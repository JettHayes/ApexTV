/**
 * 本地下载视频播放代理 API - 动态路由版本
 * 路径格式: /api/offline-download/local/[source]/[videoId]/[episodeIndex]/[file]
 */

import { NextRequest, NextResponse } from 'next/server';

import {
  checkOfflineDownloadPermission,
  serveOfflineDownloadLocalFile,
} from '@/lib/offline-download-auth';

/**
 * GET - 代理本地视频文件（动态路由）
 */
export async function GET(
  request: NextRequest,
  context: {
    params: Promise<{
      source: string;
      videoId: string;
      episodeIndex: string;
      file: string[];
    }>;
  }
) {
  const params = await context.params;
  if (!(await checkOfflineDownloadPermission(request))) {
    return NextResponse.json({ error: '无权限' }, { status: 403 });
  }

  const { source, videoId, episodeIndex, file } = params;
  const fileName = file.join('/'); // 支持嵌套路径

  return serveOfflineDownloadLocalFile({
    source,
    videoId,
    episodeIndex: episodeIndex || null,
    fileName,
    rewriteUrlBuilder: (targetFile) =>
      `/api/offline-download/local/${source}/${videoId}/${episodeIndex}/${targetFile}`,
  });
}
