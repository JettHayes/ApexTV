import { reportAppError } from '@/lib/app-error';
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { type CmsVideoResponse, toSourceVideo } from '@/lib/cms-video';
import { API_CONFIG, getAvailableApiSites } from '@/lib/config';
import { parseJsonLosslessIntegers } from '@/lib/json';

export const runtime = 'nodejs';

/**
 * 在指定视频源中搜索视频
 */
export async function GET(request: NextRequest) {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: '请先登录后重试' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const sourceKey = searchParams.get('source');
  const keyword = searchParams.get('keyword');
  const page = searchParams.get('page') || '1';

  if (!sourceKey) {
    return NextResponse.json(
      { error: '缺少参数: source' },
      { status: 400 }
    );
  }

  if (!keyword || keyword.trim() === '') {
    return NextResponse.json(
      { error: '缺少参数: keyword' },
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

    // 请求搜索结果
    const searchUrl = `${targetSite.api}?ac=videolist&wd=${encodeURIComponent(keyword)}&pg=${page}`;
    const searchResponse = await fetch(searchUrl, {
      headers: API_CONFIG.search.headers,
      signal: AbortSignal.timeout(10000),
    });

    if (!searchResponse.ok) {
      throw new Error('搜索失败');
    }

    const searchData = parseJsonLosslessIntegers<CmsVideoResponse>(
      await searchResponse.text()
    );

    if (!Array.isArray(searchData.list)) {
      return NextResponse.json({ error: '视频源返回的数据格式无效，请稍后重试或更换视频源' }, { status: 502 });
    }

    const results = searchData.list.map((item) => toSourceVideo(item, targetSite));

    return NextResponse.json({
      results,
      total: searchData.total || 0,
      page: parseInt(page),
      pageCount: searchData.pagecount || 0,
    });
  } catch (error) {
    reportAppError(error, '搜索视频');
    return NextResponse.json({ error: '搜索失败' }, { status: 500 });
  }
}
