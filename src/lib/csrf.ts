import { type NextRequest, NextResponse } from 'next/server';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOrigin(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null') return 'null';
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

function buildTrustedOrigins(request: NextRequest): Set<string> {
  const origins = new Set<string>();

  if (request.nextUrl?.origin && request.nextUrl.origin !== 'null') {
    origins.add(request.nextUrl.origin);
  }

  const forwardedHost =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim();
  const forwardedProto =
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    request.nextUrl?.protocol?.replace(/:$/, '') ||
    'https';

  if (forwardedHost) {
    origins.add(`${forwardedProto}://${forwardedHost}`);
    // 兼容本地反向代理或协议头差异（仅限同 host）
    origins.add(`https://${forwardedHost}`);
    origins.add(`http://${forwardedHost}`);
  }

  const siteBase = process.env.SITE_BASE || process.env.NEXT_PUBLIC_SITE_URL;
  const siteBaseOrigin = extractOrigin(siteBase || null);
  if (siteBaseOrigin && siteBaseOrigin !== 'null') {
    origins.add(siteBaseOrigin);
  }

  return origins;
}

/**
 * 判断请求是否应受 Cookie CSRF 同源校验约束：
 * - 仅针对 POST / PUT / PATCH / DELETE 状态变更请求
 * - 若使用显式 Authorization 头认证（如原生 App / TVBox / Cron），跳过 Cookie CSRF 校验
 * - 仅当请求携带 auth / auth_user / oidc_session Cookie 时启用校验
 */
function shouldCheckCookieCsrf(request: NextRequest): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return false;
  }

  if (request.headers.get('authorization')) {
    return false;
  }

  return Boolean(
    request.cookies.get('auth')?.value ||
      request.cookies.get('auth_user')?.value ||
      request.cookies.get('oidc_session')?.value
  );
}

/**
 * 针对基于 Cookie 认证的状态变更请求执行同源 CSRF 校验（Edge / Node 通用）。
 * 通过返回 null，拦截返回 403 NextResponse。
 */
export function verifySameOriginCsrf(
  request: NextRequest,
  options?: { requireCookie?: boolean }
): NextResponse | null {
  const requireCookie = options?.requireCookie ?? true;
  if (requireCookie) {
    if (!shouldCheckCookieCsrf(request)) return null;
  } else {
    if (!MUTATING_METHODS.has(request.method.toUpperCase())) return null;
    if (request.headers.get('authorization')) return null;
  }

  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return NextResponse.json(
      { error: '跨站请求被拒绝（CSRF 防护）' },
      { status: 403 }
    );
  }

  const trustedOrigins = buildTrustedOrigins(request);
  const originHeader = request.headers.get('origin');
  if (originHeader !== null) {
    const parsedOrigin = extractOrigin(originHeader);
    if (!parsedOrigin || parsedOrigin === 'null' || !trustedOrigins.has(parsedOrigin)) {
      return NextResponse.json(
        { error: '请求来源校验失败（CSRF 防护）' },
        { status: 403 }
      );
    }
    return null;
  }

  const refererHeader = request.headers.get('referer');
  if (refererHeader) {
    const refererOrigin = extractOrigin(refererHeader);
    if (!refererOrigin || refererOrigin === 'null' || !trustedOrigins.has(refererOrigin)) {
      return NextResponse.json(
        { error: '请求来源校验失败（CSRF 防护）' },
        { status: 403 }
      );
    }
    return null;
  }

  // 无 Sec-Fetch-Site / Origin / Referer：保留对非浏览器原生 Cookie-Jar 客户端兼容
  return null;
}
