/* eslint-disable no-console, @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion */

import { Redis } from '@upstash/redis';

import { UpstashRedisAdapter } from './redis-adapter';
import { BaseRedisStorage } from './redis-base.db';

const DEFAULT_UPSTASH_TIMEOUT_MS =
  process.env.NODE_ENV === 'development' ? 2500 : 8000;
function boundedInteger(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
) {
  const parsed = Number(value);
  return value?.trim() && Number.isSafeInteger(parsed)
    ? Math.min(max, Math.max(min, parsed))
    : fallback;
}
const UPSTASH_TIMEOUT_MS = boundedInteger(
  process.env.UPSTASH_TIMEOUT_MS,
  DEFAULT_UPSTASH_TIMEOUT_MS,
  1000,
  60000
);
const UPSTASH_MAX_RETRIES = boundedInteger(
  process.env.UPSTASH_MAX_RETRIES,
  process.env.NODE_ENV === 'development' ? 1 : 3,
  1,
  5
);

function createUpstashAbortSignal() {
  return AbortSignal.timeout(UPSTASH_TIMEOUT_MS);
}

// 添加Upstash Redis操作重试包装器
async function withRetry<T>(
  operation: () => Promise<T>,
  maxRetries = UPSTASH_MAX_RETRIES
): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await operation();
    } catch (err: any) {
      const isLastAttempt = i === maxRetries - 1;
      const isConnectionError =
        err.message?.includes('Connection') ||
        err.message?.includes('ECONNREFUSED') ||
        err.message?.includes('ENOTFOUND') ||
        err.name === 'AbortError' ||
        err.name === 'TimeoutError' ||
        err.message?.includes('Aborted') ||
        err.message?.includes('Timeout') ||
        err.code === 'ECONNRESET' ||
        err.code === 'EPIPE';

      if (isConnectionError && !isLastAttempt) {
        console.log(
          `Upstash Redis operation failed, retrying... (${i + 1}/${maxRetries})`
        );
        console.error('Error:', err.message);

        // 等待一段时间后重试
        await new Promise((resolve) => setTimeout(resolve, 1000 * (i + 1)));
        continue;
      }

      throw err;
    }
  }

  throw new Error('Max retries exceeded');
}

export class UpstashRedisStorage extends BaseRedisStorage {
  constructor() {
    const client = getUpstashRedisClient();
    const adapter = new UpstashRedisAdapter(
      client,
      getUpstashRedisClient(true)
    );
    super(adapter, withRetry);
  }
}

// 单例 Upstash Redis 客户端
function getUpstashRedisClient(raw = false): Redis {
  const globalKey = Symbol.for(
    raw ? '__APEXTV_UPSTASH_RAW_CLIENT__' : '__APEXTV_UPSTASH_REDIS_CLIENT__'
  );
  let client: Redis | undefined = (global as any)[globalKey];

  if (!client) {
    const upstashUrl = process.env.UPSTASH_URL;
    const upstashToken = process.env.UPSTASH_TOKEN;

    if (!upstashUrl || !upstashToken) {
      throw new Error(
        'UPSTASH_URL and UPSTASH_TOKEN env variables must be set'
      );
    }

    // 创建 Upstash Redis 客户端
    client = new Redis({
      url: upstashUrl,
      token: upstashToken,
      automaticDeserialization: !raw,
      signal: createUpstashAbortSignal,
      // 仅由外层处理瞬时连接错误，避免 SDK 与应用重试相乘。
      retry: { retries: 0 },
    });

    console.log('Upstash Redis client created successfully');

    (global as any)[globalKey] = client;
  }

  return client;
}
