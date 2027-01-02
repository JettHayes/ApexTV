/* eslint-disable no-console */

export function normalizeCookieValue(cookie: string): string {
  return cookie
    .replace(/；/g, ';')
    .replace(/：/g, ':')
    .replace(/，/g, ',')
    .trim();
}

export function assertHeaderAsciiSafe(
  value: string,
  errorMessage: string
): string {
  const normalized = value.trim();
  for (let i = 0; i < normalized.length; i += 1) {
    if (normalized.charCodeAt(i) > 255) {
      throw new Error(errorMessage);
    }
  }
  return normalized;
}

export interface ParseJsonResponseOptions {
  errorPrefix?: string;
  transformText?: (text: string) => string;
}

export async function parseJsonResponse<T = unknown>(
  response: Response,
  options?: ParseJsonResponseOptions
): Promise<T> {
  const text = await response.text();
  try {
    const content = options?.transformText ? options.transformText(text) : text;
    return JSON.parse(content) as T;
  } catch {
    const prefix = options?.errorPrefix || '接口返回异常';
    throw new Error(`${prefix}：${text.slice(0, 200)}`);
  }
}

export function getResponseSetCookieHeaders(headers: Headers): string[] {
  const headersWithGetSetCookie = headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof headersWithGetSetCookie.getSetCookie === 'function') {
    return headersWithGetSetCookie.getSetCookie();
  }

  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}

export function createVideoFileChecker(
  extensions: ReadonlySet<string>
): (fileName: string) => boolean {
  const normalizedExtensions = Array.from(extensions, (ext) =>
    ext.toLowerCase()
  );
  return (fileName: string) => {
    const lower = fileName.toLowerCase();
    return normalizedExtensions.some((ext) => lower.endsWith(ext));
  };
}

export function setCookieField(
  cookie: string,
  name: string,
  value: string
): string {
  const normalized = normalizeCookieValue(cookie);
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|;\\s*)${escapedName}=[^;]*`);

  if (pattern.test(normalized)) {
    return normalized.replace(pattern, `$1${name}=${value}`);
  }

  return `${normalized}${
    normalized && !normalized.endsWith(';') ? '; ' : ''
  }${name}=${value}`;
}

export interface CloudDriveCookieManagerOptions<TName extends string> {
  renewableCookieNames: readonly TName[];
  logPrefix: string;
  persistCookie: (
    applyUpdates: (currentCookie: string) => string,
    requestCookie: string
  ) => Promise<boolean>;
  fetchImpl?: typeof fetch;
}

export interface CloudDriveCookieManager<TName extends string> {
  applyRuntimeCookieValues: (cookie: string) => string;
  extractRenewableCookieValues: (
    response: Response
  ) => Partial<Record<TName, string>>;
  persistRenewedCookie: (
    requestCookie: string,
    renewedValues: Partial<Record<TName, string>>
  ) => Promise<void>;
  renewCookieFromResponse: (
    response: Response,
    requestCookie: string
  ) => Promise<void>;
  fetchWithCookieRenewal: (
    input: RequestInfo | URL,
    init: RequestInit,
    requestCookie: string
  ) => Promise<Response>;
}

export function createCloudDriveCookieManager<TName extends string>(
  options: CloudDriveCookieManagerOptions<TName>
): CloudDriveCookieManager<TName> {
  const runtimeCookieValues: Partial<Record<TName, string>> = {};
  let persistQueue: Promise<void> = Promise.resolve();

  function applyRuntimeCookieValues(cookie: string): string {
    let updated = normalizeCookieValue(cookie);
    for (const name of options.renewableCookieNames) {
      const value = runtimeCookieValues[name];
      if (value) {
        updated = setCookieField(updated, name, value);
      }
    }
    return updated;
  }

  function extractRenewableCookieValues(
    response: Response
  ): Partial<Record<TName, string>> {
    const values: Partial<Record<TName, string>> = {};
    const setCookieHeaders = getResponseSetCookieHeaders(response.headers);

    for (const header of setCookieHeaders) {
      for (const name of options.renewableCookieNames) {
        const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = header.match(
          new RegExp(`(?:^|[,;]\\s*)${escapedName}=([^;,\\s]+)`)
        );
        if (match?.[1]) {
          values[name] = match[1];
        }
      }
    }

    return values;
  }

  async function persistRenewedCookie(
    requestCookie: string,
    renewedValues: Partial<Record<TName, string>>
  ): Promise<void> {
    const names = options.renewableCookieNames.filter(
      (name) => renewedValues[name]
    );
    if (names.length === 0) return;

    for (const name of names) {
      runtimeCookieValues[name] = renewedValues[name];
    }

    const applyUpdates = (baseCookie: string) => {
      let updatedCookie = normalizeCookieValue(baseCookie);
      for (const name of names) {
        const value = renewedValues[name];
        if (value) {
          updatedCookie = setCookieField(updatedCookie, name, value);
        }
      }
      return updatedCookie;
    };

    persistQueue = persistQueue
      .catch(() => undefined)
      .then(async () => {
        try {
          const persisted = await options.persistCookie(
            applyUpdates,
            requestCookie
          );
          if (persisted) {
            console.log(
              `[${options.logPrefix}] renewed cookie fields: ${names.join(', ')}`
            );
          }
        } catch (error) {
          console.warn(
            `[${options.logPrefix}] persist renewed cookie failed:`,
            error
          );
        }
      });

    await persistQueue;
  }

  async function renewCookieFromResponse(
    response: Response,
    requestCookie: string
  ): Promise<void> {
    const renewedValues = extractRenewableCookieValues(response);
    await persistRenewedCookie(requestCookie, renewedValues);
  }

  async function fetchWithCookieRenewal(
    input: RequestInfo | URL,
    init: RequestInit,
    requestCookie: string
  ): Promise<Response> {
    const fetcher = options.fetchImpl ?? fetch;
    const response = await fetcher(input, init);
    await renewCookieFromResponse(response, requestCookie);
    return response;
  }

  return {
    applyRuntimeCookieValues,
    extractRenewableCookieValues,
    persistRenewedCookie,
    renewCookieFromResponse,
    fetchWithCookieRenewal,
  };
}
