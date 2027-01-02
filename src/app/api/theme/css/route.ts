/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { isCustomCSSEnabled, THEME_STYLESHEET_REVISION } from '@/styles/themes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // 禁用缓存

export async function GET(request: NextRequest) {
  try {
    const adminConfig = await getConfig();
    const themeConfig = adminConfig.ThemeConfig;

    // 如果没有配置主题，返回空CSS
    if (!themeConfig) {
      return new NextResponse('', {
        headers: {
          'Content-Type': 'text/css',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // 基础主题来自 apex-base.css；旧配色不再输出，仅按独立开关叠加 CSS。
    const css = isCustomCSSEnabled(themeConfig) ? themeConfig.customCSS || '' : '';

    // 设置缓存控制
    const cacheMinutes = themeConfig.cacheMinutes || 1440; // 默认1天（1440分钟）
    const maxAge = cacheMinutes * 60; // 转换为秒
    const staleWhileRevalidate = maxAge * 7; // 过期后7倍时间内可使用旧版本
    const cacheControl = themeConfig.enableCache
      ? `public, max-age=${maxAge}, stale-while-revalidate=${staleWhileRevalidate}`
      : 'no-store';

    // 添加版本号到ETag
    const etag = `"${THEME_STYLESHEET_REVISION}-${themeConfig.cacheVersion}"`;

    // 检查客户端缓存
    const ifNoneMatch = request.headers.get('if-none-match');
    if (ifNoneMatch === etag && themeConfig.enableCache) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          'Cache-Control': cacheControl,
          ETag: etag,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return new NextResponse(css, {
      headers: {
        'Content-Type': 'text/css; charset=utf-8',
        'Cache-Control': cacheControl,
        ETag: etag,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('获取主题CSS失败:', error);
    return new NextResponse('', {
      headers: {
        'Content-Type': 'text/css',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
}
