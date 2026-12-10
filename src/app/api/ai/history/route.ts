/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { db } from '@/lib/db';
import { hasFeaturePermission } from '@/lib/permissions';

export const runtime = 'nodejs';

const MAX_SESSIONS = 30;
const MAX_MESSAGES_PER_SESSION = 60;
const MAX_MESSAGE_CHARS = 12000;
const MAX_TOOL_RESULT_CHARS = 600;
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

interface StoredToolCall {
  name: string;
  key?: string;
  args?: any;
  result?: string;
  ok?: boolean;
}

interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: StoredToolCall[];
  compressedSummaries?: string[];
}

export interface AIChatSessionMeta {
  id: string;
  title: string;
  contextTitle?: string;
  contextYear?: string;
  preview: string;
  messageCount: number;
  updatedAt: number;
}

export interface AIChatSessionRecord extends AIChatSessionMeta {
  messages: StoredMessage[];
}

function hasServerStorage(): boolean {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE;
  return Boolean(storageType && storageType !== 'localstorage');
}

function indexKey(username: string): string {
  return `ai_chat_index:${encodeURIComponent(username)}`;
}

function sessionKey(username: string, id: string): string {
  return `ai_chat_session:${encodeURIComponent(username)}:${id}`;
}

function sanitizeMessages(raw: unknown): StoredMessage[] {
  if (!Array.isArray(raw)) return [];
  const list: StoredMessage[] = [];
  for (const item of raw.slice(-MAX_MESSAGES_PER_SESSION)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as any).role;
    const content = (item as any).content;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') {
      continue;
    }
    const clean: StoredMessage = {
      role,
      content: content.slice(0, MAX_MESSAGE_CHARS),
    };
    if (Array.isArray((item as any).toolCalls) && (item as any).toolCalls.length > 0) {
      clean.toolCalls = (item as any).toolCalls.slice(0, 12).map((tc: any) => ({
        name: String(tc?.name || '').slice(0, 64),
        ...(tc?.key ? { key: String(tc.key).slice(0, 120) } : {}),
        ...(typeof tc?.ok === 'boolean' ? { ok: tc.ok } : {}),
        ...(typeof tc?.result === 'string'
          ? { result: tc.result.slice(0, MAX_TOOL_RESULT_CHARS) }
          : {}),
      }));
    }
    if (
      Array.isArray((item as any).compressedSummaries) &&
      (item as any).compressedSummaries.length > 0
    ) {
      clean.compressedSummaries = (item as any).compressedSummaries
        .filter((s: unknown) => typeof s === 'string')
        .slice(-4)
        .map((s: string) => s.slice(0, 2000));
    }
    list.push(clean);
  }
  return list;
}

function buildTitle(
  explicitTitle: string | undefined,
  messages: StoredMessage[],
  contextTitle?: string
): string {
  const custom = explicitTitle?.trim();
  if (custom) return custom.slice(0, 40);
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim());
  if (firstUser) {
    const oneLine = firstUser.content.replace(/\s+/g, ' ').trim();
    return oneLine.length > 32 ? `${oneLine.slice(0, 32)}…` : oneLine;
  }
  if (contextTitle?.trim()) return `关于《${contextTitle.trim().slice(0, 26)}》`;
  return '新对话';
}

function buildPreview(messages: StoredMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const text = messages[i]?.content?.replace(/[#*`>\-\s]+/g, ' ').trim();
    if (text) {
      return text.length > 56 ? `${text.slice(0, 56)}…` : text;
    }
  }
  return '';
}

async function readIndex(username: string): Promise<AIChatSessionMeta[]> {
  try {
    const raw = await db.getGlobalValue(indexKey(username));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          SESSION_ID_RE.test(item.id) &&
          typeof item.title === 'string'
      )
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  } catch (error) {
    console.error('读取 AI 历史索引失败:', error);
    return [];
  }
}

async function writeIndex(
  username: string,
  sessions: AIChatSessionMeta[]
): Promise<void> {
  await db.setGlobalValue(indexKey(username), JSON.stringify(sessions));
}

async function authenticate(request: NextRequest) {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return {
      error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  if (!(await hasFeaturePermission(authInfo.username, 'ai_ask'))) {
    return {
      error: NextResponse.json(
        { error: '无权限使用 AI 问片功能' },
        { status: 403 }
      ),
    };
  }
  return { username: authInfo.username };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if ('error' in auth) return auth.error;

    if (!hasServerStorage()) {
      return NextResponse.json({ synced: false, sessions: [] });
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (id) {
      if (!SESSION_ID_RE.test(id)) {
        return NextResponse.json({ error: '无效的会话 ID' }, { status: 400 });
      }
      const raw = await db.getGlobalValue(sessionKey(auth.username, id));
      if (!raw) {
        return NextResponse.json({ synced: true, session: null });
      }
      const session = JSON.parse(raw) as AIChatSessionRecord;
      return NextResponse.json({ synced: true, session });
    }

    const sessions = await readIndex(auth.username);
    return NextResponse.json({ synced: true, sessions });
  } catch (error) {
    console.error('获取 AI 历史对话失败:', error);
    return NextResponse.json(
      { error: '获取历史对话失败' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if ('error' in auth) return auth.error;

    if (!hasServerStorage()) {
      return NextResponse.json({ synced: false });
    }

    const body = await request.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!SESSION_ID_RE.test(id)) {
      return NextResponse.json({ error: '无效的会话 ID' }, { status: 400 });
    }

    const messages = sanitizeMessages(body?.messages);
    const hasUserTurn = messages.some(
      (m) => m.role === 'user' && m.content.trim().length > 0
    );
    if (!hasUserTurn) {
      const sessions = await readIndex(auth.username);
      return NextResponse.json({ synced: true, skipped: true, sessions });
    }

    const contextTitle =
      typeof body?.contextTitle === 'string' && body.contextTitle.trim()
        ? body.contextTitle.trim().slice(0, 80)
        : undefined;
    const contextYear =
      typeof body?.contextYear === 'string' && body.contextYear.trim()
        ? body.contextYear.trim().slice(0, 16)
        : undefined;

    const updatedAt = Date.now();
    const title = buildTitle(
      typeof body?.title === 'string' ? body.title : undefined,
      messages,
      contextTitle
    );
    const meta: AIChatSessionMeta = {
      id,
      title,
      ...(contextTitle ? { contextTitle } : {}),
      ...(contextYear ? { contextYear } : {}),
      preview: buildPreview(messages),
      messageCount: messages.length,
      updatedAt,
    };

    const record: AIChatSessionRecord = {
      ...meta,
      messages,
    };

    await db.setGlobalValue(
      sessionKey(auth.username, id),
      JSON.stringify(record)
    );

    const existing = await readIndex(auth.username);
    const merged = [meta, ...existing.filter((item) => item.id !== id)].sort(
      (a, b) => b.updatedAt - a.updatedAt
    );

    const kept = merged.slice(0, MAX_SESSIONS);
    const evicted = merged.slice(MAX_SESSIONS);

    await writeIndex(auth.username, kept);

    if (evicted.length > 0) {
      await Promise.allSettled(
        evicted.map((item) =>
          db.deleteGlobalValue(sessionKey(auth.username, item.id))
        )
      );
    }

    return NextResponse.json({
      synced: true,
      session: meta,
      sessions: kept,
    });
  } catch (error) {
    console.error('保存 AI 历史对话失败:', error);
    return NextResponse.json(
      { error: '保存历史对话失败' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if ('error' in auth) return auth.error;

    if (!hasServerStorage()) {
      return NextResponse.json({ synced: false, sessions: [] });
    }

    const deleteAll = request.nextUrl.searchParams.get('all') === '1';
    const id = request.nextUrl.searchParams.get('id')?.trim();
    const existing = await readIndex(auth.username);

    if (deleteAll) {
      await Promise.allSettled([
        ...existing.map((item) =>
          db.deleteGlobalValue(sessionKey(auth.username, item.id))
        ),
        db.deleteGlobalValue(indexKey(auth.username)),
      ]);
      return NextResponse.json({ synced: true, sessions: [] });
    }

    if (!id || !SESSION_ID_RE.test(id)) {
      return NextResponse.json({ error: '无效的会话 ID' }, { status: 400 });
    }

    const next = existing.filter((item) => item.id !== id);
    await Promise.allSettled([
      db.deleteGlobalValue(sessionKey(auth.username, id)),
      writeIndex(auth.username, next),
    ]);

    return NextResponse.json({ synced: true, sessions: next });
  } catch (error) {
    console.error('删除 AI 历史对话失败:', error);
    return NextResponse.json(
      { error: '删除历史对话失败' },
      { status: 500 }
    );
  }
}
