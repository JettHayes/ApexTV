import dns from 'dns';
import { isIP } from 'net';

export type ProxyNetworkPolicy = 'strict-public' | 'allow-lan-no-metadata';
export type ProxyPurpose = 'untrusted' | 'configured-source';

export interface ValidateProxyUrlOptions {
  policy?: ProxyNetworkPolicy;
  dnsTimeoutMs?: number;
}

export interface SafeProxyFetchInit extends RequestInit {
  policy?: ProxyNetworkPolicy;
  maxRedirects?: number;
  timeoutMs?: number;
  stripSensitiveHeadersOnCrossOrigin?: boolean;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
  validateUrl?: (
    url: string,
    options?: ValidateProxyUrlOptions
  ) => Promise<boolean>;
}

const DEFAULT_DNS_TIMEOUT_MS = 5000;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_FETCH_TIMEOUT_MS = 15000;

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

const SENSITIVE_CROSS_ORIGIN_HEADERS = [
  'authorization',
  'cookie',
  'x-emby-token',
  'x-emby-authorization',
  'proxy-authorization',
];

const CLOUD_METADATA_IPV4 = new Set([
  '169.254.169.254', // AWS / GCP / Azure / DigitalOcean / OpenStack IMDS
  '169.254.170.2', // AWS ECS Task Metadata
  '100.100.100.200', // Alibaba Cloud Metadata
  '168.63.129.16', // Azure WireServer / Fabric
]);

const CLOUD_METADATA_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata.azure.com',
]);

export class SsrfBlockedError extends Error {
  readonly code = 'SSRF_BLOCKED';

  constructor(message = 'Proxy request to local or invalid network is forbidden') {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export class ProxyResponseSizeLimitError extends Error {
  readonly code = 'RESPONSE_TOO_LARGE';
  readonly maxBytes: number;

  constructor(maxBytes: number, message?: string) {
    super(message || `Response body exceeded limit of ${maxBytes} bytes`);
    this.name = 'ProxyResponseSizeLimitError';
    this.maxBytes = maxBytes;
  }
}

export function isProxyTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { name?: string; code?: string };
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    err.code === 'ABORT_ERR' ||
    err.code === 'ETIMEDOUT'
  );
}

export function cancelResponseBody(
  response: Response | null | undefined
): void {
  const body = response?.body as
    | { cancel?: () => unknown; destroy?: () => unknown }
    | null
    | undefined;
  if (typeof body?.cancel === 'function') {
    void Promise.resolve(body.cancel()).catch(() => undefined);
  } else if (typeof body?.destroy === 'function') {
    try {
      body.destroy();
    } catch {
      // 忽略释放流时的错误
    }
  }
}

function normalizeIpLiteral(ip: string): string {
  const trimmed = ip.trim();
  const unwrapped =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed;
  const zoneIndex = unwrapped.indexOf('%');
  return (zoneIndex >= 0 ? unwrapped.slice(0, zoneIndex) : unwrapped).toLowerCase();
}

/**
 * 将合法 IPv6 字符串解析为 8 个 16-bit 数值分组，支持缩写 :: 及末尾内嵌 IPv4。
 */
function parseIPv6Groups(ip: string): number[] | null {
  if (isIP(ip) !== 6) {
    return null;
  }

  let normalized = ip.toLowerCase();

  // 将末尾内嵌 IPv4（如 ::ffff:127.0.0.1）转换为两组 16-bit 十六进制
  if (normalized.includes('.')) {
    const lastColon = normalized.lastIndexOf(':');
    if (lastColon < 0) return null;
    const ipv4Part = normalized.slice(lastColon + 1);
    if (isIP(ipv4Part) !== 4) return null;
    const octets = ipv4Part.split('.').map(Number);
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${high}:${low}`;
  }

  let rawGroups: string[];
  if (normalized.includes('::')) {
    const halves = normalized.split('::');
    if (halves.length !== 2) return null;
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves[1] ? halves[1].split(':') : [];
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    rawGroups = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    rawGroups = normalized.split(':');
  }

  if (rawGroups.length !== 8) {
    return null;
  }

  const groups: number[] = [];
  for (const part of rawGroups) {
    if (!part || !/^[0-9a-f]{1,4}$/i.test(part)) {
      return null;
    }
    const value = parseInt(part, 16);
    if (!Number.isFinite(value) || value < 0 || value > 0xffff) {
      return null;
    }
    groups.push(value);
  }

  return groups;
}

function groupsToIPv4(highGroup: number, lowGroup: number): string {
  return `${(highGroup >> 8) & 0xff}.${highGroup & 0xff}.${(lowGroup >> 8) & 0xff}.${lowGroup & 0xff}`;
}

function extractMappedIPv4FromGroups(groups: number[]): string | null {
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    return groupsToIPv4(groups[6], groups[7]);
  }
  return null;
}

function extractNat64IPv4FromGroups(groups: number[]): string | null {
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    return groupsToIPv4(groups[6], groups[7]);
  }
  return null;
}

/**
 * 判断 IP 是否为云元数据服务地址（硬底线：任何部署环境与策略均绝对禁止）。
 */
export function isCloudMetadataIP(ip: string): boolean {
  if (!ip) return false;
  const normalized = normalizeIpLiteral(ip);
  const family = isIP(normalized);

  if (family === 4) {
    return CLOUD_METADATA_IPV4.has(normalized);
  }

  if (family === 6) {
    const groups = parseIPv6Groups(normalized);
    if (!groups) return false;

    const mappedV4 = extractMappedIPv4FromGroups(groups);
    if (mappedV4) {
      return CLOUD_METADATA_IPV4.has(mappedV4);
    }

    const nat64V4 = extractNat64IPv4FromGroups(groups);
    if (nat64V4) {
      return CLOUD_METADATA_IPV4.has(nat64V4);
    }

    // AWS IPv6 IMDS (fd00:ec2::254)
    if (
      groups[0] === 0xfd00 &&
      groups[1] === 0x0ec2 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0 &&
      groups[6] === 0 &&
      groups[7] === 0x0254
    ) {
      return true;
    }
  }

  return false;
}

/**
 * 判断 IP 地址是否为非公网（内网/环回/CGNAT/链路本地/云元数据/保留段）地址。
 * 使用 Node net.isIP() 校验，准确还原 IPv4-mapped IPv6，并对 IPv6 采用 Global Unicast 白名单。
 */
export function isPrivateIP(ip: string): boolean {
  if (!ip) return true;
  const normalized = normalizeIpLiteral(ip);
  const family = isIP(normalized);

  if (family === 0) {
    return true;
  }

  if (family === 4) {
    if (CLOUD_METADATA_IPV4.has(normalized)) {
      return true;
    }

    const [a, b, c] = normalized.split('.').map(Number);

    return (
      a === 0 || // 0.0.0.0/8 ("This network")
      a === 10 || // 10.0.0.0/8 (Private)
      a === 127 || // 127.0.0.0/8 (Loopback)
      (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT, incl. 100.100.100.200)
      (a === 169 && b === 254) || // 169.254.0.0/16 (Link-local / Cloud metadata)
      (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (Private)
      (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24 (IETF Protocol Assignments)
      (a === 192 && b === 0 && c === 2) || // 192.0.2.0/24 (TEST-NET-1)
      (a === 192 && b === 88 && c === 99) || // 192.88.99.0/24 (6to4 Relay)
      (a === 192 && b === 168) || // 192.168.0.0/16 (Private)
      (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 (Benchmarking)
      (a === 198 && b === 51 && c === 100) || // 198.51.100.0/24 (TEST-NET-2)
      (a === 203 && b === 0 && c === 113) || // 203.0.113.0/24 (TEST-NET-3)
      a >= 224 // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved / Broadcast)
    );
  }

  // IPv6
  const groups = parseIPv6Groups(normalized);
  if (!groups) {
    return true;
  }

  // 准确还原 IPv4-mapped IPv6（::ffff:a.b.c.d / ::ffff:xxxx:yyyy / 0:0:0:0:0:ffff:...）
  const mappedV4 = extractMappedIPv4FromGroups(groups);
  if (mappedV4) {
    return isPrivateIP(mappedV4);
  }

  // 排除 64:ff9b::/96 (NAT64) 及一切非 Global Unicast 地址段
  if (groups[0] < 0x2000 || groups[0] > 0x3fff) {
    return true;
  }

  // 排除 2002::/16 (6to4)
  if (groups[0] === 0x2002) {
    return true;
  }

  // 排除 2001:db8::/32 (Documentation)
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) {
    return true;
  }

  // 排除 2001::/32 (Teredo)
  if (groups[0] === 0x2001 && groups[1] === 0x0000) {
    return true;
  }

  // 排除 2001:2::/48 (Benchmarking)
  if (groups[0] === 0x2001 && groups[1] === 0x0002 && groups[2] === 0x0000) {
    return true;
  }

  return false;
}

/**
 * 解析当前部署环境下的默认服务端网络访问策略：
 * - Vercel 部署（VERCEL=1）：恒为 strict-public；
 * - 非 Vercel 自部署：
 *   - configured-source 默认 allow-lan-no-metadata（除非 ALLOW_PRIVATE_NETWORK_PROXY=false）；
 *   - untrusted 默认 strict-public（仅当 ALLOW_PRIVATE_NETWORK_PROXY=true 时放开局域网，仍硬禁云元数据）。
 */
export function resolveDefaultProxyPolicy(
  purpose: ProxyPurpose
): ProxyNetworkPolicy {
  if (process.env.VERCEL === '1') {
    return 'strict-public';
  }

  const allowPrivateEnv = process.env.ALLOW_PRIVATE_NETWORK_PROXY
    ?.trim()
    .toLowerCase();

  if (purpose === 'configured-source') {
    return allowPrivateEnv === 'false'
      ? 'strict-public'
      : 'allow-lan-no-metadata';
  }

  return allowPrivateEnv === 'true' ? 'allow-lan-no-metadata' : 'strict-public';
}

async function lookupAllWithTimeout(
  hostname: string,
  timeoutMs: number
): Promise<Array<{ address: string; family: number }>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      dns.promises.lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`DNS lookup timeout after ${timeoutMs}ms`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/**
 * 校验代理 URL 是否安全（防止 SSRF / DNS 重绑定 / 云元数据探测）。
 * 默认采用 strict-public 策略，保持对既有单参调用方的 100% 向后兼容。
 */
export async function validateProxyUrlServerSide(
  urlStr: string,
  options: ValidateProxyUrlOptions = {}
): Promise<boolean> {
  if (!urlStr) return false;

  const policy: ProxyNetworkPolicy = options.policy ?? 'strict-public';
  const dnsTimeoutMs = options.dnsTimeoutMs ?? DEFAULT_DNS_TIMEOUT_MS;

  try {
    const parsed = new URL(urlStr);

    // 硬底线 1：仅允许 http: / https: 协议
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    // 硬底线 2：禁止 URL 内嵌 username / password
    if (parsed.username || parsed.password) {
      return false;
    }

    const hostname = normalizeIpLiteral(parsed.hostname);
    if (!hostname) {
      return false;
    }

    // 硬底线 3：拦截知名云元数据域名
    if (CLOUD_METADATA_HOSTNAMES.has(hostname)) {
      console.warn(`[SSRF 防护] 拦截云元数据域名访问: ${hostname}`);
      return false;
    }

    // 严格公网模式下提前拒绝常见本机/局域网保留域名
    if (
      policy === 'strict-public' &&
      (hostname === 'localhost' ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local'))
    ) {
      console.warn(`[SSRF 防护] 严格模式拦截本地域名访问: ${hostname}`);
      return false;
    }

    // 全量解析底层 IP（字面 IP 直接检测，域名执行 dns.lookup all:true + 5s 超时）
    const literalFamily = isIP(hostname);
    const addresses =
      literalFamily !== 0
        ? [{ address: hostname, family: literalFamily }]
        : await lookupAllWithTimeout(hostname, dnsTimeoutMs);

    if (!addresses || addresses.length === 0) {
      return false;
    }

    // 要求解析出的全部 IP 均满足当前策略
    for (const entry of addresses) {
      if (!entry?.address) {
        return false;
      }

      // 硬底线 4：所有云元数据地址在任何策略下绝对禁止
      if (isCloudMetadataIP(entry.address)) {
        console.warn(
          `[SSRF 防护] 拦截云元数据 IP 访问 (${hostname} -> ${entry.address})`
        );
        return false;
      }

      if (policy === 'strict-public' && isPrivateIP(entry.address)) {
        console.warn(
          `[SSRF 防护] 拦截内网/非公网地址访问 (${hostname} -> ${entry.address})`
        );
        return false;
      }
    }

    return true;
  } catch {
    console.warn('[SSRF 防护] URL 解析或 DNS 校验失败，拒绝代理请求');
    return false;
  }
}

function stripCrossOriginSensitiveHeaders(headers: Headers): void {
  for (const headerName of SENSITIVE_CROSS_ORIGIN_HEADERS) {
    headers.delete(headerName);
  }
}

/**
 * 统一安全代理请求：
 * - 初始地址与每一次 3xx 跳转均以 redirect: 'manual' 逐跳校验 validateProxyUrlServerSide；
 * - 跨源重定向自动剥离 Authorization / Cookie / X-Emby-Token / X-Emby-Authorization 等凭据头；
 * - 内置建连/跳转超时 AbortSignal 并正确合并调用方 signal；
 * - 返回完整流式 Response（支持 Range、流透传、取消）。
 */
export async function safeProxyFetch(
  urlStr: string,
  init: SafeProxyFetchInit = {}
): Promise<Response> {
  const {
    policy = 'strict-public',
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
    stripSensitiveHeadersOnCrossOrigin = true,
    fetchImpl = fetch,
    validateUrl = validateProxyUrlServerSide,
    signal: callerSignal,
    headers: initHeaders,
    ...restInit
  } = init;

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      const timeoutError = new Error(`Proxy request timed out after ${timeoutMs}ms`);
      timeoutError.name = 'TimeoutError';
      controller.abort(timeoutError);
    }, timeoutMs);
  }

  const cleanupAll = () => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  };

  let currentUrl = urlStr;
  let currentMethod = (restInit.method || 'GET').toUpperCase();
  let currentBody = restInit.body;
  const currentHeaders = new Headers(initHeaders);

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const isSafe = await validateUrl(currentUrl, { policy });
      if (!isSafe) {
        throw new SsrfBlockedError();
      }

      const requestInit: RequestInit = {
        ...restInit,
        method: currentMethod,
        headers: currentHeaders,
        redirect: 'manual',
        signal: controller.signal,
      };
      if (currentMethod === 'GET' || currentMethod === 'HEAD') {
        delete requestInit.body;
      } else if (currentBody !== undefined) {
        requestInit.body = currentBody;
      }

      const response = await fetchImpl(currentUrl, requestInit);

      if (REDIRECT_STATUS_CODES.has(response.status)) {
        const location = response.headers.get('location');
        cancelResponseBody(response);

        if (!location) {
          if (timer) {
            clearTimeout(timer);
            timer = undefined;
          }
          return response;
        }

        if (hop >= maxRedirects) {
          throw new Error(`Exceeded maximum redirects (${maxRedirects})`);
        }

        const prevOrigin = new URL(currentUrl).origin;
        const nextUrlObj = new URL(location, currentUrl);
        const nextUrl = nextUrlObj.href;

        if (
          stripSensitiveHeadersOnCrossOrigin &&
          nextUrlObj.origin !== prevOrigin
        ) {
          stripCrossOriginSensitiveHeaders(currentHeaders);
        }

        if (
          (response.status === 301 ||
            response.status === 302 ||
            response.status === 303) &&
          currentMethod !== 'GET' &&
          currentMethod !== 'HEAD'
        ) {
          currentMethod = 'GET';
          currentBody = undefined;
          currentHeaders.delete('content-length');
          currentHeaders.delete('content-type');
        }

        currentUrl = nextUrl;
        continue;
      }

      // 建连与跳转完成：清理建连超时计时器，保留 callerSignal 联动以支持流式取消
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      return response;
    }

    throw new Error(`Exceeded maximum redirects (${maxRedirects})`);
  } catch (error) {
    cleanupAll();
    throw error;
  }
}

/**
 * 流式边读边计字节读取二进制响应，超限立即 cancel 上游流并抛出 ProxyResponseSizeLimitError，
 * 防止无 Content-Length 的 chunked 响应触发服务端 OOM。
 * 返回的 Uint8Array 底层为精确大小的独立 ArrayBuffer。
 */
export async function readResponseBufferWithLimit(
  response: Response,
  maxBytes: number
): Promise<Uint8Array<ArrayBuffer>> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      cancelResponseBody(response);
      throw new ProxyResponseSizeLimitError(maxBytes);
    }
  }

  const body = response.body as unknown;
  if (!body) {
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) {
      throw new ProxyResponseSizeLimitError(maxBytes);
    }
    return new Uint8Array(arrayBuffer);
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new ProxyResponseSizeLimitError(maxBytes);
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // 忽略释放锁错误
      }
    }
  } else if (Symbol.asyncIterator in (body as object)) {
    for await (const rawChunk of body as AsyncIterable<Uint8Array | string>) {
      const chunk =
        typeof rawChunk === 'string'
          ? new TextEncoder().encode(rawChunk)
          : new Uint8Array(
              rawChunk.buffer,
              rawChunk.byteOffset,
              rawChunk.byteLength
            );
      if (chunk.byteLength === 0) continue;

      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        cancelResponseBody(response);
        throw new ProxyResponseSizeLimitError(maxBytes);
      }
      chunks.push(chunk);
    }
  } else {
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) {
      throw new ProxyResponseSizeLimitError(maxBytes);
    }
    return new Uint8Array(arrayBuffer);
  }

  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/**
 * 流式边读边计字节读取 UTF-8 文本响应，超限立即中断并抛出 ProxyResponseSizeLimitError。
 */
export async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number
): Promise<string> {
  const bytes = await readResponseBufferWithLimit(response, maxBytes);
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * 包装支持字节上限保护的透传流：流式转发 chunk，一旦累计字节超出 maxBytes 立即取消上游并报错。
 */
export function createLimitedPassthroughStream(
  bodyStream: ReadableStream<Uint8Array> | null,
  maxBytes: number
): ReadableStream<Uint8Array> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let isCancelled = false;
  let totalBytes = 0;

  const cleanup = () => {
    if (reader) {
      try {
        reader.releaseLock();
      } catch {
        // 忽略释放锁错误
      }
      reader = null;
    }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (!bodyStream) {
        controller.close();
        return;
      }

      reader = bodyStream.getReader();

      function pump() {
        if (isCancelled || !reader) return;
        reader
          .read()
          .then(({ done, value }) => {
            if (isCancelled) return;
            if (done) {
              controller.close();
              cleanup();
              return;
            }
            if (value && value.byteLength > 0) {
              totalBytes += value.byteLength;
              if (totalBytes > maxBytes) {
                const limitError = new ProxyResponseSizeLimitError(maxBytes);
                isCancelled = true;
                const activeReader = reader;
                reader = null;
                void activeReader?.cancel().catch(() => undefined);
                controller.error(limitError);
                return;
              }
              controller.enqueue(value);
            }
            pump();
          })
          .catch((error) => {
            if (!isCancelled) {
              controller.error(error);
              cleanup();
            }
          });
      }

      pump();
    },
    cancel() {
      isCancelled = true;
      const activeReader = reader;
      reader = null;
      if (activeReader) {
        void activeReader.cancel().catch(() => undefined);
      } else if (bodyStream) {
        void bodyStream.cancel().catch(() => undefined);
      }
    },
  });
}
