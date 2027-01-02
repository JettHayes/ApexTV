/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { requireFeaturePermission } from '@/lib/permissions';
import {
  resolveRedirectFinalUrl,
  selectBestPreviewVideoUrl,
} from '@/lib/stream-proxy';
import { XiaoyaClient } from '@/lib/xiaoya.client';

export const runtime = 'nodejs';

/**
 * GET /api/xiaoya/play?path=<path>&format=json
 * 获取小雅视频的播放链接（优先使用视频预览流，失败时降级到直连）
 * path参数为base58编码的路径
 * format=json: 返回 JSON 格式（用于 play 页面）
 * 默认: 返回重定向（用于 tvbox 等）
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireFeaturePermission(request, 'xiaoya', '无权限访问小雅');
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const encodedPath = searchParams.get('path');
    const format = searchParams.get('format'); // 新增 format 参数

    if (!encodedPath) {
      return NextResponse.json({ error: '缺少参数' }, { status: 400 });
    }

    // 对path进行base58解码
    const { base58Decode } = await import('@/lib/utils');
    const path = base58Decode(encodedPath);

    const config = await getConfig();
    const xiaoyaConfig = config.XiaoyaConfig;

    if (
      !xiaoyaConfig ||
      !xiaoyaConfig.Enabled ||
      !xiaoyaConfig.ServerURL
    ) {
      return NextResponse.json({ error: '小雅未配置或未启用' }, { status: 400 });
    }

    const client = new XiaoyaClient(
      xiaoyaConfig.ServerURL,
      xiaoyaConfig.Username,
      xiaoyaConfig.Password,
      xiaoyaConfig.Token
    );

    const selected = await selectBestPreviewVideoUrl({
      disableVideoPreview: Boolean(xiaoyaConfig.DisableVideoPreview),
      logPrefix: '[xiaoya/play]',
      getPreviewData: async () => {
        const token = await client.getToken();

        const response = await fetch(`${xiaoyaConfig.ServerURL}/api/fs/other`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': token,
          },
          body: JSON.stringify({
            path: path,
            method: 'video_preview',
            password: '',
          }),
        });

        if (!response.ok) {
          throw new Error(`视频预览请求失败: ${response.status}`);
        }

        const data = await response.json();

        if (data.code !== 200) {
          throw new Error(`视频预览失败: ${data.message}`);
        }

        return data;
      },
      getDirectUrl: () => client.getDownloadUrl(path),
    });

    if (selected.isPreview && selected.qualities) {
      if (format === 'json') {
        return NextResponse.json({
          url: selected.url,
          qualities: selected.qualities,
        });
      }

      // 默认返回重定向（用于 tvbox）
      return NextResponse.redirect(selected.url);
    }

    // 直连或降级到直连方法
    if (format === 'json') {
      const finalUrl = await resolveRedirectFinalUrl(selected.url, {
        logPrefix: '[xiaoya/play]',
      });

      if (!finalUrl || finalUrl.trim() === '') {
        throw new Error('获取到的播放链接为空');
      }

      return NextResponse.json({ url: finalUrl });
    }

    if (!selected.url || selected.url.trim() === '') {
      throw new Error('获取到的播放链接为空');
    }

    // 默认返回重定向（用于 tvbox）
    return NextResponse.redirect(selected.url);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
