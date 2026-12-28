/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { requireFeaturePermission } from '@/lib/permissions';
import { db } from '@/lib/db';
import {
  invalidateMetaInfoCache,
  MetaInfo,
  setCachedMetaInfo,
} from '@/lib/openlist-cache';

export const runtime = 'nodejs';

/**
 * POST /api/openlist/delete
 * 删除私人影库中的视频记录
 */
export async function POST(request: NextRequest) {
  try {
    const authResult = await requireFeaturePermission(request, 'private_library', '无权限访问私人影库');
    if (authResult instanceof NextResponse) return authResult;
    // 权限检查
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    // 获取请求参数（兼容单条 key 与批量 keys）
    const body = await request.json();
    const { key, keys } = body || {};

    const rawKeys: unknown[] = Array.isArray(keys)
      ? keys
      : typeof key === 'string' && key
        ? [key]
        : [];
    const targetKeys = Array.from(
      new Set(
        rawKeys
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );

    if (targetKeys.length === 0) {
      return NextResponse.json({ error: '缺少 key 或 keys 参数' }, { status: 400 });
    }

    // 获取配置
    const config = await getConfig();
    const openListConfig = config.OpenListConfig;

    if (
      !openListConfig ||
      !openListConfig.Enabled ||
      !openListConfig.URL
    ) {
      return NextResponse.json(
        { error: 'OpenList 未配置或未启用' },
        { status: 400 }
      );
    }

    // 从数据库读取 metainfo
    const metainfoContent = await db.getGlobalValue('video.metainfo');
    if (!metainfoContent) {
      return NextResponse.json(
        { error: '未找到视频元数据' },
        { status: 404 }
      );
    }

    const metaInfo: MetaInfo = JSON.parse(metainfoContent);

    // 批量删除匹配的记录（一次读写原子完成，避免并发覆盖与多余写入）
    let deletedCount = 0;
    for (const targetKey of targetKeys) {
      if (metaInfo.folders[targetKey]) {
        delete metaInfo.folders[targetKey];
        deletedCount += 1;
      }
    }

    if (deletedCount === 0) {
      return NextResponse.json(
        { error: '未找到对应的视频记录' },
        { status: 404 }
      );
    }

    const now = Date.now();
    metaInfo.last_refresh = now;

    // 保存到数据库
    const updatedMetainfoContent = JSON.stringify(metaInfo);
    await db.setGlobalValue('video.metainfo', updatedMetainfoContent);

    // 更新缓存
    invalidateMetaInfoCache();
    setCachedMetaInfo(metaInfo);

    // 更新配置中的资源数量与刷新时间（通知跨实例缓存失效）
    const remainingCount = Object.keys(metaInfo.folders).length;
    if (config.OpenListConfig) {
      config.OpenListConfig.ResourceCount = remainingCount;
      config.OpenListConfig.LastRefreshTime = now;
      await db.saveAdminConfig(config);
    }

    return NextResponse.json({
      success: true,
      deletedCount,
      remainingCount,
      message: deletedCount > 1 ? `已删除 ${deletedCount} 条视频记录` : '删除成功',
    });
  } catch (error) {
    console.error('删除视频记录失败:', error);
    return NextResponse.json(
      { error: '删除失败', details: (error as Error).message },
      { status: 500 }
    );
  }
}
