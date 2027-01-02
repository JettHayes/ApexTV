import { NextRequest, NextResponse } from 'next/server';

import { requireActiveFeatureUser } from '@/lib/user-api-auth';

export async function getAuthorizedUsername(request: NextRequest): Promise<string | NextResponse> {
  return requireActiveFeatureUser(request, 'manga', '无权限访问漫画功能');
}
