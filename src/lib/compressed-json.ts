import zlib from 'zlib';

export const GZIP_JSON_PREFIX = 'gz1:';

/**
 * 将 JSON 数据可选 gzip + base64 编码，带 `gz1:` 前缀以便向后兼容明文 JSON。
 * 小于阈值或压缩后体积未减小时保留明文 JSON。
 */
export function encodeCompressedJson(value: unknown, minBytes = 512): string {
  const raw = JSON.stringify(value);
  if (raw.length < minBytes) return raw;
  try {
    const gz = zlib.gzipSync(Buffer.from(raw, 'utf8'), { level: 6 });
    const encoded = GZIP_JSON_PREFIX + gz.toString('base64');
    return encoded.length < raw.length ? encoded : raw;
  } catch {
    return raw;
  }
}

/**
 * 兼容解码 `gz1:` 压缩串或旧版明文 JSON 字符串。
 */
export function decodeCompressedJson<T>(raw: string): T {
  if (raw.startsWith(GZIP_JSON_PREFIX)) {
    const inflated = zlib
      .gunzipSync(Buffer.from(raw.slice(GZIP_JSON_PREFIX.length), 'base64'))
      .toString('utf8');
    return JSON.parse(inflated) as T;
  }
  return JSON.parse(raw) as T;
}
