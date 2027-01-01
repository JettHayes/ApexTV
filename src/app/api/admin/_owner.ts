import { type NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';

// middleware 验证会话后，按部署时指定的账号判断站长身份。
export function requireSiteOwner(request: NextRequest): string | NextResponse {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }
  if (username !== process.env.USERNAME) {
    return NextResponse.json({ error: '仅站长可用' }, { status: 403 });
  }

  // 本地存储模式只使用共享密码，不支持独立的站长账号。
  if ((process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage') {
    return NextResponse.json(
      { error: '不支持本地存储进行管理员配置' },
      { status: 400 }
    );
  }
  return username;
}
