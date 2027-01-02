/* eslint-disable @typescript-eslint/no-explicit-any */

import { isCloudflareEnvironment } from './runtime-env';
import { safeFetch } from './safe-http';

export function getMagnetBaseUrl(defaultBaseUrl: string, reverseProxyBaseUrl?: string): string {
  return (reverseProxyBaseUrl || defaultBaseUrl).replace(/\/+$/, '');
}

export async function universalMagnetFetch(
  url: string,
  proxy?: string,
  init?: RequestInit
): Promise<Response> {
  if (isCloudflareEnvironment()) {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(15000),
    });
    return response as unknown as Response;
  }

  const fetchOptions: any = {
    ...init,
    signal: proxy ? AbortSignal.timeout(30000) : AbortSignal.timeout(15000),
  };

  return safeFetch(url, fetchOptions, proxy) as unknown as Response;
}
