/* eslint-disable no-console,@typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import {
  generateAuthCookieValue,
  getDeviceInfoFromUserAgent,
  setAuthCookies,
  shouldUseSecureCookie,
} from '@/lib/auth-cookie';
import { getConfig } from '@/lib/config';
import { verifySameOriginCsrf } from '@/lib/csrf';
import { db } from '@/lib/db';
import { verifyOidcSession } from '@/lib/oidc-session';
import { TOKEN_CONFIG } from '@/lib/refresh-token';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOriginCsrf(request);
  if (csrfError) {
    return csrfError;
  }

  try {
    const { username } = await request.json();

    // 验证用户名
    if (!username || typeof username !== 'string') {
      return NextResponse.json({ error: '用户名不能为空' }, { status: 400 });
    }

    // 验证用户名格式
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      return NextResponse.json(
        { error: '用户名只能包含字母、数字、下划线，长度3-20位' },
        { status: 400 }
      );
    }

    // 获取OIDC session
    const oidcSessionCookie = request.cookies.get('oidc_session')?.value;
    if (!oidcSessionCookie) {
      return NextResponse.json(
        { error: 'OIDC会话已过期，请重新登录' },
        { status: 400 }
      );
    }

    // 校验会话签名(PASSWORD)，防止伪造cookie
    const oidcSession = await verifyOidcSession(oidcSessionCookie);
    if (!oidcSession) {
      return NextResponse.json(
        { error: 'OIDC会话无效' },
        { status: 400 }
      );
    }

    // 检查session是否过期(10分钟)
    if (Date.now() - oidcSession.timestamp > 600000) {
      return NextResponse.json(
        { error: 'OIDC会话已过期，请重新登录' },
        { status: 400 }
      );
    }

    const config = await getConfig({ bypassCache: true });
    const siteConfig = config.SiteConfig;

    // 检查是否启用OIDC注册
    if (!siteConfig.EnableOIDCRegistration) {
      return NextResponse.json(
        { error: 'OIDC注册未启用' },
        { status: 403 }
      );
    }

    // 检查最低信任等级
    const minTrustLevel = siteConfig.OIDCMinTrustLevel || 0;
    if (minTrustLevel > 0) {
      const userTrustLevel = oidcSession.trust_level ?? 0;
      if (userTrustLevel < minTrustLevel) {
        return NextResponse.json(
          { error: `您的信任等级(${userTrustLevel})不满足最低要求(${minTrustLevel})` },
          { status: 403 }
        );
      }
    }

    // 检查是否与站长同名
    if (username === process.env.USERNAME) {
      return NextResponse.json(
        { error: '该用户名不可用' },
        { status: 409 }
      );
    }

    // 检查用户名是否已存在
    const userExists = await db.checkUserExistV2(username);
    if (userExists) {
      return NextResponse.json(
        { error: '用户名已存在' },
        { status: 409 }
      );
    }

    // 检查OIDC sub是否已被使用
    const existingOIDCUsername = await db.getUserByOidcSub(oidcSession.sub);
    if (existingOIDCUsername) {
      return NextResponse.json(
        { error: '该OIDC账号已被注册' },
        { status: 409 }
      );
    }

    // 创建用户
    try {
      // 生成随机密码(OIDC用户不需要密码登录)
      const randomPassword = crypto.randomUUID();

      // 获取默认用户组
      const defaultTags = siteConfig.DefaultUserTags && siteConfig.DefaultUserTags.length > 0
        ? siteConfig.DefaultUserTags
        : undefined;

      // 使用新版本创建用户（带SHA256加密和OIDC绑定）
      await db.createUserV2(username, randomPassword, 'user', defaultTags, oidcSession.sub);

      // 设置认证cookie
      const response = NextResponse.json({ ok: true, message: '注册成功' });
      const userAgent = request.headers.get('user-agent') || 'Unknown';
      const deviceInfo = getDeviceInfoFromUserAgent(userAgent, 'platform');
      const cookieValue = await generateAuthCookieValue({
        username,
        role: 'user',
        deviceInfo,
        forceRefreshToken: true,
      });
      const expires = new Date(Date.now() + TOKEN_CONFIG.REFRESH_TOKEN_AGE);

      setAuthCookies(response, cookieValue, { request, expires });
      response.headers.set('Cache-Control', 'private, no-store');

      // 清除OIDC session
      response.cookies.set('oidc_session', '', {
        path: '/',
        expires: new Date(0),
        httpOnly: true,
        sameSite: 'lax',
        secure: shouldUseSecureCookie(request),
      });

      return response;
    } catch (err) {
      console.error('创建用户失败', err);
      return NextResponse.json({ error: '注册失败，请稍后重试' }, { status: 500 });
    }
  } catch (error) {
    console.error('OIDC注册完成失败:', error);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
