import { NextRequest, NextResponse } from 'next/server';

import type { AdminConfig, EmbySourceConfig } from '@/lib/admin.types';
import { appErrorPayload } from '@/lib/app-error';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import {
  ProxyResponseSizeLimitError,
  readResponseTextWithLimit,
} from '@/lib/server/ssrf';

import { requireSiteOwner } from '@/app/api/admin/_owner';

export const runtime = 'nodejs';

const MAX_EMBY_IMPORT_BODY_BYTES = 1 * 1024 * 1024;
const MAX_EMBY_SOURCES = 100;

type LegacyEmbyConfig = Omit<NonNullable<AdminConfig['EmbyConfig']>, 'Sources'>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function sanitizeEmbySource(raw: unknown): EmbySourceConfig | null {
  if (!isPlainObject(raw)) return null;

  if (
    typeof raw.key !== 'string' ||
    !raw.key.trim() ||
    typeof raw.name !== 'string' ||
    !raw.name.trim() ||
    typeof raw.ServerURL !== 'string'
  ) {
    return null;
  }

  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') {
    return null;
  }

  const source: EmbySourceConfig = {
    key: raw.key.trim(),
    name: raw.name.trim(),
    enabled: raw.enabled ?? false,
    ServerURL: raw.ServerURL,
  };

  const optionalStringKeys = [
    'ApiKey',
    'Username',
    'Password',
    'UserId',
    'AuthToken',
    'customUserAgent',
    'embyAuthorizationHeader',
  ] as const;
  for (const field of optionalStringKeys) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== 'string') return null;
      source[field] = val;
    }
  }

  const optionalBooleanKeys = [
    'isDefault',
    'removeEmbyPrefix',
    'appendMediaSourceId',
    'transcodeMp4',
    'proxyPlay',
  ] as const;
  for (const field of optionalBooleanKeys) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== 'boolean') return null;
      source[field] = val;
    }
  }

  const optionalNumberKeys = ['LastSyncTime', 'ItemCount'] as const;
  for (const field of optionalNumberKeys) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== 'number' || !Number.isFinite(val)) return null;
      source[field] = val;
    }
  }

  if (raw.Libraries !== undefined) {
    if (!isStringArray(raw.Libraries)) return null;
    source.Libraries = [...raw.Libraries];
  }

  return source;
}

function sanitizeLegacyEmbyConfig(raw: Record<string, unknown>): LegacyEmbyConfig | null {
  const result: LegacyEmbyConfig = {};
  let fieldCount = 0;

  if (raw.Enabled !== undefined) {
    if (typeof raw.Enabled !== 'boolean') return null;
    result.Enabled = raw.Enabled;
    fieldCount++;
  }

  const stringKeys = [
    'ServerURL',
    'ApiKey',
    'Username',
    'Password',
    'UserId',
    'AuthToken',
    'embyAuthorizationHeader',
  ] as const;
  for (const field of stringKeys) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== 'string') return null;
      result[field] = val;
      fieldCount++;
    }
  }

  const numberKeys = ['LastSyncTime', 'ItemCount'] as const;
  for (const field of numberKeys) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== 'number' || !Number.isFinite(val)) return null;
      result[field] = val;
      fieldCount++;
    }
  }

  if (raw.Libraries !== undefined) {
    if (!isStringArray(raw.Libraries)) return null;
    result.Libraries = [...raw.Libraries];
    fieldCount++;
  }

  return fieldCount > 0 ? result : null;
}

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request, {
    checkLocalStorageFirst: true,
    unauthorizedError: 'Unauthorized',
    forbiddenError: '权限不足，仅站长可用',
    forbiddenStatus: 403,
  });
  if (typeof owner !== 'string') return owner;

  try {
    let body: unknown;
    try {
      const rawBody = await readResponseTextWithLimit(
        request as unknown as Response,
        MAX_EMBY_IMPORT_BODY_BYTES
      );
      body = JSON.parse(rawBody);
    } catch (error) {
      if (error instanceof ProxyResponseSizeLimitError) {
        return NextResponse.json(
          { error: '导入请求体过大，最大支持 1MB' },
          { status: 413 }
        );
      }
      return NextResponse.json(
        { error: '导入请求格式错误，请检查 JSON 语法' },
        { status: 400 }
      );
    }

    if (!isPlainObject(body) || !isPlainObject(body.data)) {
      return NextResponse.json({ error: '缺少或无效的导入数据' }, { status: 400 });
    }

    const { data } = body;
    const adminConfig = await getConfig({ bypassCache: true });

    // 追加和覆盖：合并Sources数组
    if (data.Sources !== undefined) {
      if (!Array.isArray(data.Sources)) {
        return NextResponse.json(
          { error: 'Sources 必须为数组' },
          { status: 400 }
        );
      }
      if (data.Sources.length > MAX_EMBY_SOURCES) {
        return NextResponse.json(
          { error: `Sources 数量超过上限（最多 ${MAX_EMBY_SOURCES} 条）` },
          { status: 400 }
        );
      }

      const sanitizedSources: EmbySourceConfig[] = [];
      for (const rawSource of data.Sources) {
        const sanitized = sanitizeEmbySource(rawSource);
        if (!sanitized) {
          return NextResponse.json(
            { error: 'Sources 包含非法条目或无效字段' },
            { status: 400 }
          );
        }
        sanitizedSources.push(sanitized);
      }

      const existingSources = adminConfig.EmbyConfig?.Sources || [];

      // 覆盖已存在的，追加新的
      const mergedSources = [...existingSources];
      for (const importSource of sanitizedSources) {
        const existingIndex = mergedSources.findIndex(
          (s) => s.key === importSource.key
        );
        if (existingIndex >= 0) {
          mergedSources[existingIndex] = importSource;
        } else {
          mergedSources.push(importSource);
        }
      }

      if (mergedSources.length > MAX_EMBY_SOURCES) {
        return NextResponse.json(
          { error: `合并后 Emby 源数量超过上限（最多 ${MAX_EMBY_SOURCES} 条）` },
          { status: 400 }
        );
      }

      adminConfig.EmbyConfig = {
        ...adminConfig.EmbyConfig,
        Sources: mergedSources,
      };
    } else {
      // 旧格式：按白名单字段过滤后合并
      const sanitizedLegacy = sanitizeLegacyEmbyConfig(data);
      if (!sanitizedLegacy) {
        return NextResponse.json(
          { error: '导入数据包含非法字段或缺少有效配置' },
          { status: 400 }
        );
      }
      adminConfig.EmbyConfig = {
        ...adminConfig.EmbyConfig,
        ...sanitizedLegacy,
      };
    }

    await db.saveAdminConfig(adminConfig);

    // 更新内存缓存

    return NextResponse.json({
      success: true,
      message: '导入成功',
    });
  } catch (error) {
    return NextResponse.json(
      {
        ...appErrorPayload(error, '后台配置服务', 500),
        error: '导入失败',
      },
      { status: 500 }
    );
  }
}
