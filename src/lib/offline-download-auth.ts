import * as fs from 'fs';
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { isSessionRevoked } from '@/lib/auth-revocation';
import { db } from '@/lib/db';
import {
  OfflineDownloadPathError,
  resolveOfflineDownloadDirectory,
  resolveOfflineDownloadFile,
} from '@/lib/offline-download-path';

// 检查是否启用离线下载功能
export const OFFLINE_DOWNLOAD_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_OFFLINE_DOWNLOAD === 'true';
export const OFFLINE_DOWNLOAD_DIR = process.env.OFFLINE_DOWNLOAD_DIR || '/data';
export const OFFLINE_DOWNLOAD_PROXY = process.env.OFFLINE_DOWNLOAD_PROXY || '';

/**
 * 检查用户权限（仅管理员和站长）
 */
export async function checkOfflineDownloadPermission(
  request: NextRequest
): Promise<boolean> {
  if (!OFFLINE_DOWNLOAD_ENABLED) {
    return false;
  }

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return false;
  }

  if (await isSessionRevoked(authInfo)) {
    return false;
  }

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return authInfo.role === 'owner' || authInfo.role === 'admin';
  }

  if (authInfo.username === process.env.USERNAME) {
    return true;
  }

  const userInfo = await db.getUserInfoV2(authInfo.username, {
    bypassCache: true,
  });
  return Boolean(userInfo && !userInfo.banned && userInfo.role === 'admin');
}

export interface ServeOfflineDownloadLocalFileParams {
  source: string | null;
  videoId: string | null;
  episodeIndex: string | null;
  fileName: string | null;
  rewriteUrlBuilder: (targetFile: string) => string;
}

/**
 * 代理读取离线下载本地文件（包含安全路径校验、playlist.m3u8 URL 重写及响应构建）
 */
export function serveOfflineDownloadLocalFile({
  source,
  videoId,
  episodeIndex,
  fileName,
  rewriteUrlBuilder,
}: ServeOfflineDownloadLocalFileParams): NextResponse {
  try {
    if (!source || !videoId || episodeIndex === null || !fileName) {
      return NextResponse.json({ error: '参数不完整' }, { status: 400 });
    }

    if (!/^\d+$/.test(episodeIndex)) {
      return NextResponse.json({ error: '集数参数无效' }, { status: 400 });
    }

    const downloadDir = resolveOfflineDownloadDirectory(
      OFFLINE_DOWNLOAD_DIR,
      source,
      videoId,
      Number(episodeIndex)
    );
    const filePath = resolveOfflineDownloadFile(
      OFFLINE_DOWNLOAD_DIR,
      downloadDir,
      fileName
    );

    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: '文件不存在' }, { status: 404 });
    }

    // 读取文件
    const fileBuffer = fs.readFileSync(filePath);

    // 如果是 m3u8 文件，需要修改内容使片段指向代理地址
    if (fileName === 'playlist.m3u8') {
      const lines = fileBuffer.toString('utf-8').split('\n');
      const modifiedLines: string[] = [];

      for (const line of lines) {
        const trimmedLine = line.trim();

        // 处理 Key URI
        if (trimmedLine.startsWith('#EXT-X-KEY:')) {
          const modifiedLine = trimmedLine.replace(
            /URI="([^"]+)"/,
            (_match, uri: string) => `URI="${rewriteUrlBuilder(uri)}"`
          );
          modifiedLines.push(modifiedLine);
        }
        // 处理 ts 片段
        else if (trimmedLine && !trimmedLine.startsWith('#')) {
          modifiedLines.push(rewriteUrlBuilder(trimmedLine));
        } else {
          modifiedLines.push(line);
        }
      }

      return new NextResponse(modifiedLines.join('\n'), {
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-cache',
        },
      });
    }

    // 其他文件（ts、key 等）直接返回
    const contentType = fileName.endsWith('.ts')
      ? 'video/mp2t'
      : fileName.endsWith('.key')
        ? 'application/octet-stream'
        : 'application/octet-stream';

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000',
        'Content-Length': fileBuffer.length.toString(),
      },
    });
  } catch (error) {
    if (error instanceof OfflineDownloadPathError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error('代理本地文件失败:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '代理失败' },
      { status: 500 }
    );
  }
}
