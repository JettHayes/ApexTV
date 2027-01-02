/* eslint-disable no-console,@typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import {
  type AuthStorageType,
  buildAuthCookieResponse,
  clearAuthCookies,
  generateAuthCookieValue,
  getDefaultAuthCookieExpires,
  getDeviceInfoFromUserAgent,
  isNativeAuthClient,
} from '@/lib/auth-cookie';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import {
  checkLoginBan,
  getLoginClientIp,
  recordLoginFailure,
  recordLoginSuccess,
} from '@/lib/login-fail2ban';
import {
  getExpectedTurnstileHostnames,
  isTurnstileEmergencyBypassEnabled,
  verifyTurnstileToken,
} from '@/lib/turnstile';

export const runtime = 'nodejs';

// 读取存储类型环境变量，默认 localstorage
const STORAGE_TYPE: AuthStorageType =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as AuthStorageType | undefined) ||
  'localstorage';

export async function POST(req: NextRequest) {
  try {
    const clientIp = getLoginClientIp(req);
    const banStatus = checkLoginBan(clientIp);
    if (banStatus.banned) {
      return NextResponse.json(
        { error: '登录失败次数过多，请稍后再试' },
        {
          status: 429,
          headers: banStatus.retryAfterSeconds
            ? { 'Retry-After': String(banStatus.retryAfterSeconds) }
            : undefined,
        }
      );
    }

    // 获取站点配置
    const adminConfig = await getConfig({ bypassCache: true });
    const siteConfig = adminConfig.SiteConfig;
    const deviceInfo = getDeviceInfoFromUserAgent(
      req.headers.get('user-agent') || 'Unknown',
      'browser-os'
    );

    // 本地 / localStorage 模式——仅校验固定密码
    if (STORAGE_TYPE === 'localstorage') {
      const envPassword = process.env.PASSWORD;

      // 未配置 PASSWORD 时直接放行
      if (!envPassword) {
        const response = NextResponse.json({ ok: true });
        response.headers.set('Cache-Control', 'private, no-store');
        clearAuthCookies(response, req);
        return response;
      }

      const body = await req.json();
      const { password } = body;
      if (typeof password !== 'string') {
        return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
      }

      if (password !== envPassword) {
        recordLoginFailure(clientIp);
        return NextResponse.json(
          { ok: false, error: '密码错误' },
          { status: 401 }
        );
      }

      recordLoginSuccess(clientIp);

      // 验证成功，设置认证cookie
      const username = process.env.USERNAME || 'default';
      const cookieValue = await generateAuthCookieValue({
        username,
        password,
        role: 'owner',
        includePassword: true,
        deviceInfo,
        swallowRefreshTokenError: true,
      }); // localstorage 模式包含 password
      return buildAuthCookieResponse(cookieValue, {
        expires: getDefaultAuthCookieExpires(60),
        request: req,
        includeCredentialsInBody: isNativeAuthClient(req, body),
      });
    }

    // 数据库 / redis 模式——校验用户名并尝试连接数据库
    const body = await req.json();
    const { username, password, turnstileToken } = body;
    const includeCredentialsInBody = isNativeAuthClient(req, body);

    if (!username || typeof username !== 'string') {
      return NextResponse.json({ error: '用户名不能为空' }, { status: 400 });
    }
    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
    }

    // 结合 IP 与用户名双维度检查登录封禁
    const accountBanStatus = checkLoginBan(clientIp, username);
    if (accountBanStatus.banned) {
      return NextResponse.json(
        { error: '登录失败次数过多，请稍后再试' },
        {
          status: 429,
          headers: accountBanStatus.retryAfterSeconds
            ? { 'Retry-After': String(accountBanStatus.retryAfterSeconds) }
            : undefined,
        }
      );
    }

    // 如果开启了Turnstile验证（应急旁路开启时跳过）
    if (
      siteConfig.LoginRequireTurnstile &&
      !isTurnstileEmergencyBypassEnabled()
    ) {
      if (typeof turnstileToken !== 'string' || !turnstileToken.trim()) {
        return NextResponse.json(
          { error: '请完成人机验证' },
          { status: 400 }
        );
      }

      if (!siteConfig.TurnstileSecretKey) {
        console.error('Turnstile Secret Key未配置');
        return NextResponse.json(
          { error: '服务器配置错误' },
          { status: 500 }
        );
      }

      // 验证Turnstile Token
      const isValid = await verifyTurnstileToken(
        turnstileToken,
        siteConfig.TurnstileSecretKey,
        {
          remoteip:
            clientIp && clientIp !== 'unknown' ? clientIp : undefined,
          expectedHostnames: getExpectedTurnstileHostnames(req),
          expectedAction: 'login',
        }
      );
      if (!isValid) {
        return NextResponse.json(
          { error: '人机验证失败，请重试' },
          { status: 400 }
        );
      }
    }

    // 可能是站长，直接读环境变量
    if (
      username === process.env.USERNAME &&
      password === process.env.PASSWORD
    ) {
      recordLoginSuccess(clientIp, username);

      // 验证成功，设置认证cookie
      const cookieValue = await generateAuthCookieValue({
        username,
        password,
        role: 'owner',
        includePassword: false,
        deviceInfo,
        swallowRefreshTokenError: true,
      }); // 数据库模式不包含 password
      return buildAuthCookieResponse(cookieValue, {
        expires: getDefaultAuthCookieExpires(60),
        request: req,
        includeCredentialsInBody,
      });
    } else if (username === process.env.USERNAME) {
      recordLoginFailure(clientIp, username);
      return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 });
    }

    // 使用新版本的用户验证
    let pass = false;
    let userRole: 'owner' | 'admin' | 'user' = 'user';
    let isBanned = false;

    // 验证用户
    const userInfoV2 = await db.getUserInfoV2(username, { bypassCache: true });

    if (userInfoV2) {
      // 使用新版本验证
      pass = await db.verifyUserV2(username, password);
      userRole = userInfoV2.role;
      isBanned = userInfoV2.banned;
    }

    // 检查用户是否被封禁
    if (isBanned) {
      recordLoginFailure(clientIp, username);
      return NextResponse.json({ error: '用户被封禁' }, { status: 401 });
    }

    if (!pass) {
      recordLoginFailure(clientIp, username);
      return NextResponse.json(
        { error: '用户名或密码错误' },
        { status: 401 }
      );
    }

    recordLoginSuccess(clientIp, username);

    // 验证成功，设置认证cookie
    const cookieValue = await generateAuthCookieValue({
      username,
      password,
      role: userRole,
      includePassword: false,
      deviceInfo,
      swallowRefreshTokenError: true,
    }); // 数据库模式不包含 password
    const response = buildAuthCookieResponse(cookieValue, {
      expires: getDefaultAuthCookieExpires(60),
      request: req,
      includeCredentialsInBody,
    });

    console.log(`Cookie已设置`);

    return response;
  } catch (error) {
    console.error('登录接口异常', error);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
