import { reportAppError } from '@/lib/app-error';
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { type CmsVideoResponse, toSourceVideo } from '@/lib/cms-video';
import { API_CONFIG, getAvailableApiSites } from '@/lib/config';
import { parseJsonLosslessIntegers } from '@/lib/json';

export const runtime = 'nodejs';

/**
 * 获取指定视频源的分类视频列表
 */
export async function GET(request: NextRequest) {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: '请先登录后重试' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const sourceKey = searchParams.get('source');
  const categoryId = searchParams.get('categoryId');
  const page = searchParams.get('page') || '1';

  if (!sourceKey) {
    return NextResponse.json(
      { error: '缺少参数: source' },
      { status: 400 }
    );
  }

  if (!categoryId) {
    return NextResponse.json(
      { error: '缺少参数: categoryId' },
      { status: 400 }
    );
  }

  try {
    const specialOnly = request.nextUrl.searchParams.get('special') === '1';
    const apiSites = await getAvailableApiSites(authInfo.username, specialOnly);
    const targetSite = apiSites.find((site) => site.key === sourceKey);

    if (!targetSite) {
      return NextResponse.json(
        { error: `未找到指定的视频源: ${sourceKey}` },
        { status: 404 }
      );
    }

    // 请求分类视频列表
    const videoUrl = `${targetSite.api}?ac=videolist&t=${categoryId}&pg=${page}`;
    const videoResponse = await fetch(videoUrl, {
      headers: API_CONFIG.search.headers,
      signal: AbortSignal.timeout(10000),
    });

    if (!videoResponse.ok) {
      throw new Error('获取视频列表失败');
    }

    const videoData = parseJsonLosslessIntegers<CmsVideoResponse>(
      await videoResponse.text()
    );

    if (!Array.isArray(videoData.list)) {
      return NextResponse.json({ error: '视频源返回的数据格式无效，请稍后重试或更换视频源' }, { status: 502 });
    }

    const results = videoData.list.map((item) => toSourceVideo(item, targetSite));

    return NextResponse.json({
      results,
      total: videoData.total || 0,
      page: parseInt(page),
      pageCount: videoData.pagecount || 0,
    });
  } catch (error) {
    reportAppError(error, '获取视频列表');
    return NextResponse.json(
      { error: '获取视频列表失败' },
      { status: 500 }
    );
  }
}
