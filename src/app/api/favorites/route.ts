/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { db } from '@/lib/db';
import { Favorite } from '@/lib/types';
import {
  parseBatchDeleteRequest,
  requireActiveApiUser,
} from '@/lib/user-api-auth';

export const runtime = 'nodejs';

/**
 * GET /api/favorites
 *
 * 支持两种调用方式：
 * 1. 不带 query，返回全部收藏列表（Record<string, Favorite>）。
 * 2. 带 key=source+id，返回单条收藏（Favorite | null）。
 */
export async function GET(request: NextRequest) {
  try {
    const activeUser = await requireActiveApiUser(request);
    if (activeUser instanceof NextResponse) return activeUser;
    const { username, isOwner } = activeUser;

    // 检查收藏迁移标识，没有迁移标识时执行迁移
    if (!isOwner) {
      if (!activeUser.userInfo?.favorite_migrated) {
        console.log(`用户 ${username} 收藏未迁移，开始执行迁移...`);
        await db.migrateFavorites(username);
      }
    } else {
      // 站长也需要执行迁移（站长可能不在数据库中，直接尝试迁移）
      const userInfoV2 = await db.getUserInfoV2(username);
      if (!userInfoV2 || !userInfoV2.favorite_migrated) {
        console.log(`站长 ${username} 收藏未迁移，开始执行迁移...`);
        await db.migrateFavorites(username);
      }
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');

    // 查询单条收藏
    if (key) {
      const [source, id] = key.split('+');
      if (!source || !id) {
        return NextResponse.json(
          { error: 'Invalid key format' },
          { status: 400 }
        );
      }
      const fav = await db.getFavorite(username, source, id);
      return NextResponse.json(fav, { status: 200 });
    }

    // 查询全部收藏
    const favorites = await db.getAllFavorites(username);
    return NextResponse.json(favorites, { status: 200 });
  } catch (err) {
    console.error('获取收藏失败', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/favorites
 * body: { key: string; favorite: Favorite }
 */
export async function POST(request: NextRequest) {
  try {
    const activeUser = await requireActiveApiUser(request);
    if (activeUser instanceof NextResponse) return activeUser;

    const body = await request.json();
    const { key, favorite }: { key: string; favorite: Favorite } = body;

    if (!key || !favorite) {
      return NextResponse.json(
        { error: 'Missing key or favorite' },
        { status: 400 }
      );
    }

    // 验证必要字段
    if (!favorite.title || !favorite.source_name) {
      return NextResponse.json(
        { error: 'Invalid favorite data' },
        { status: 400 }
      );
    }

    const [source, id] = key.split('+');
    if (!source || !id) {
      return NextResponse.json(
        { error: 'Invalid key format' },
        { status: 400 }
      );
    }

    const finalFavorite = {
      ...favorite,
      is_invalid: favorite.is_invalid === true,
      save_time: favorite.save_time ?? Date.now(),
    } as Favorite;

    await db.saveFavorite(activeUser.username, source, id, finalFavorite);

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error('保存收藏失败', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/favorites
 *
 * 1. 不带 query -> 清空全部收藏
 * 2. 带 key=source+id -> 删除单条收藏
 */
export async function DELETE(request: NextRequest) {
  try {
    const activeUser = await requireActiveApiUser(request);
    if (activeUser instanceof NextResponse) return activeUser;

    const username = activeUser.username;
    const parsed = await parseBatchDeleteRequest(request);
    if (parsed instanceof NextResponse) return parsed;

    if (parsed.mode === 'single') {
      // 删除单条
      await db.deleteFavorite(username, parsed.source, parsed.id);
    } else if (parsed.mode === 'batch') {
      // 批量删除指定 key（按入口隔离后的可见项）
      await Promise.all(
        parsed.pairs.map(([source, id]) => db.deleteFavorite(username, source, id))
      );
    } else {
      // 清空全部
      const all = await db.getAllFavorites(username);
      await Promise.all(
        Object.keys(all).map(async (k) => {
          const [s, i] = k.split('+');
          if (s && i) await db.deleteFavorite(username, s, i);
        })
      );
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error('删除收藏失败', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
