'use client';

import { CornerDownLeft, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { usePresence } from '@/hooks/usePresence';
import { readJsonResponse, reportAppError } from '@/lib/app-error';

interface SearchSuggestionsProps {
  query: string;
  isVisible: boolean;
  onSelect: (suggestion: string) => void;
  onClose: () => void;
  onEnterKey: () => void; // 新增：处理回车键的回调
  onActiveChange?: (id: string | undefined) => void;
}

interface SuggestionItem {
  text: string;
  type: 'related';
  icon?: React.ReactNode;
}

export default function SearchSuggestions({
  query,
  isVisible,
  onSelect,
  onClose,
  onEnterKey,
  onActiveChange,
}: SearchSuggestionsProps) {
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const presence = usePresence(isVisible && (loading || suggestions.length > 0), 130);
  const containerRef = useRef<HTMLDivElement>(null);

  // 防抖定时器
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 用于中止旧请求
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchSuggestionsFromAPI = useCallback(async (searchQuery: string) => {
    // 每次请求前取消上一次的请求
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setLoading(true);

    try {
      const response = await fetch(
        `/api/search/suggestions?q=${encodeURIComponent(searchQuery)}`,
        {
          signal: controller.signal,
        }
      );
      const data = await readJsonResponse<{ suggestions: { text: string }[] }>(response, '获取搜索建议');
      if (controller.signal.aborted) return;
      const texts = Array.from(new Set((Array.isArray(data.suggestions) ? data.suggestions : []).map((item) => item.text?.trim()).filter((text): text is string => Boolean(text)))).slice(0, 8);
      setSuggestions(texts.map((text) => ({ text, type: 'related' })));
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        reportAppError(err, '获取搜索建议', { level: 'warn' });
        setSuggestions([]);
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  // 防抖触发
  const debouncedFetchSuggestions = useCallback(
    (searchQuery: string) => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = setTimeout(() => {
        if (searchQuery.trim() && isVisible) {
          fetchSuggestionsFromAPI(searchQuery);
        } else {
          setSuggestions([]);
        }
      }, 300); //300ms
    },
    [isVisible, fetchSuggestionsFromAPI]
  );

  useEffect(() => {
    setActiveIndex(-1);
    abortControllerRef.current?.abort();
    setSuggestions([]);
    setLoading(isVisible && Boolean(query.trim()));
    if (!query.trim() || !isVisible) {
      setSuggestions([]);
      return;
    }
    debouncedFetchSuggestions(query);

    // 清理定时器
    return () => {
      abortControllerRef.current?.abort();
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [query, isVisible, debouncedFetchSuggestions]);

  useEffect(() => {
    onActiveChange?.(isVisible && activeIndex >= 0 ? `search-suggestion-${activeIndex}` : undefined);
    const option = containerRef.current?.querySelector<HTMLElement>(`#search-suggestion-${activeIndex}`);
    const list = containerRef.current;
    if (option && list) {
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [activeIndex, isVisible, onActiveChange]);

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    if (isVisible) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isVisible, onClose]);

  // 处理键盘事件，特别是回车键
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isVisible || e.isComposing || e.keyCode === 229 || e.target !== containerRef.current?.parentElement?.querySelector('input')) return;
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((index) => e.key === 'ArrowDown' ? (index + 1) % suggestions.length : (index <= 0 ? suggestions.length : index) - 1);
      }
      if (e.key === 'Enter') {
        // 阻止默认行为，避免浏览器自动选择建议
        e.preventDefault();
        e.stopPropagation();
        // 关闭搜索建议并触发搜索
        onClose();
        if (activeIndex >= 0 && suggestions[activeIndex]) onSelect(suggestions[activeIndex].text);
        else onEnterKey();
      }
    };

    if (isVisible) {
      document.addEventListener('keydown', handleKeyDown, true);
    }

    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isVisible, onClose, onEnterKey, activeIndex, suggestions, onSelect]);

  if (!presence.mounted) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      id='search-suggestions-list'
      role='listbox'
      aria-label='搜索建议'
      aria-hidden={!isVisible}
      aria-busy={loading}
      className={`f1-search-suggestions ${presence.closing ? 'ptv-pop-out' : 'ptv-pop-in'}`}
    >
      {loading && suggestions.length === 0 && <p className='f1-search-history-empty' role='status'>正在查找相关片名…</p>}
      {suggestions.map((suggestion, index) => (
        <button
          type='button'
          key={`related-${suggestion.text}`}
          id={`search-suggestion-${index}`}
          role='option'
          aria-selected={activeIndex === index}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => onSelect(suggestion.text)}
          className='f1-suggestion-option'
        >
          <Search size={15} aria-hidden />
          <span>
            {suggestion.text}
          </span>
          <CornerDownLeft size={14} aria-hidden />
        </button>
      ))}
    </div>
  );
}
