import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { isSessionRevoked } from '@/lib/auth-revocation';
import { db, getStorage } from '@/lib/db';

export const runtime = 'nodejs';

async function movieAccess(username: string) {
  if (username === process.env.USERNAME) return 'manager';
  const info = await db.getUserInfoV2(username, { bypassCache: true });
  if (!info || info.banned) return null;
  return info.role === 'admin' ? 'manager' : 'user';
}

// GET: 获取单个求片详情
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username || (await isSessionRevoked(authInfo))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const access = await movieAccess(authInfo.username);
    if (!access) return NextResponse.json({ error: '无权操作' }, { status: 403 });
    const storage = getStorage();
    const movieRequest = await storage.getMovieRequest(params.id);

    if (!movieRequest || (access !== 'manager' && !movieRequest.requestedBy.includes(authInfo.username))) {
      return NextResponse.json({ error: '求片不存在' }, { status: 404 });
    }

    return NextResponse.json({
      request: access === 'manager' ? movieRequest : { ...movieRequest, requestedBy: [authInfo.username] },
    });
  } catch (error) {
    console.error('获取求片详情失败:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

// PATCH: 更新求片状态（标记已上架）
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username || (await isSessionRevoked(authInfo))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const storage = getStorage();

    if ((await movieAccess(authInfo.username)) !== 'manager') {
      return NextResponse.json({ error: '无权限操作' }, { status: 403 });
    }

    const body = await request.json();
    const { status, fulfilledSource, fulfilledId } = body;
    if (status !== 'pending' && status !== 'fulfilled') {
      return NextResponse.json({ error: '求片状态无效' }, { status: 400 });
    }

    const movieRequest = await storage.getMovieRequest(params.id);
    if (!movieRequest) {
      return NextResponse.json({ error: '求片不存在' }, { status: 404 });
    }

    // 更新状态
    const updates: any = {
      status,
      updatedAt: Date.now(),
    };

    if (status === 'fulfilled') {
      updates.fulfilledAt = Date.now();
      updates.fulfilledSource = fulfilledSource;
      updates.fulfilledId = fulfilledId;

      // 给所有求片用户发送通知
      for (const username of movieRequest.requestedBy) {
        await storage.addNotification(username, {
          id: `req_fulfilled_${params.id}_${Date.now()}`,
          type: 'request_fulfilled',
          title: '求片已上架',
          message: `您求的《${movieRequest.title}》已上架`,
          timestamp: Date.now(),
          read: false,
          metadata: {
            requestId: params.id,
            source: fulfilledSource,
            id: fulfilledId,
          },
        });
      }
    }

    await storage.updateMovieRequest(params.id, updates);

    return NextResponse.json({
      message: '更新成功',
      request: { ...movieRequest, ...updates },
    });
  } catch (error) {
    console.error('更新求片失败:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

// DELETE: 删除求片
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username || (await isSessionRevoked(authInfo))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const storage = getStorage();

    if ((await movieAccess(authInfo.username)) !== 'manager') {
      return NextResponse.json({ error: '无权限操作' }, { status: 403 });
    }

    const movieRequest = await storage.getMovieRequest(params.id);
    if (!movieRequest) {
      return NextResponse.json({ error: '求片不存在' }, { status: 404 });
    }

    // 删除求片
    await storage.deleteMovieRequest(params.id);

    // 从所有用户的求片列表中移除
    for (const username of movieRequest.requestedBy) {
      await storage.removeUserMovieRequest(username, params.id);
    }

    return NextResponse.json({ message: '删除成功' });
  } catch (error) {
    console.error('删除求片失败:', error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
