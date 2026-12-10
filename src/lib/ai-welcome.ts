/**
 * AI 问片欢迎语格式化工具（纯函数、零额外依赖）
 * - 兼容旧版纯文本配置与新版 Markdown 富文本配置
 * - 替换全部 `{title}` 占位符，并安全转义片名中的 Markdown 特殊字符，
 *   同时避免 `String.prototype.replace` 的 `$&` / `$1` 等特殊替换序列引发异常
 */

const MARKDOWN_SPECIAL_CHARS = /([\\`*_{}[\]()#+\-.!~|<>])/g;

export function escapeMarkdownTitle(title: string): string {
  return title.replace(MARKDOWN_SPECIAL_CHARS, '\\$1');
}

export function formatAIWelcomeMessage(
  template: string | undefined | null,
  title: string | undefined | null,
  fallback: string
): string {
  const source = typeof template === 'string' && template.trim() ? template : fallback;
  if (!source.includes('{title}')) {
    return source;
  }
  const safeTitle = title ? escapeMarkdownTitle(title) : '';
  return source.replace(/\{title\}/g, () => safeTitle);
}
