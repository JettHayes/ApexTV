import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { restoreAISecrets } from '@/lib/admin-config-mask';
import type { AdminConfig } from '@/lib/admin.types';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

type AIConfig = NonNullable<AdminConfig['AIConfig']>;

type FieldRule =
  | { type: 'boolean'; required?: boolean }
  | { type: 'string'; normalizeUrl?: boolean }
  | { type: 'number'; min?: number; minExclusive?: number; max?: number }
  | { type: 'enum'; values: readonly string[] };

const AI_PROVIDERS = ['openai', 'claude', 'custom'] as const;
const WEB_SEARCH_PROVIDERS = ['tavily', 'serper', 'serpapi', 'bing'] as const;
const NEW_PROTOCOLS = ['openai-completions', 'openai-responses', 'claude'] as const;

const AI_CONFIG_SCHEMA: Record<keyof AIConfig, FieldRule> = {
  Enabled: { type: 'boolean', required: true },
  Provider: { type: 'enum', values: AI_PROVIDERS },
  OpenAIApiKey: { type: 'string' },
  OpenAIBaseURL: { type: 'string', normalizeUrl: true },
  OpenAIModel: { type: 'string' },
  ClaudeApiKey: { type: 'string' },
  ClaudeBaseURL: { type: 'string', normalizeUrl: true },
  ClaudeModel: { type: 'string' },
  CustomApiKey: { type: 'string' },
  CustomBaseURL: { type: 'string', normalizeUrl: true },
  CustomModel: { type: 'string' },
  EnableDecisionModel: { type: 'boolean', required: true },
  DecisionProvider: { type: 'enum', values: AI_PROVIDERS },
  DecisionOpenAIApiKey: { type: 'string' },
  DecisionOpenAIBaseURL: { type: 'string', normalizeUrl: true },
  DecisionOpenAIModel: { type: 'string' },
  DecisionClaudeApiKey: { type: 'string' },
  DecisionClaudeModel: { type: 'string' },
  DecisionCustomApiKey: { type: 'string' },
  DecisionCustomBaseURL: { type: 'string', normalizeUrl: true },
  DecisionCustomModel: { type: 'string' },
  EnableWebSearch: { type: 'boolean', required: true },
  WebSearchProvider: { type: 'enum', values: WEB_SEARCH_PROVIDERS },
  TavilyApiKey: { type: 'string' },
  SerperApiKey: { type: 'string' },
  SerpApiKey: { type: 'string' },
  EnableNewMode: { type: 'boolean' },
  NewProtocol: { type: 'enum', values: NEW_PROTOCOLS },
  MaxContext: { type: 'number', minExclusive: 0 },
  CompressThreshold: { type: 'number', min: 0, max: 100 },
  EnableHomepageEntry: { type: 'boolean', required: true },
  EnableVideoCardEntry: { type: 'boolean', required: true },
  EnablePlayPageEntry: { type: 'boolean', required: true },
  EnableAIComments: { type: 'boolean', required: true },
  EnableAICommentsToolMode: { type: 'boolean' },
  Temperature: { type: 'number' },
  MaxTokens: { type: 'number' },
  SystemPrompt: { type: 'string' },
  EnableStreaming: { type: 'boolean' },
  DefaultMessageNoVideo: { type: 'string' },
  DefaultMessageWithVideo: { type: 'string' },
};

function parseAIConfigPayload(body: unknown): AIConfig | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }

  const input = body as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  for (const [key, rule] of Object.entries(AI_CONFIG_SCHEMA) as Array<
    [keyof AIConfig, FieldRule]
  >) {
    const value = input[key];

    if (value === undefined) {
      if (rule.type === 'boolean' && rule.required) {
        return null;
      }
      result[key] =
        rule.type === 'string' && rule.normalizeUrl
          ? normalizeApiBaseUrl(undefined)
          : undefined;
      continue;
    }

    switch (rule.type) {
      case 'boolean':
        if (typeof value !== 'boolean') return null;
        result[key] = value;
        break;
      case 'string':
        if (typeof value !== 'string') return null;
        result[key] = rule.normalizeUrl ? normalizeApiBaseUrl(value) : value;
        break;
      case 'number':
        if (typeof value !== 'number') return null;
        if (rule.minExclusive !== undefined && value <= rule.minExclusive) {
          return null;
        }
        if (rule.min !== undefined && value < rule.min) return null;
        if (rule.max !== undefined && value > rule.max) return null;
        result[key] = value;
        break;
      case 'enum':
        if (typeof value !== 'string' || !rule.values.includes(value)) {
          return null;
        }
        result[key] = value;
        break;
    }
  }

  return result as unknown as AIConfig;
}

export async function POST(request: NextRequest) {
  const owner = requireSiteOwner(request);
  if (typeof owner !== 'string') return owner;

  try {
    const body = await request.json();
    const nextAIConfig = parseAIConfigPayload(body);

    // 参数校验
    if (!nextAIConfig) {
      return NextResponse.json({ error: '参数格式错误' }, { status: 400 });
    }

    const adminConfig = await getConfig({ bypassCache: true });

    // 更新缓存中的AI配置（保留未修改的脱敏密钥）
    adminConfig.AIConfig = restoreAISecrets(nextAIConfig, adminConfig.AIConfig);

    // 写入数据库
    await db.saveAdminConfig(adminConfig);

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store', // 不缓存结果
        },
      }
    );
  } catch (error) {
    reportAppError(error, "更新AI配置失败");
    return NextResponse.json(
      {...{
        error: '更新AI配置失败',
        details: (error as Error).message,
      }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
