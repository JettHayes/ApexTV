/* eslint-disable no-console */

const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_VERIFY_TIMEOUT_MS = 5000;
const TURNSTILE_MAX_TOKEN_LENGTH = 2048;
const ALWAYS_ALLOWED_HOSTNAMES = new Set([
  'example.com',
  'localhost',
  '127.0.0.1',
]);

let emergencyBypassWarned = false;

export interface VerifyTurnstileOptions {
  remoteip?: string;
  expectedHostnames?: string[];
  expectedAction?: string;
}

export function isTurnstileEmergencyBypassEnabled(): boolean {
  return process.env.TURNSTILE_EMERGENCY_BYPASS === 'true';
}

function normalizeHostname(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';

  const withoutScheme = trimmed.replace(/^https?:\/\//, '');
  const hostPart = withoutScheme.split('/')[0] || '';
  if (!hostPart) return '';

  if (hostPart.startsWith('[')) {
    const closingBracket = hostPart.indexOf(']');
    return closingBracket > 1 ? hostPart.slice(1, closingBracket) : hostPart;
  }

  const colonIndex = hostPart.indexOf(':');
  if (colonIndex !== -1 && hostPart.indexOf(':', colonIndex + 1) === -1) {
    return hostPart.slice(0, colonIndex);
  }

  return hostPart;
}

export function getExpectedTurnstileHostnames(req: {
  headers: { get(name: string): string | null };
  nextUrl?: { hostname?: string };
}): string[] {
  const hostnames = new Set<string>();
  const addRaw = (raw: string | null | undefined) => {
    if (!raw) return;
    for (const part of raw.split(',')) {
      const normalized = normalizeHostname(part);
      if (normalized) hostnames.add(normalized);
    }
  };

  addRaw(req.headers.get('x-forwarded-host'));
  addRaw(req.headers.get('host'));
  addRaw(req.nextUrl?.hostname);

  return Array.from(hostnames);
}

/**
 * 验证 Cloudflare Turnstile Token
 */
export async function verifyTurnstileToken(
  token: string,
  secretKey: string,
  options?: VerifyTurnstileOptions
): Promise<boolean> {
  if (isTurnstileEmergencyBypassEnabled()) {
    if (!emergencyBypassWarned) {
      emergencyBypassWarned = true;
      console.warn(
        '[Turnstile] 应急旁路已启用 (TURNSTILE_EMERGENCY_BYPASS=true)，本次及后续 Turnstile 校验将被放行'
      );
    }
    return true;
  }

  if (
    typeof token !== 'string' ||
    token.trim().length === 0 ||
    token.length > TURNSTILE_MAX_TOKEN_LENGTH
  ) {
    console.warn('Turnstile验证失败: invalid_token');
    return false;
  }

  if (typeof secretKey !== 'string' || secretKey.trim().length === 0) {
    console.warn('Turnstile验证失败: missing_secret_key');
    return false;
  }

  const payload: Record<string, string> = {
    secret: secretKey.trim(),
    response: token.trim(),
  };

  if (
    typeof options?.remoteip === 'string' &&
    options.remoteip.trim().length > 0
  ) {
    payload.remoteip = options.remoteip.trim();
  }

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TURNSTILE_VERIFY_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.warn(`Turnstile验证失败: siteverify_http_${response.status}`);
      return false;
    }

    const data = (await response.json()) as {
      success?: unknown;
      hostname?: unknown;
      action?: unknown;
      'error-codes'?: unknown;
    };

    if (data?.success !== true) {
      const errorCodes = Array.isArray(data?.['error-codes'])
        ? data['error-codes'].filter((code): code is string => typeof code === 'string')
        : [];
      console.warn(
        `Turnstile验证失败: ${errorCodes.length > 0 ? errorCodes.join(',') : 'verify_failed'}`
      );
      return false;
    }

    if (
      options?.expectedHostnames &&
      options.expectedHostnames.length > 0 &&
      typeof data.hostname === 'string' &&
      data.hostname.trim().length > 0
    ) {
      const actualHostname = normalizeHostname(data.hostname);
      const allowedHostnames = new Set(
        options.expectedHostnames
          .map((hostname) => normalizeHostname(hostname))
          .filter(Boolean)
      );

      if (
        allowedHostnames.size > 0 &&
        !ALWAYS_ALLOWED_HOSTNAMES.has(actualHostname) &&
        !allowedHostnames.has(actualHostname)
      ) {
        console.warn('Turnstile验证失败: hostname_mismatch');
        return false;
      }
    }

    if (
      options?.expectedAction &&
      typeof data.action === 'string' &&
      data.action.trim().length > 0 &&
      data.action !== options.expectedAction
    ) {
      console.warn('Turnstile验证失败: action_mismatch');
      return false;
    }

    return true;
  } catch (error) {
    const errorName = error instanceof Error ? error.name : '';
    const reason =
      errorName === 'TimeoutError' || errorName === 'AbortError'
        ? 'request_timeout'
        : 'request_error';
    console.error(`Turnstile验证失败: ${reason}`);
    return false;
  }
}
