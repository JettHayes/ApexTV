/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { requireFeaturePermission } from '@/lib/permissions';
import {
  finalizeOpenListScan,
  type OpenListScanItem,
  prepareOpenListScan,
  processOpenListScanBatch,
  startOpenListRefresh,
} from '@/lib/openlist-refresh';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * POST /api/openlist/refresh
 * 刷新私人影库元数据：
 * - action = 'prepare'  ：列举根目录清单（分批扫描第 1 步，适配 Vercel Serverless）
 * - action = 'batch'    ：并发解析单批目录并增量落库（分批扫描第 2 步）
 * - action = 'finalize' ：更新统计并按需清理已删除目录（分批扫描第 3 步）
 * - 默认（无 action）   ：兼容原有后台单进程扫描模式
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

    // 检查 TMDB API Key 是否配置
    const config = await getConfig();
    if (!config.SiteConfig.TMDBApiKey || config.SiteConfig.TMDBApiKey.trim() === '') {
      return NextResponse.json(
        { error: '请先在站点配置中配置 TMDB API Key' },
        { status: 400 }
      );
    }

    // 获取请求参数
    const body = await request.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : '';
    const clearMetaInfo = body.clearMetaInfo === true;

    if (action === 'prepare') {
      const prepared = await prepareOpenListScan(clearMetaInfo);
      return NextResponse.json({
        success: true,
        ...prepared,
      });
    }

    if (action === 'batch') {
      const items = Array.isArray(body.items)
        ? (body.items as OpenListScanItem[])
        : [];
      if (items.length === 0) {
        return NextResponse.json(
          { error: '批次目录列表不能为空' },
          { status: 400 }
        );
      }
      const batchResult = await processOpenListScanBatch(items, {
        clearMetaInfo,
      });
      return NextResponse.json({
        success: true,
        ...batchResult,
      });
    }

    if (action === 'finalize') {
      const allFolderPaths = Array.isArray(body.allFolderPaths)
        ? body.allFolderPaths.filter((p: unknown): p is string => typeof p === 'string')
        : undefined;
      const pruneMissing = body.pruneMissing === true;
      const finalized = await finalizeOpenListScan({
        allFolderPaths,
        pruneMissing,
      });
      return NextResponse.json({
        success: true,
        ...finalized,
      });
    }

    // 兼容默认后台扫描任务
    const { taskId } = await startOpenListRefresh(clearMetaInfo);

    return NextResponse.json({
      success: true,
      taskId,
      message: '扫描任务已启动',
    });
  } catch (error) {
    console.error('刷新 OpenList 失败:', error);
    return NextResponse.json(
      { error: (error as Error).message || '刷新失败' },
      { status: 500 }
    );
  }
}
