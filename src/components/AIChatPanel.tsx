'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { Bot, ChevronDown, Cloud, History, Loader2, Maximize2, MessageSquare, Minimize2, Plus, RefreshCw, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';

import { useOverlayViewport } from '@/hooks/useOverlayViewport';
import { VideoContext } from '@/lib/ai-orchestrator';
import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { F1_DUR, F1_EASE, smoothScrollBehavior } from '@/lib/motion';

import {
  AnimatedCheckIcon,
  AnimatedCopyCheckIcon,
  AnimatedSparklesIcon,
} from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
  retryMessage?: string;
  /** 本回合执行过的工具调用（含参数与返回结果），随 history 回喂服务端 */
  toolCalls?: Array<{
    name: string;
    key?: string;
    args?: any;
    result?: string;
    ok?: boolean;
  }>;
  /** 较早对话被压缩后写回的摘要正文；存在时替换 toolCalls 随 history 回喂（避免下次请求上下文重新膨胀） */
  compressedSummaries?: string[];
}

/** 工具链中的一个工具调用 */
interface ToolChainItem {
  name: string;
  status: 'running' | 'done' | 'failed';
  key?: string;
  args?: any;
  result?: string;
  ok?: boolean;
}

interface AIChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  context?: VideoContext;
  welcomeMessage?: string;
  onStreamingChange?: (isStreaming: boolean) => void;
  useDrawer?: boolean;
  drawerWidth?: string;
  embedded?: boolean;
}

interface HistorySessionMeta {
  id: string;
  title: string;
  contextTitle?: string;
  contextYear?: string;
  preview: string;
  messageCount: number;
  updatedAt: number;
}

interface HistorySessionRecord extends HistorySessionMeta {
  messages: ChatMessage[];
}

const LOCAL_HISTORY_KEY = 'apextv_ai_history_v1';
const MAX_LOCAL_SESSIONS = 30;

const createSessionId = () =>
  `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const formatHistoryTime = (ts: number): string => {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}-${dd}`;
};

const readLocalHistory = (): HistorySessionRecord[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeLocalHistory = (records: HistorySessionRecord[]) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_HISTORY_KEY,
      JSON.stringify(records.slice(0, MAX_LOCAL_SESSIONS))
    );
  } catch {
    // 忽略本地存储空间受限
  }
};

const toSessionMeta = (record: HistorySessionRecord): HistorySessionMeta => ({
  id: record.id,
  title: record.title,
  ...(record.contextTitle ? { contextTitle: record.contextTitle } : {}),
  ...(record.contextYear ? { contextYear: record.contextYear } : {}),
  preview: record.preview,
  messageCount: record.messageCount,
  updatedAt: record.updatedAt,
});

type MarkdownSegment =
  | { type: 'markdown'; content: string }
  | {
      type: 'table';
      header: string[];
      align: Array<'left' | 'center' | 'right' | undefined>;
      rows: string[][];
    };

const splitMarkdownTableRow = (line: string): string[] => {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';

  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (char === '|' && trimmed[i - 1] !== '\\') {
      cells.push(current.replace(/\\\|/g, '|').trim());
      current = '';
    } else {
      current += char;
    }
  }

  cells.push(current.replace(/\\\|/g, '|').trim());
  return cells;
};

const getTableAlign = (cell: string): 'left' | 'center' | 'right' | undefined => {
  const trimmed = cell.trim();
  if (!/^:?-{3,}:?$/.test(trimmed)) return undefined;
  if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center';
  if (trimmed.endsWith(':')) return 'right';
  return 'left';
};

const isTableDelimiterRow = (line: string): boolean => {
  const cells = splitMarkdownTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
};

const normalizeTableRow = (cells: string[], length: number): string[] => {
  if (cells.length === length) return cells;
  if (cells.length > length) return cells.slice(0, length);
  return [...cells, ...Array.from({ length: length - cells.length }, () => '')];
};

const splitMarkdownByTables = (content: string): MarkdownSegment[] => {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const segments: MarkdownSegment[] = [];
  const markdownBuffer: string[] = [];
  let inFence = false;
  let i = 0;

  const flushMarkdown = () => {
    const markdown = markdownBuffer.join('\n');
    if (markdown.trim()) {
      segments.push({ type: 'markdown', content: markdown });
    }
    markdownBuffer.length = 0;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      markdownBuffer.push(line);
      i++;
      continue;
    }

    if (
      !inFence &&
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableDelimiterRow(lines[i + 1])
    ) {
      const header = splitMarkdownTableRow(line);
      const delimiter = splitMarkdownTableRow(lines[i + 1]);

      if (header.length === delimiter.length) {
        flushMarkdown();

        const rows: string[][] = [];
        i += 2;

        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(normalizeTableRow(splitMarkdownTableRow(lines[i]), header.length));
          i++;
        }

        segments.push({
          type: 'table',
          header,
          align: delimiter.map(getTableAlign),
          rows,
        });
        continue;
      }
    }

    markdownBuffer.push(line);
    i++;
  }

  flushMarkdown();
  return segments;
};

const transformStrikethrough = (line: string): string => {
  return line;
};

const transformTaskList = (line: string): string => {
  return line.replace(/^(\s*[-*+]\s+)\[(x|X| )\]\s+/g, (_match, prefix: string, checked: string) => {
    return `${prefix}${checked.trim() ? '☑' : '☐'} `;
  });
};

const transformBareLinks = (line: string): string => {
  return line.replace(/(https?:\/\/[^\s<>()]+|www\.[^\s<>()]+)/g, (match, _url: string, offset: number, source: string) => {
    const before = source.slice(Math.max(0, offset - 2), offset);
    const previousChar = source[offset - 1];
    const lastOpenBracket = source.lastIndexOf('[', offset);
    const lastCloseBracket = source.lastIndexOf(']', offset);
    const nextCloseBracket = source.indexOf(']', offset + match.length);
    const nextOpenParen = nextCloseBracket >= 0 ? source.slice(nextCloseBracket, nextCloseBracket + 2) : '';

    // 已经是 Markdown 链接目标或链接文本时不重复转换。
    if (before === '](' || previousChar === '<' || (lastOpenBracket > lastCloseBracket && nextOpenParen === '](')) {
      return match;
    }

    const trailing = match.match(/[.,!?;:，。！？；：]+$/)?.[0] || '';
    const cleanUrl = trailing ? match.slice(0, -trailing.length) : match;
    const href = cleanUrl.startsWith('www.') ? `https://${cleanUrl}` : cleanUrl;

    return `[${cleanUrl}](${href})${trailing}`;
  });
};

const isBlockBoundaryLine = (line: string): boolean => {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s?|```|~~~|([-*_])\s*\1\s*\1)/.test(trimmed);
};

const transformLightweightGfm = (content: string): string => {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  let inFence = false;

  return lines.map((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return line;
    }

    if (inFence) return line;

    const transformed = transformBareLinks(transformStrikethrough(transformTaskList(line)));
    const nextLine = lines[index + 1];
    // 兼容旧版纯文本与 Markdown 单换行：连续正文行保留软换行，不影响段落空行、列表、标题与引用
    if (
      transformed.trim() &&
      nextLine !== undefined &&
      !isBlockBoundaryLine(transformed) &&
      !isBlockBoundaryLine(nextLine) &&
      !transformed.endsWith('  ')
    ) {
      return `${transformed}  `;
    }
    return transformed;
  }).join('\n');
};

const renderStrikethroughNodes = (children: React.ReactNode): React.ReactNode => {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string') {
      const parts: React.ReactNode[] = [];
      const regex = /~~([^~\n]+)~~/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = regex.exec(child)) !== null) {
        if (match.index > lastIndex) {
          parts.push(child.slice(lastIndex, match.index));
        }

        parts.push(<del key={`${match.index}-${match[1]}`}>{match[1]}</del>);
        lastIndex = match.index + match[0].length;
      }

      if (lastIndex < child.length) {
        parts.push(child.slice(lastIndex));
      }

      return parts.length > 0 ? parts : child;
    }

    if (React.isValidElement(child) && (child as any).props?.children) {
      return React.cloneElement(child as any, {
        children: renderStrikethroughNodes((child as any).props.children),
      });
    }

    return child;
  });
};

export default function AIChatPanel({
  isOpen,
  onClose,
  context,
  welcomeMessage = '你好！我是ApexTV的AI影视助手，有什么可以帮你的吗？',
  onStreamingChange,
  useDrawer = false,
  drawerWidth = 'w-full md:w-[min(420px,50vw)]',
  embedded = false,
}: AIChatPanelProps) {
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();

  // 使用 useMemo 稳定 storage key，只在实际内容变化时才改变
  const storageKey = useMemo(() => {
    if (context?.title) {
      return `ai-chat-${context.title}-${context.year || ''}-${context.type || ''}`;
    }
    return 'ai-chat-general';
  }, [context?.title, context?.year, context?.type]);

  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: welcomeMessage },
  ]);
  const [animatedFromIndex, setAnimatedFromIndex] = useState<number>(Number.MAX_SAFE_INTEGER);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [historySessions, setHistorySessions] = useState<HistorySessionMeta[]>([]);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [historySynced, setHistorySynced] = useState<boolean | null>(null);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [sessionLoadingId, setSessionLoadingId] = useState<string | null>(null);
  const historyInitializedRef = useRef(false);
  const [input, setInput] = useState('');
  const [suggestionOffset, setSuggestionOffset] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showSuggestionsInChat, setShowSuggestionsInChat] = useState(false);
  const [copiedContent, setCopiedContent] = useState('');
  const [copyError, setCopyError] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [currentUsername, setCurrentUsername] = useState('用户');
  // 工具链：每个工具调用一行，记录工具名、关键参数、状态（独立于消息，不写入 sessionStorage）
  const [toolChain, setToolChain] = useState<ToolChainItem[]>([]);
  // 工具链实时镜像，供流式结束固化到消息时读取最新状态（setState 是异步的）
  const toolChainRef = useRef<ToolChainItem[]>([]);
  const conversationRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLElement>(null);
  const followLatestRef = useRef(true);
  const viewportRef = useOverlayViewport(isOpen && !embedded);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevStorageKeyRef = useRef<string>(storageKey);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(false);
  /** 本次请求服务端上下文压缩产生的摘要，流式结束后随本消息固化回喂 */
  const compressionSummariesRef = useRef<string[]>([]);

  // 工具名称 → 展示文案
  const TOOL_LABELS: Record<string, string> = {
    get_current_time: '获取当前时间',
    web_search: '联网搜索',
    fetch_page: '抓取网页',
    douban_lookup: '豆瓣数据',
    tmdb_lookup: 'TMDB 数据',
    get_user_favorites: '读取收藏',
    get_user_recent: '最近观看',
  };

  // 工具名称 → 关键参数提取（用于工具链展示）
  const TOOL_KEY_EXTRACTORS: Record<string, (args: any) => string | undefined> = {
    web_search: (a) => a?.query,
    fetch_page: (a) => a?.url,
    douban_lookup: (a) => a?.query || (a?.id ? `ID:${a.id}` : undefined),
    tmdb_lookup: (a) =>
      a?.trending ? '热榜' : a?.query || (a?.id ? `ID:${a.id}` : undefined),
  };

  // 工具链：追加一个进行中的工具调用
  const pushToolChain = (name: string, args?: any) => {
    const extractor = TOOL_KEY_EXTRACTORS[name];
    const key = extractor ? extractor(args) : undefined;
    const item: ToolChainItem = { name, status: 'running', key, args };
    toolChainRef.current = [...toolChainRef.current, item];
    setToolChain(toolChainRef.current);
  };

  // 工具链：将某个进行中的工具标记为完成
  const finishToolChain = (name: string, done?: { result?: string; ok?: boolean }) => {
    toolChainRef.current = toolChainRef.current.map((item) =>
      item.name === name && item.status === 'running'
        ? {
            ...item,
            status: done && done.ok === false ? 'failed' : 'done',
            ...(done && { result: done.result, ok: done.ok }),
          }
        : item
    );
    setToolChain(toolChainRef.current);
  };

  // 工具链：全部重置（新请求 / 上下文切换 / 清空）
  const clearToolChain = () => {
    toolChainRef.current = [];
    setToolChain([]);
  };

  // 工具链渲染：显示每个工具调用的状态与关键参数（live=流式中，显示 spinner；否则显示完成状态）
  const renderToolChain = (items: ToolChainItem[], live: boolean) => {
    if (!items.length) return null;
    return (
      <div className='w-full space-y-1.5'>
        {items.map((item, i) => {
          const label = TOOL_LABELS[item.name] || item.name;
          // 持久化链没有 status，按 ok 推导；live 链自带 status
          const status = item.status || (item.ok === false ? 'failed' : 'done');
          const keyText =
            item.key && item.key.length > 60
              ? `${item.key.slice(0, 60)}...`
              : item.key;
          return (
            <div
              key={i}
              className='flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300'
            >
              {live && status === 'running' ? (
                <Loader2 size={14} className='animate-spin text-apex-accent-on-soft' />
              ) : status === 'failed' ? (
                <span className='text-red-500'>✕</span>
              ) : (
                <AnimatedCheckIcon size={14} className='shrink-0 text-green-500' />
              )}
              <span className='flex-1 whitespace-nowrap'>{label}</span>
              {keyText && (
                <span className='max-w-[60%] truncate text-xs text-gray-400 dark:text-gray-500'>
                  {keyText}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // 将《》包裹的影视名称转换为安全站内链接（跳过已有链接与行内代码，兼容含特殊字符的片名）
  const convertTitleToLink = (content: string): string => {
    return content.replace(/(`[^`\n]*`|\[[^\]]*\]\([^)]*\))|《([^》\n]+)》/g, (match, protectedChunk: string | undefined, title: string | undefined) => {
      if (protectedChunk || !title) return match;
      const rawTitle = title.replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1');
      const encodedTitle = encodeURIComponent(rawTitle)
        .replace(/\(/g, '%28')
        .replace(/\)/g, '%29');
      return `[《${title}》](/play?title=${encodedTitle})`;
    });
  };

  const isSafeHref = (href?: string): boolean => {
    if (!href) return false;
    const trimmed = href.trim();
    if (!trimmed) return false;
    // 允许站内相对路径，但禁止协议相对路径 //evil.com
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
    } catch {
      return false;
    }
  };

  const markdownComponents = useMemo(() => ({
    del: ({ children }: any) => <del>{children}</del>,
    p: ({ children }: any) => <p>{renderStrikethroughNodes(children)}</p>,
    li: ({ children }: any) => <li>{renderStrikethroughNodes(children)}</li>,
    h1: ({ children }: any) => <h1>{renderStrikethroughNodes(children)}</h1>,
    h2: ({ children }: any) => <h2>{renderStrikethroughNodes(children)}</h2>,
    h3: ({ children }: any) => <h3>{renderStrikethroughNodes(children)}</h3>,
    h4: ({ children }: any) => <h4>{renderStrikethroughNodes(children)}</h4>,
    h5: ({ children }: any) => <h5>{renderStrikethroughNodes(children)}</h5>,
    h6: ({ children }: any) => <h6>{renderStrikethroughNodes(children)}</h6>,
    a: ({ href, children, ...props }: any) => {
      // 严格校验链接协议，拒绝 javascript: / data: 等潜在 XSS 链接
      if (!isSafeHref(href)) {
        return <span>{children}</span>;
      }
      const safeHref = href.trim();
      // 如果是内部链接（以 / 开头），使用 Next.js Link
      if (safeHref.startsWith('/')) {
        // 如果当前在 /play 页面且链接也是 /play，不做处理（返回纯文本）
        if (pathname === '/play' && safeHref.startsWith('/play')) {
          return <span>{children}</span>;
        }
        return (
          <Link href={safeHref} {...props}>
            {children}
          </Link>
        );
      }
      // 外部链接使用普通 a 标签
      return <a href={safeHref} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>;
    },
  }), [pathname]);

  const inlineMarkdownComponents = useMemo(() => ({
    ...markdownComponents,
    p: ({ children }: any) => <span>{renderStrikethroughNodes(children)}</span>,
  }), [markdownComponents]);

  const renderAssistantContent = (content: string) => {
    return splitMarkdownByTables(content).map((segment, segmentIndex) => {
      if (segment.type === 'markdown') {
        return (
          <ReactMarkdown key={segmentIndex} components={markdownComponents}>
            {transformLightweightGfm(convertTitleToLink(segment.content))}
          </ReactMarkdown>
        );
      }

      return (
        <div key={segmentIndex} className='f1-ai-table-wrap not-prose'>
          <div className='f1-ai-table-scroll'>
            <table className='f1-ai-table'>
              <thead>
                <tr>
                  {segment.header.map((cell, cellIndex) => (
                    <th
                      key={cellIndex}
                      style={{ textAlign: segment.align[cellIndex] }}
                    >
                      <ReactMarkdown components={inlineMarkdownComponents}>
                        {transformLightweightGfm(convertTitleToLink(cell))}
                      </ReactMarkdown>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {segment.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td
                        key={cellIndex}
                        style={{ textAlign: segment.align[cellIndex] }}
                      >
                        <ReactMarkdown components={inlineMarkdownComponents}>
                          {transformLightweightGfm(convertTitleToLink(cell))}
                        </ReactMarkdown>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    });
  };

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const frame = window.requestAnimationFrame(() => {
      const conversation = conversationRef.current;
      if (conversation && followLatestRef.current) {
        conversation.scrollTo({ top: conversation.scrollHeight, behavior: isStreaming ? 'auto' : smoothScrollBehavior() });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages, toolChain, isStreaming, isOpen, embedded]);

  useEffect(() => {
    if ((!isOpen && !embedded) || typeof ResizeObserver === 'undefined') return;
    const conversation = conversationRef.current;
    const composer = composerRef.current;
    if (!conversation || !composer) return;
    const observer = new ResizeObserver(() => {
      if (followLatestRef.current) conversation.scrollTop = conversation.scrollHeight;
    });
    observer.observe(conversation);
    observer.observe(composer);
    return () => observer.disconnect();
  }, [isOpen, embedded]);

  useEffect(() => {
    const authInfo = getAuthInfoFromBrowserCookie();
    setCurrentUsername(authInfo?.username || '用户');
  }, []);

  const userAvatarText = currentUsername.trim().charAt(0).toUpperCase() || '用';

  // 从sessionStorage加载消息记录
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 如果已经加载过当前 storageKey，跳过
    if (hasLoadedRef.current) return;

    const savedMessages = sessionStorage.getItem(storageKey);

    if (savedMessages) {
      try {
        const parsed = JSON.parse(savedMessages);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAnimatedFromIndex(Number.MAX_SAFE_INTEGER);
          setMessages(parsed);
        }
      } catch (error) {
        reportAppError(error, "加载聊天记录失败");
      }
    }

    // 标记为已加载
    hasLoadedRef.current = true;
  }, [storageKey]); // 当 storageKey 变化时重新加载

  // 保存消息记录到sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages));
    } catch (error) {
      reportAppError(error, "保存聊天记录失败");
    }
  }, [messages, storageKey]); // 消息变化时保存

  // 检测VideoContext变化，清除旧的聊天记录
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (prevStorageKeyRef.current !== storageKey) {
      // 上下文变化了，取消正在进行的请求
      if (abortControllerRef.current) {
        console.log('视频上下文变化，取消正在进行的AI请求');
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        setIsStreaming(false);
      }

      // 清除消息并重置为欢迎消息
      console.log('视频上下文变化，清除聊天记录');
      clearToolChain();
      setSessionId(createSessionId());
      setAnimatedFromIndex(Number.MAX_SAFE_INTEGER);
      setMessages([{ role: 'assistant', content: welcomeMessage }]);

      // 重置加载标记，允许加载新视频的聊天记录
      hasLoadedRef.current = false;

      prevStorageKeyRef.current = storageKey;
    }
  }, [storageKey, welcomeMessage]); // 监听 storageKey 变化

  // 后台异步加载自定义默认欢迎语（支持 Markdown）后，若当前尚无用户提问则同步更新首条欢迎消息
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0]?.role === 'assistant' && prev[0].content !== welcomeMessage) {
        return [{ role: 'assistant', content: welcomeMessage }];
      }
      return prev;
    });
  }, [welcomeMessage]);

  // 拉取云端（Upstash/DB）或本地历史会话索引
  const loadHistoryIndex = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch('/api/ai/history', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.synced) {
          const list: HistorySessionMeta[] = Array.isArray(data.sessions) ? data.sessions : [];
          setHistorySynced(true);
          setHistorySessions(list);
          historyInitializedRef.current = true;
          return;
        }
      }
      // 退回本地 localStorage
      const localList = readLocalHistory().map(toSessionMeta);
      setHistorySynced(false);
      setHistorySessions(localList);
      historyInitializedRef.current = true;
    } catch {
      const localList = readLocalHistory().map(toSessionMeta);
      setHistorySynced(false);
      setHistorySessions(localList);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    void loadHistoryIndex();
  }, [isOpen, embedded, loadHistoryIndex]);

  // 每轮回复完成后同步保存当前会话（流式过程中不写库，保护 Upstash 额度）
  const persistSession = useCallback(
    async (targetId: string, nextMessages: ChatMessage[]) => {
      const cleanMessages = nextMessages.filter(
        (m) => !m.error && typeof m.content === 'string' && m.content.trim().length > 0
      );
      const firstUser = cleanMessages.find((m) => m.role === 'user');
      if (!firstUser) return;

      const saveLocally = () => {
        const oneLine = firstUser.content.replace(/\s+/g, ' ').trim();
        const title = oneLine.length > 32 ? `${oneLine.slice(0, 32)}…` : oneLine;
        const lastText =
          cleanMessages[cleanMessages.length - 1]?.content
            ?.replace(/[#*`>\-\s]+/g, ' ')
            .trim() || '';
        const preview = lastText.length > 56 ? `${lastText.slice(0, 56)}…` : lastText;
        const record: HistorySessionRecord = {
          id: targetId,
          title,
          ...(context?.title ? { contextTitle: context.title } : {}),
          ...(context?.year ? { contextYear: context.year } : {}),
          preview,
          messageCount: cleanMessages.length,
          updatedAt: Date.now(),
          messages: cleanMessages.slice(-60),
        };
        const existing = readLocalHistory().filter((item) => item.id !== targetId);
        const merged = [record, ...existing].slice(0, MAX_LOCAL_SESSIONS);
        writeLocalHistory(merged);
        setHistorySessions(merged.map(toSessionMeta));
      };

      if (historySynced === false) {
        saveLocally();
        return;
      }

      try {
        const res = await fetch('/api/ai/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: targetId,
            contextTitle: context?.title,
            contextYear: context?.year,
            messages: cleanMessages,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.synced) {
            setHistorySynced(true);
            if (Array.isArray(data.sessions)) {
              setHistorySessions(data.sessions);
            }
            return;
          }
        }
        setHistorySynced(false);
        saveLocally();
      } catch {
        setHistorySynced(false);
        saveLocally();
      }
    },
    [context?.title, context?.year, historySynced]
  );

  // 新建对话（保留旧对话在历史中）
  const handleNewSession = () => {
    if (isStreaming) return;
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(storageKey);
    }
    setSessionId(createSessionId());
    setCopiedContent('');
    setCopyError('');
    setShowSuggestionsInChat(false);
    clearToolChain();
    setAnimatedFromIndex(Number.MAX_SAFE_INTEGER);
    setMessages([{ role: 'assistant', content: welcomeMessage }]);
    setHistoryOpen(false);
    inputRef.current?.focus();
  };

  // 切换到指定历史对话
  const handleSelectSession = async (meta: HistorySessionMeta) => {
    if (isStreaming) return;
    if (meta.id === sessionId) {
      setHistoryOpen(false);
      return;
    }

    setSessionLoadingId(meta.id);
    try {
      let loadedMessages: ChatMessage[] | null = null;
      if (historySynced) {
        const res = await fetch(
          `/api/ai/history?id=${encodeURIComponent(meta.id)}`,
          { cache: 'no-store' }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.session?.messages)) {
            loadedMessages = data.session.messages;
          }
        }
      } else {
        const found = readLocalHistory().find((item) => item.id === meta.id);
        if (found?.messages) loadedMessages = found.messages;
      }

      if (loadedMessages && loadedMessages.length > 0) {
        clearToolChain();
        setCopiedContent('');
        setCopyError('');
        setShowSuggestionsInChat(false);
        setSessionId(meta.id);
        setAnimatedFromIndex(Number.MAX_SAFE_INTEGER);
        setMessages(loadedMessages);
        followLatestRef.current = true;
        setHistoryOpen(false);
      }
    } catch (error) {
      reportAppError(error, '加载历史对话失败');
    } finally {
      setSessionLoadingId(null);
    }
  };

  // 删除单条历史对话
  const handleDeleteSession = async (
    targetId: string,
    event: React.MouseEvent
  ) => {
    event.stopPropagation();
    if (isStreaming) return;

    if (historySynced) {
      try {
        const res = await fetch(
          `/api/ai/history?id=${encodeURIComponent(targetId)}`,
          { method: 'DELETE' }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.sessions)) {
            setHistorySessions(data.sessions);
          } else {
            setHistorySessions((prev) => prev.filter((item) => item.id !== targetId));
          }
        }
      } catch (error) {
        reportAppError(error, '删除历史对话失败');
      }
    } else {
      const next = readLocalHistory().filter((item) => item.id !== targetId);
      writeLocalHistory(next);
      setHistorySessions(next.map(toSessionMeta));
    }

    if (targetId === sessionId) {
      setSessionId(createSessionId());
      setShowSuggestionsInChat(false);
      clearToolChain();
      setAnimatedFromIndex(Number.MAX_SAFE_INTEGER);
      setMessages([{ role: 'assistant', content: welcomeMessage }]);
    }
  };

  // 通知父组件 streaming 状态变化
  useEffect(() => {
    onStreamingChange?.(isStreaming);
  }, [isStreaming, onStreamingChange]);

  // 历史侧栏收起时主动移除内部焦点，避免 aria-hidden="true" 无障碍警告
  useEffect(() => {
    if (historyOpen || typeof document === 'undefined') return;
    const active = document.activeElement as HTMLElement | null;
    if (active && active.closest('.f1-ai-history')) {
      active.blur();
    }
  }, [historyOpen]);

  useEffect(() => {
    if (!isOpen || embedded) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const panel = panelRef.current;
      if (event.key === 'Escape') {
        if (historyOpen) {
          setHistoryOpen(false);
          panel?.querySelector<HTMLButtonElement>('.f1-ai-history-trigger')?.focus({ preventScroll: true });
        } else if (!useDrawer || panel?.contains(document.activeElement)) {
          onClose();
        }
      }
      if (!panel || useDrawer || event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>(
        'button, textarea, a[href], summary, [tabindex]'
      )).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') &&
        !el.closest('[inert]') && el.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!panel.contains(document.activeElement) || document.activeElement === panel ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, embedded, useDrawer, historyOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse), (hover: none)');
    const update = () => setIsMobile(mobile.matches);
    update();
    mobile.addEventListener('change', update);
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const modal = !embedded && !useDrawer;
    const body = document.body;
    const { overflow, paddingRight } = body.style;
    if (modal) {
      const gutter = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      body.style.overflow = 'hidden';
      if (gutter) body.style.paddingRight = gutter + 'px';
    }
    // 触屏只聚焦面板，避免打开时自动唤起软键盘。
    if (!mobile.matches && !inputRef.current?.disabled) inputRef.current?.focus({ preventScroll: true });
    else if (modal) panel?.focus({ preventScroll: true });
    return () => {
      mobile.removeEventListener('change', update);
      if (modal) {
        body.style.overflow = overflow;
        body.style.paddingRight = paddingRight;
        if (previous?.isConnected && (panel?.contains(document.activeElement) || document.activeElement === body)) {
          previous.focus({ preventScroll: true });
        }
      }
    };
  }, [isOpen, useDrawer, embedded]);

  const handleSendMessage = async (retryMessage?: string) => {
    const isRetry = typeof retryMessage === 'string';
    if (isStreaming || (!isRetry && !input.trim())) return;
    followLatestRef.current = true;

    const userMessage = isRetry ? retryMessage.trim() : input.trim();
    const baseMessages = isRetry ? messages.slice(0, -2) : messages;
    const currentSessionId = sessionId;
    const requestHistory = baseMessages.filter(
      (m) => m.role !== 'assistant' || m.content !== welcomeMessage
    );
    if (!isRetry) setInput('');
    clearToolChain();
    compressionSummariesRef.current = [];

    // 重试时移除原来的用户消息和错误消息，避免历史记录重复。
    setAnimatedFromIndex((prev) => Math.min(prev, baseMessages.length));
    setMessages((prev) => [
      ...(isRetry ? prev.slice(0, -2) : prev),
      { role: 'user', content: userMessage },
      { role: 'assistant', content: '' },
    ]);

    // 新请求开始时清空本次实时工具链（历史消息里的工具已固化，不影响）
    clearToolChain();

    setIsStreaming(true);

    // 创建新的 AbortController
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessage,
          context,
          history: requestHistory,
        }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const errorData = await readJsonResponse<any>(response, "AI 请求");
     const errorMsg = errorData.error || errorData.details || `请求失败 (${response.status})`;
        throw new Error(errorMsg);
      }

      // 检查响应类型：流式(text/event-stream)或非流式(application/json)
      const contentType = response.headers.get('content-type');

      if (contentType?.includes('text/event-stream')) {
        // 处理流式响应
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();

        if (!reader) {
          throw new Error('无法读取响应流');
        }

        let assistantMessage = '';
        let streamError = '';
        let buffer = ''; // 缓冲区，用于保存不完整的行

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          // 将新chunk与缓冲区拼接
          const text = buffer + chunk;
          // 按换行符分割，最后一个元素可能是不完整的行
          const parts = text.split('\n');
          // 保存最后一个不完整的行到缓冲区
          buffer = parts.pop() || '';

          // 处理完整的行
          const lines = parts.filter((line) => line.trim() !== '');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const data = line.slice(6);

              if (data === '[DONE]') {
                break;
              }

              try {
                const json = JSON.parse(data);

                // 新版工具式调用的工具进度事件
                if (json.type === 'tool') {
                  if (json.status === 'start') {
                    pushToolChain(json.name, json.args);
                  } else if (json.status === 'done') {
                    finishToolChain(json.name, {
                      result: json.result,
                      ok: json.ok,
                    });
                  } else if (json.status === 'failed') {
                    // 工具执行失败也标记为完成，但可在链上保留
                    finishToolChain(json.name, { result: json.result, ok: false });
                  }
                  continue;
                }

                if (json.error) {
                  streamError = formatAppError(json.error, 'AI 回答');
                  continue;
                }

                const text = json.text || '';

                if (text) {
                  assistantMessage += text;

              // 更新最后一条消息
                  setMessages((prev) => {
                    const newMessages = [...prev];
                    newMessages[newMessages.length - 1] = {
                      role: 'assistant',
                      content: assistantMessage,
               };
                    return newMessages;
                  });
                }
              } catch (e) {
                reportAppError(e, "解析SSE数据失败");
              }
            }
          }
        }

        // 处理缓冲区中剩余的数据
        if (buffer.trim()) {
          const line = buffer.trim();
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data && data !== '[DONE]') {
              try {
                const json = JSON.parse(data);
                if (json.error) {
                  streamError = String(json.error);
                }

                // 上下文压缩事件：摘要存入 ref，待流式结束后随本消息固化回喂
                if (json.type === 'context_compressed' && json.summary) {
                  compressionSummariesRef.current.push(`【较早对话已压缩】\n${json.summary}`);
                } else {
                  const text = json.text || '';
                  if (text) {
                    assistantMessage += text;
                    setMessages((prev) => {
                      const newMessages = [...prev];
                      newMessages[newMessages.length - 1] = {
                        role: 'assistant',
                        content: assistantMessage,
                      };
                      return newMessages;
                    });
                  }
                }
              } catch (e) {
                reportAppError(e, "解析最终缓冲区数据失败");
              }
            }
          }
        }

        // 流式结束：把本次实时工具链固化到最后一条 assistant 消息，
        // 使其跨消息持久显示，并随 history 回喂服务端（避免同一会话重复调工具）。
        const finishedTools = toolChainRef.current.map((t) => ({
          name: t.name,
          key: t.key,
          args: t.args,
          result: t.result,
          ok: t.ok,
        }));
        const finalAssistantMsg: ChatMessage = {
          role: 'assistant',
          content: assistantMessage,
          ...(finishedTools.length ? { toolCalls: finishedTools } : {}),
          ...(compressionSummariesRef.current.length
            ? { compressedSummaries: compressionSummariesRef.current }
            : {}),
        };
        if (finishedTools.length || compressionSummariesRef.current.length) {
          setMessages((prev) => {
            const newMessages = [...prev];
            newMessages[newMessages.length - 1] = finalAssistantMsg;
            return newMessages;
          });
        }

        if (streamError) throw new Error(streamError);
        if (!assistantMessage.trim()) {
          throw new Error('AI服务未返回有效内容，请检查 API 密钥和服务配置');
        }

        void persistSession(currentSessionId, [
          ...baseMessages,
          { role: 'user', content: userMessage },
          finalAssistantMsg,
        ]);
      } else {
        // 处理非流式响应
        const data = await readJsonResponse<any>(response, "AI 请求");
        if (data.error) throw new Error(String(data.error));
        const content = data.content || '';
        const compressed = data.compressedSummary
          ? `【较早对话已压缩】\n${data.compressedSummary}`
          : undefined;
        const finalAssistantMsg: ChatMessage = {
          role: 'assistant',
          content,
          ...(compressed ? { compressedSummaries: [compressed] } : {}),
        };

        // 更新最后一条消息为完整响应
        setMessages((prev) => {
          const newMessages = [...prev];
          newMessages[newMessages.length - 1] = {
            role: 'assistant',
            content: content,
            ...(compressed
              ? {
                  compressedSummaries: [
                    ...((prev[prev.length - 1] as ChatMessage)?.compressedSummaries || []),
                    compressed,
                  ],
                }
              : {}),
          };
          return newMessages;
        });

        if (content.trim()) {
          void persistSession(currentSessionId, [
            ...baseMessages,
            { role: 'user', content: userMessage },
            finalAssistantMsg,
          ]);
        }
      }
    } catch (error) {
      // 如果是主动取消的请求（切换视频或其他原因），不显示错误
      if ((error as Error).name === 'AbortError') {
        console.log('请求已取消');
        return;
      }

      reportAppError(error, "发送消息失败");

      // 更新最后一条空消息为错误消息
      setMessages((prev) => {
        const newMessages = [...prev];
        newMessages[newMessages.length - 1] = {
          role: 'assistant',
          content: `❌ 抱歉，出现了错误：\n\n${formatAppError(error, 'AI 问片')}`,
          error: true,
          retryMessage: userMessage,
        };
        return newMessages;
      });
    } finally {
      setIsStreaming(false);
      // 流式/非流式结束后，实时工具链已固化到消息，这里清空 live 链
      clearToolChain();
      abortControllerRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // 清空当前聊天上下文并开启新会话
  const handleClearContext = () => {
    if (typeof window === 'undefined') return;

    // 清除sessionStorage
    sessionStorage.removeItem(storageKey);

    // 重置消息为欢迎消息，并分配新会话 ID（不破坏已保存的历史记录）
    setSessionId(createSessionId());
    setCopiedContent('');
    setCopyError('');
    setShowSuggestionsInChat(false);
    clearToolChain();
    setAnimatedFromIndex(Number.MAX_SAFE_INTEGER);
    setMessages([{ role: 'assistant', content: welcomeMessage }]);

    console.log('已清空聊天上下文');
  };


  const suggestions = context?.title ? [
    { label: '无剧透看点速览', question: `不剧透的前提下，介绍一下《${context.title}》讲了什么，最值得看的亮点是什么？` },
    { label: '真实口碑与评价', question: `《${context.title}》目前的豆瓣和全网口碑怎么样？大家主要夸什么、吐槽什么？` },
    { label: '找 3 部同款平替', question: `如果喜欢《${context.title}》的风格和氛围，帮我推荐 3 部最相似的高分作品。` },
    { label: '梳理人物与关系', question: `帮我梳理《${context.title}》的主要角色和人物关系，注意不要剧透后续剧情。` },
    { label: '主创与代表作', question: `介绍一下《${context.title}》的导演、主演以及他们其他值得看的代表作。` },
    { label: '续集与观看顺序', question: `《${context.title}》有没有续集、前传或关联作品？建议按什么顺序观看？` },
    { label: '幕后与创作背景', question: `《${context.title}》有哪些不涉及剧透的创作背景、改编原型或观影前冷知识？` },
    { label: '节奏与观影氛围', question: `《${context.title}》的整体节奏和情绪基调偏哪类？适合什么心情或和谁一起看？` },
    { label: '结局与伏笔解析', question: `我已经看完了，帮我深度解析《${context.title}》的结局、伏笔和核心主题（接受剧透）。` },
    { label: '盘点高光名场面', question: `《${context.title}》最打动人或最经典的几个转折与名场面是什么？（如含剧透请先提醒）` },
    { label: '对比原著或前作', question: `如果《${context.title}》有原著、翻拍版本或前作，这一版在改编上有哪些亮点和取舍？` },
    { label: '看完片荒求接档', question: `刚看完《${context.title}》意犹未尽，给我挑 3 部能无缝接档的同水准佳作。` },
  ] : [
    { label: '按我喜好挑 3 部', question: '根据我的收藏和最近观看记录，避开我看过的，帮我挑 3 部最合口味的新作品。' },
    { label: '近期口碑新片', question: '最近有哪些刚上映或上线、口碑不错的新电影或新剧？推荐 3 部。' },
    { label: '今晚轻松下饭', question: '推荐 3 部节奏轻快、不费脑、适合晚上下饭或放松看的作品。' },
    { label: '高分悬疑烧脑', question: '推荐 3 部豆瓣高分、反转扎实、全程紧凑的悬疑或推理佳作。' },
    { label: '硬核科幻大片', question: '推荐 3 部世界观宏大、视听震撼的高分科幻电影。' },
    { label: '精悍短剧/迷你剧', question: '推荐 3 部集数精悍、节奏极快、适合周末一口气刷完的高分迷你剧或短剧。' },
    { label: '冷门高分宝藏', question: '推荐 3 部热度不高但豆瓣口碑极佳的冷门宝藏电影，避开常见榜单老面孔。' },
    { label: '高质量口碑动漫', question: '推荐 3 部剧情扎实、画质精良、值得追的新番或完结高分动漫。' },
    { label: '适合朋友一起看', question: '推荐 3 部节奏好、不尴尬、适合和朋友或家人一起看的口碑佳作。' },
    { label: '温暖治愈片单', question: '最近有点累，推荐 3 部温暖治愈、看完心里很舒服的电影或剧集。' },
    { label: '高分动作爽片', question: '推荐 3 部动作设计利落、节奏拉满的高分动作片。' },
    { label: '高口碑下饭综艺', question: '推荐 3 档口碑好、笑点自然、适合放松刷的综艺节目。' },
  ];
  const visibleSuggestions = Array.from({ length: 4 }, (_, index) => suggestions[(suggestionOffset + index) % suggestions.length]);
  const hasUserMessages = messages.some((item) => item.role === 'user');
  const shouldShowSuggestions = !hasUserMessages || showSuggestionsInChat;

  // 推荐提问区折叠时移除内部焦点，避免 aria-hidden="true" 无障碍警告
  useEffect(() => {
    if (shouldShowSuggestions || typeof document === 'undefined') return;
    const active = document.activeElement as HTMLElement | null;
    if (active && active.closest('.f1-ai-suggestions')) {
      active.blur();
    }
  }, [shouldShowSuggestions]);
  const toolSummary = (items: ToolChainItem[], live: boolean) => items.length > 0 ? (
    <details className='f1-ai-tools' open={live}>
      <summary>
        <Sparkles size={13} aria-hidden />
        <span>{live ? '正在调用工具' : '已调用工具'}</span>
        <small>{items.length} 项</small>
        <ChevronDown size={13} className='f1-ai-tools-chevron' aria-hidden />
      </summary>
      <div>{renderToolChain(items, live)}</div>
    </details>
  ) : null;

  const modalContent = (
    <div
      ref={viewportRef}
      inert={!isOpen}
      className={
        embedded
          ? 'f1-ai-embedded'
          : useDrawer
            ? 'f1-ai-overlay fixed inset-0 z-[1002] flex pointer-events-none items-stretch justify-end transition-[opacity,visibility] duration-200 ' + (isOpen ? 'opacity-100' : 'invisible opacity-0')
            : 'f1-ai-overlay fixed inset-0 z-[1002] flex items-center justify-center'
      }
      data-mode={embedded ? 'embedded' : useDrawer ? 'drawer' : 'dialog'}
      data-open={isOpen ? 'true' : 'false'}
      data-expanded={!embedded && !useDrawer && isExpanded ? 'true' : undefined}
      data-history-open={historyOpen ? 'true' : undefined}
      aria-hidden={!isOpen}
      onClick={(event) => { if (!useDrawer && event.target === event.currentTarget && isOpen) onClose(); }}
    >
      <section
        ref={panelRef}
        tabIndex={embedded ? undefined : -1}
        role={embedded ? undefined : 'dialog'}
        aria-modal={embedded ? undefined : !useDrawer}
        aria-label='AI 问片助手'
        className={'f1-ai-panel f1-ai-reference pointer-events-auto flex flex-col overflow-hidden ' + (useDrawer ? drawerWidth : '') + (useDrawer && !isOpen ? ' translate-x-full' : '')}
      >
        {embedded ? (
          <header className='f1-ai-embedded-bar'>
            <ApexButton
              tone={historyOpen ? 'primary' : 'surface'}
              size='sm'
              pull={false}
              touchExpand
              data-active={historyOpen ? 'true' : undefined}
              onClick={() => setHistoryOpen((prev) => !prev)}
              aria-label={historyOpen ? '收起历史对话' : '展开历史对话'}
              aria-expanded={historyOpen}
              className='!min-h-0 !min-w-0 !h-8 !px-3 !text-xs'
              icon={<History size={14} aria-hidden='true' />}
              iconPosition='start'
            >
              <span className='inline-flex items-center gap-1.5'>
                <span>历史</span>
                {historySessions.length > 0 && (
                  <span
                    className={`f1-ai-embedded-count ${
                      historyOpen ? '!bg-black/15 !text-current' : ''
                    }`}
                  >
                    {historySessions.length}
                  </span>
                )}
              </span>
            </ApexButton>
            <div className='f1-ai-embedded-actions'>
              <ApexButton
                tone='primary'
                size='sm'
                pull={false}
                touchExpand
                onClick={handleNewSession}
                disabled={isStreaming}
                aria-label='新建对话'
                className='!min-h-0 !min-w-0 !h-8 !px-3 !text-xs'
                icon={<Plus size={14} aria-hidden='true' />}
                iconPosition='start'
              >
                新对话
              </ApexButton>
              <ApexButton
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                touchExpand
                className='!min-h-0 !min-w-0 !h-8 !w-8'
                onClick={handleClearContext}
                disabled={isStreaming}
                aria-label='清空当前对话'
                title='清空当前对话'
                icon={<Trash2 size={15} aria-hidden='true' />}
              />
            </div>
          </header>
        ) : (
          <header className='f1-ai-header'>
            <div className='f1-ai-header-main'>
              <ApexButton
                tone={historyOpen ? 'primary' : 'surface'}
                size='sm'
                iconOnly
                pull={false}
                touchExpand
                className='!min-h-0 !min-w-0 !h-9 !w-9'
                data-active={historyOpen ? 'true' : undefined}
                onClick={() => setHistoryOpen((prev) => !prev)}
                aria-label={historyOpen ? '收起历史对话' : '展开历史对话'}
                aria-expanded={historyOpen}
                title={historyOpen ? '收起历史对话' : '历史对话'}
                icon={<History size={16} aria-hidden='true' />}
              />
              <span className='f1-ai-brand-badge' aria-hidden='true'>
                <Sparkles size={16} />
              </span>
              <div className='f1-ai-header-copy'>
                <div className='f1-ai-heading'>
                  <h2>AI 问片助手</h2>
                  {context?.title && (
                    <span className='f1-ai-context-pill' title={context.title}>
                      {context.title}{context.year ? ` (${context.year})` : ''}
                    </span>
                  )}
                </div>
                <p>
                  {context?.title
                    ? '观影领航员已就位 · 剧情解析、角色梳理与同款推荐'
                    : '观影领航员 · 为你精准选片、解答剧情与影视情报'}
                </p>
              </div>
            </div>
            <div className='f1-ai-header-actions'>
              <ApexButton
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                touchExpand
                className='!min-h-0 !min-w-0 !h-9 !w-9'
                onClick={handleNewSession}
                disabled={isStreaming}
                aria-label='新建对话'
                title='新建对话'
                icon={<Plus size={16} aria-hidden='true' />}
              />
              {!useDrawer && (
                <ApexButton
                  tone={isExpanded ? 'primary' : 'surface'}
                  size='sm'
                  iconOnly
                  pull={false}
                  touchExpand
                  className='f1-ai-expand-btn !min-h-0 !min-w-0 !h-9 !w-9'
                  onClick={() => setIsExpanded((prev) => !prev)}
                  aria-label={isExpanded ? '恢复标准窗口' : '切换宽屏阅读'}
                  title={isExpanded ? '恢复标准窗口' : '切换宽屏阅读'}
                  icon={isExpanded ? <Minimize2 size={15} aria-hidden='true' /> : <Maximize2 size={15} aria-hidden='true' />}
                />
              )}
              <ApexButton
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                touchExpand
                className='!min-h-0 !min-w-0 !h-9 !w-9'
                onClick={handleClearContext}
                disabled={isStreaming}
                aria-label='清空当前对话'
                title='清空当前对话'
                icon={<Trash2 size={15} aria-hidden='true' />}
              />
              <ApexButton
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                touchExpand
                className='!min-h-0 !min-w-0 !h-9 !w-9'
                onClick={onClose}
                aria-label='关闭 AI 问片'
                title='关闭'
                icon={<X size={16} aria-hidden='true' />}
              />
            </div>
          </header>
        )}

        <div className='f1-ai-workspace'>
          <div
            className='f1-ai-history-backdrop'
            data-open={historyOpen ? 'true' : 'false'}
            aria-hidden='true'
            onClick={() => setHistoryOpen(false)}
          />
          <aside
            className='f1-ai-history'
            data-open={historyOpen ? 'true' : 'false'}
            aria-label='历史对话列表'
            inert={!historyOpen}
            aria-hidden={!historyOpen}
          >
            <div className='f1-ai-history-inner'>
              <div className='f1-ai-history-top'>
                <ApexButton
                  tone='primary'
                  size='sm'
                  pull={false}
                  className='w-full'
                  tabIndex={historyOpen ? 0 : -1}
                  onClick={handleNewSession}
                  disabled={isStreaming}
                  icon={<Plus size={15} aria-hidden='true' />}
                  iconPosition='start'
                >
                  新建对话
                </ApexButton>
              </div>
              <div className='f1-ai-history-meta'>
                <span>历史记录 ({historySessions.length})</span>
                {historySynced !== null && (
                  <span className='f1-ai-sync-tag' data-synced={historySynced ? 'true' : 'false'}>
                    {historySynced && <Cloud size={11} aria-hidden='true' />}
                    {historySynced ? '云端同步' : '本地保存'}
                  </span>
                )}
              </div>
              <div className='f1-ai-history-list'>
                {historyLoading && historySessions.length === 0 ? (
                  <div className='f1-ai-history-empty'>
                    <Loader2 size={14} className='animate-spin' />
                    <span>同步历史中…</span>
                  </div>
                ) : historySessions.length === 0 ? (
                  <div className='f1-ai-history-empty'>
                    <MessageSquare size={15} aria-hidden='true' />
                    <span>发送问题后会自动保存在这里</span>
                  </div>
                ) : (
                  historySessions.map((item) => {
                    const active = item.id === sessionId;
                    const loadingThis = sessionLoadingId === item.id;
                    return (
                      <div
                        key={item.id}
                        role='button'
                        tabIndex={historyOpen ? 0 : -1}
                        data-active={active ? 'true' : undefined}
                        className='f1-ai-history-item'
                        onClick={() => void handleSelectSession(item)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            void handleSelectSession(item);
                          }
                        }}
                      >
                        <div className='f1-ai-history-item-main'>
                          <div className='f1-ai-history-item-title'>
                            {loadingThis ? '加载中…' : item.title}
                          </div>
                          <div className='f1-ai-history-item-sub'>
                            {item.contextTitle && (
                              <span className='f1-ai-history-film'>{item.contextTitle}</span>
                            )}
                            <span>{formatHistoryTime(item.updatedAt)}</span>
                          </div>
                        </div>
                        <button
                          type='button'
                          className='f1-ai-history-delete'
                          tabIndex={historyOpen ? 0 : -1}
                          disabled={isStreaming}
                          onClick={(event) => void handleDeleteSession(item.id, event)}
                          aria-label={`删除对话：${item.title}`}
                          title='删除此对话'
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </aside>

          <div className='f1-ai-main-pane' inert={historyOpen}>
            <div
              ref={conversationRef}
              className='f1-ai-conversation'
              onScroll={(event) => {
                const box = event.currentTarget;
                followLatestRef.current = box.scrollHeight - box.clientHeight - box.scrollTop < 64;
              }}
            >
              <div className='f1-ai-stream'>
                {messages.map((message, index) => (
                  <article
                    key={`${sessionId}-${index}`}
                    className={`f1-ai-turn f1-ai-turn--${message.role}${index >= animatedFromIndex ? ' ptv-content-in' : ''}`}
                  >
                    <span className='f1-ai-avatar' aria-hidden='true'>
                      {message.role === 'user' ? userAvatarText : <Bot size={16} />}
                    </span>
                    <div className='f1-ai-bubble'>
                      {message.role === 'user' ? (
                        <p>{message.content}</p>
                      ) : (
                        <>
                          {message.toolCalls && toolSummary(message.toolCalls as ToolChainItem[], false)}
                          {isStreaming && index === messages.length - 1 && toolSummary(toolChain, true)}
                          <div className='f1-ai-markdown prose prose-sm max-w-none dark:prose-invert'>
                            {renderAssistantContent(message.content)}
                          </div>
                          {message.error && index === messages.length - 1 && !isStreaming && message.retryMessage && (
                            <ApexButton
                              tone='primary'
                              size='sm'
                              pull={false}
                              className='mt-2.5'
                              icon={<RefreshCw size={14} aria-hidden='true' />}
                              iconPosition='start'
                              onClick={() => handleSendMessage(message.retryMessage)}
                            >
                              重试
                            </ApexButton>
                          )}
                          {isStreaming && index === messages.length - 1 && !message.content && toolChain.length === 0 && (
                            <m.div
                              className='f1-ai-thinking relative overflow-hidden'
                              role='status'
                              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: F1_DUR.enter, ease: F1_EASE.enter }}
                            >
                              {!prefersReducedMotion && (
                                <m.span
                                  aria-hidden='true'
                                  className='pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-apex-accent/15 to-transparent'
                                  animate={{ x: ['0%', '300%'] }}
                                  transition={{ duration: 1.8, repeat: Infinity, ease: 'linear' }}
                                />
                              )}
                              <AnimatedSparklesIcon
                                active={!prefersReducedMotion}
                                size={14}
                                className='relative shrink-0 text-apex-accent'
                              />
                              <m.span
                                className='relative'
                                animate={prefersReducedMotion ? undefined : { opacity: [0.68, 1, 0.68] }}
                                transition={
                                  prefersReducedMotion
                                    ? undefined
                                    : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }
                                }
                              >
                                观影领航员正在整理回复…
                              </m.span>
                            </m.div>
                          )}
                          {message.content &&
                            !(isStreaming && index === messages.length - 1) &&
                            !(index === 0 && message.content === welcomeMessage) && (
                            <div className='f1-ai-message-actions ptv-fade-in'>
                              <ApexButton
                                tone={copiedContent === message.content ? 'primary' : 'surface'}
                                size='sm'
                                pull={false}
                                className='!h-7 !px-2.5 !text-xs'
                                icon={<AnimatedCopyCheckIcon copied={copiedContent === message.content} size={13} />}
                                iconPosition='start'
                                onClick={async () => {
                                  setCopyError('');
                                  try {
                                    await navigator.clipboard.writeText(message.content);
                                    setCopiedContent(message.content);
                                  } catch {
                                    setCopyError('复制失败，请选中回复文字手动复制。');
                                  }
                                }}
                                aria-label='复制回复'
                              >
                                {copiedContent === message.content ? '已复制' : '复制回复'}
                              </ApexButton>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                ))}
                <div className='f1-ai-scroll-end' aria-hidden='true' />
              </div>
            </div>

            <footer ref={composerRef} className='f1-ai-composer'>
              <div className='f1-ai-composer-inner'>
                <div
                  className='f1-ai-suggestions'
                  data-open={shouldShowSuggestions ? 'true' : 'false'}
                  inert={!shouldShowSuggestions}
                  aria-hidden={!shouldShowSuggestions}
                >
                  <div className='f1-ai-suggestions-collapse'>
                    <div className='f1-ai-suggestions-body px-1.5 py-1'>
                      <div className='f1-ai-suggestions-head'>
                        <h3><Sparkles size={13} aria-hidden />推荐提问</h3>
                        <ApexButton
                          tone='surface'
                          size='sm'
                          pull={false}
                          touchExpand
                          className='!min-h-0 !min-w-0 !h-7 !px-2.5 !text-xs'
                          tabIndex={shouldShowSuggestions ? 0 : -1}
                          disabled={isStreaming}
                          icon={<RefreshCw size={12} aria-hidden='true' />}
                          iconPosition='start'
                          onClick={() => setSuggestionOffset((value) => (value + 4) % suggestions.length)}
                        >
                          换一换
                        </ApexButton>
                      </div>
                      <div key={suggestionOffset} className='f1-ai-suggestions-grid'>
                        {visibleSuggestions.map((suggestion, chipIndex) => (
                          <m.button
                            type='button'
                            tabIndex={shouldShowSuggestions ? 0 : -1}
                            disabled={isStreaming}
                            key={suggestion.question}
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: F1_DUR.base,
                              delay: prefersReducedMotion ? 0 : Math.min(chipIndex, 3) * 0.03,
                              ease: F1_EASE.enter,
                            }}
                            onClick={() => {
                              setInput(suggestion.question);
                              setShowSuggestionsInChat(false);
                              inputRef.current?.focus();
                            }}
                          >
                            {suggestion.label}
                          </m.button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className='f1-ai-input-shell'>
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={isMobile ? '向 AI 问片助手提问…' : '输入想看的题材、片名或剧情问题…'}
                    aria-label='向 AI 问片助手提问'
                    disabled={isStreaming}
                    rows={1}
                    onInput={(event) => {
                      const field = event.currentTarget;
                      field.style.height = 'auto';
                      field.style.height = Math.min(field.scrollHeight, 156) + 'px';
                    }}
                  />
                  <div className='f1-ai-input-bar !px-3 !py-2.5'>
                    <div className='f1-ai-input-meta'>
                      {hasUserMessages && (
                        <ApexButton
                          tone={showSuggestionsInChat ? 'primary' : 'surface'}
                          size='sm'
                          pull={false}
                          touchExpand
                          className='!min-h-0 !min-w-0 !h-7 !px-2.5 !text-xs'
                          data-active={showSuggestionsInChat ? 'true' : undefined}
                          onClick={() => setShowSuggestionsInChat((prev) => !prev)}
                          disabled={isStreaming}
                          icon={<Sparkles size={12} aria-hidden='true' />}
                          iconPosition='start'
                        >
                          <span>{showSuggestionsInChat ? '收起灵感' : '推荐提问'}</span>
                        </ApexButton>
                      )}
                      {!isMobile && <span className='f1-ai-shortcut-hint'>Enter 发送 · Shift+Enter 换行</span>}
                    </div>
                    <ApexButton
                      tone='primary'
                      size='sm'
                      iconOnly
                      pull={false}
                      touchExpand
                      className='!min-h-0 !min-w-0 !h-9 !w-9'
                      onClick={() => handleSendMessage()}
                      disabled={!input.trim() || isStreaming}
                      aria-label={isStreaming ? '正在生成回复' : '发送问题'}
                      icon={isStreaming ? <Loader2 size={17} className='animate-spin' aria-hidden='true' /> : <Send size={16} aria-hidden='true' />}
                    />
                  </div>
                </div>
                {copyError && <p className='f1-ai-copy-error' role='status'>{copyError}</p>}
              </div>
            </footer>
          </div>
        </div>
      </section>
    </div>
  );

  return embedded ? modalContent : typeof window !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
