import { NextRequest, NextResponse } from 'next/server';

import { requireActiveFeatureUser } from '@/lib/user-api-auth';

export async function getAuthorizedBooksUsername(request: NextRequest): Promise<string | NextResponse> {
  return requireActiveFeatureUser(request, 'books', '无权限访问电子书功能', {
    inactiveUserError: '用户不存在或已被封禁',
  });
}
