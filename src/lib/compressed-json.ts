import { gzip, gzipSync, gunzip, gunzipSync } from 'zlib';
import { promisify } from 'util';

const compress = promisify(gzip);
const decompress = promisify(gunzip);
export const GZIP_JSON_PREFIX = 'gz1:';
const DEFAULT_LIMIT = 16 * 1024 * 1024;

function serialize(value: unknown, limit: number) {
  const text = JSON.stringify(value);
  if (typeof text !== 'string') throw new TypeError('数据不能序列化为 JSON');
  const bytes = Buffer.byteLength(text);
  if (bytes > limit) throw new RangeError('JSON 数据超过容量限制');
  return { text, bytes };
}

function smaller(text: string, bytes: number, zipped: Buffer) {
  const encoded = GZIP_JSON_PREFIX + zipped.toString('base64');
  return encoded.length < bytes ? encoded : text;
}

export function encodeCompressedJson(
  value: unknown,
  minBytes = 512,
  limit = DEFAULT_LIMIT
): string {
  const { text, bytes } = serialize(value, limit);
  if (bytes < minBytes) return text;
  return smaller(text, bytes, gzipSync(text, { level: 6 }));
}

export async function encodeChunk(
  value: unknown,
  limit: number
): Promise<string> {
  const { text, bytes } = serialize(value, limit);
  if (bytes < 512) return text;
  return smaller(text, bytes, await compress(text, { level: 6 }));
}

function payload(raw: string, limit: number) {
  if (Buffer.byteLength(raw) > limit)
    throw new RangeError('存储数据超过容量限制');
  if (!raw.startsWith(GZIP_JSON_PREFIX)) return null;
  const data = raw.slice(GZIP_JSON_PREFIX.length);
  const decoded = Buffer.from(data, 'base64');
  if (!data || decoded.toString('base64') !== data)
    throw new Error('压缩内容无效');
  return decoded;
}

export function decodeCompressedJson<T>(raw: string, limit = DEFAULT_LIMIT): T {
  const data = payload(raw, limit);
  return JSON.parse(
    data ? gunzipSync(data, { maxOutputLength: limit }).toString('utf8') : raw
  );
}

export async function decodeChunk(
  raw: string,
  limit: number
): Promise<unknown> {
  const data = payload(raw, limit);
  return JSON.parse(
    data
      ? (await decompress(data, { maxOutputLength: limit })).toString('utf8')
      : raw
  );
}

// 兼容模式只影响后续写入。切回旧版代码前须完成一次写入并验证实际存储格式。
export function encodeAdminConfig(value: unknown): string {
  const encoded = encodeCompressedJson(
    value,
    process.env.ADMIN_CONFIG_COMPRESSION === 'false' ? Infinity : 512
  );
  // Upstash 的 CAS 请求同时携带旧值和新值，并包含 REST JSON 转义开销。
  if (
    process.env.NEXT_PUBLIC_STORAGE_TYPE === 'upstash' &&
    Buffer.byteLength(JSON.stringify(encoded)) > 4_900_000
  ) {
    throw new RangeError('站点配置超过 Upstash 安全更新容量，请精简后重试');
  }
  return encoded;
}
