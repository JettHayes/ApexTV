import { NextRequest, NextResponse } from 'next/server';

import {
  getDefaultAuthCookieExpires,
  setAuthCookies,
} from '@/lib/auth-cookie';
import { getQrLoginSession, saveQrLoginSession } from '@/lib/qr-login/store';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const token = new URL(request.url).searchParams.get('token');
  const session = await getQrLoginSession(token);
  if (!session) return NextResponse.json({ status: 'expired' });

  if (session.status === 'confirmed' && session.authToken) {
    const authToken = session.authToken;
    session.status = 'used';
    delete session.authToken;
    await saveQrLoginSession(session);
    const response = NextResponse.json({ status: 'confirmed' });
    response.headers.set('Cache-Control', 'private, no-store');
    setAuthCookies(response, authToken, {
      request,
      expires: getDefaultAuthCookieExpires(60),
    });
    return response;
  }

  return NextResponse.json({ status: session.status, expiresAt: session.expiresAt });
}
