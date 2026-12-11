'use client';

import { ArrowDownWideNarrow, ArrowUpDown, ArrowUpNarrowWide, SlidersHorizontal, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { usePresence } from '@/hooks/usePresence';

export type SearchFilterKey = 'source' | 'title' | 'year' | 'yearOrder';

export interface SearchFilterOption {
  label: string;
  value: string;
}

export interface SearchFilterCategory {
  key: SearchFilterKey;
  label: string;
  options: SearchFilterOption[];
}

interface SearchResultFilterProps {
  categories: SearchFilterCategory[];
  values: Partial<Record<SearchFilterKey, string>>;
  onChange: (values: Record<SearchFilterKey, string>) => void;
}

const DEFAULTS: Record<SearchFilterKey, string> = {
  source: 'all',
  title: 'all',
  year: 'all',
  yearOrder: 'none',
};

const SearchResultFilter: React.FC<SearchResultFilterProps> = ({ categories, values, onChange }) => {
  const [activeCategory, setActiveCategory] = useState<SearchFilterKey | null>(null);
  const [renderedCategory, setRenderedCategory] = useState<SearchFilterKey | null>(null);
  const { mounted: dropdownMounted, closing: dropdownClosing } = usePresence(
    activeCategory !== null,
    130
  );
  const [dropdownPosition, setDropdownPosition] = useState<{ x: number; y: number; width: number }>({ x: 0, y: 0, width: 0 });
  const categoryRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const [isNarrow, setIsNarrow] = useState(false);
  const isOpen = activeCategory !== null;
  const displayCategory = activeCategory ?? renderedCategory;

  useEffect(() => { dropdownRef.current?.toggleAttribute('inert', !isOpen); }, [isOpen]);

  const mergedValues = useMemo(() => {
    return {
      ...DEFAULTS,
      ...values,
    } as Record<SearchFilterKey, string>;
  }, [values]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)');
    const update = () => { setIsNarrow(media.matches); setActiveCategory(null); };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    if (isNarrow) document.body.style.overflow = 'hidden';
    const frame = isNarrow ? requestAnimationFrame(() => dropdownRef.current?.querySelector<HTMLButtonElement>('button')?.focus()) : 0;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); setActiveCategory(null); } };
    document.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(frame);
      if (isNarrow) document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', escape);
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
    };
  }, [isOpen, isNarrow]);

  const calculateDropdownPosition = (categoryKey: SearchFilterKey) => {
    const element = categoryRefs.current[categoryKey];
    if (element) {
      const rect = element.getBoundingClientRect();
      const viewportWidth = window.innerWidth;

      let x = rect.left;
      // 为标题筛选设置更大的最小宽度，其他保持原来的最小宽度
      const minWidth = categoryKey === 'title' ? 400 : 240;
      let dropdownWidth = Math.max(rect.width, minWidth);

      dropdownWidth = Math.min(dropdownWidth, viewportWidth - 32);
      x = Math.max(16, Math.min(x, viewportWidth - dropdownWidth - 16));
      setDropdownPosition({ x, y: rect.bottom + 8, width: dropdownWidth });
    }
  };

  const handleCategoryClick = (categoryKey: SearchFilterKey) => {
    if (activeCategory === categoryKey) {
      setActiveCategory(null);
    } else {
      setRenderedCategory(categoryKey);
      setActiveCategory(categoryKey);
      calculateDropdownPosition(categoryKey);
    }
  };

  const handleOptionSelect = (categoryKey: SearchFilterKey, optionValue: string) => {
    const newValues = {
      ...mergedValues,
      [categoryKey]: optionValue,
    } as Record<SearchFilterKey, string>;
    onChange(newValues);
    setActiveCategory(null);
  };

  const getDisplayText = (categoryKey: SearchFilterKey) => {
    const category = categories.find((cat) => cat.key === categoryKey);
    if (!category) return '';
    const value = mergedValues[categoryKey];
    if (!value || value === DEFAULTS[categoryKey]) return category.label;
    const option = category.options.find((opt) => opt.value === value);
    return option?.label || category.label;
  };

  const isDefaultValue = (categoryKey: SearchFilterKey) => {
    const value = mergedValues[categoryKey];
    return !value || value === DEFAULTS[categoryKey];
  };

  const isOptionSelected = (categoryKey: SearchFilterKey, optionValue: string) => {
    const value = mergedValues[categoryKey] ?? DEFAULTS[categoryKey];
    return value === optionValue;
  };

  useEffect(() => {
    const handleScroll = () => {
      // 滚动时直接关闭面板，而不是重新计算位置
      if (activeCategory && !isNarrow) {
        setActiveCategory(null);
      }
    };
    const handleResize = () => {
      if (activeCategory) calculateDropdownPosition(activeCategory);
    };
    // 监听 body 滚动事件，因为该项目的滚动容器是 document.body
    document.body.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    return () => {
      document.body.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
    };
  }, [activeCategory, isNarrow]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        !mobileTriggerRef.current?.contains(event.target as Node) &&
        !Object.values(categoryRefs.current).some((ref) => ref && ref.contains(event.target as Node))
      ) {
        setActiveCategory(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <>
      <button ref={mobileTriggerRef} type='button' className='f1-filter-mobile-trigger' onClick={() => { const next = categories[0]?.key || 'yearOrder'; setRenderedCategory(next); setActiveCategory((current) => current ? null : next); }} aria-label='筛选与排序' aria-expanded={isOpen} aria-haspopup='dialog'><SlidersHorizontal size={16} aria-hidden />筛选{Object.keys(DEFAULTS).some((key) => mergedValues[key as SearchFilterKey] !== DEFAULTS[key as SearchFilterKey]) && <span className='f1-filter-active-dot' aria-label='已应用筛选' />}</button>
      <div className='f1-search-filter-buttons'>
        {categories.map((category) => (
          <div key={category.key} ref={(el) => { categoryRefs.current[category.key] = el; }} className='relative'>
            <button
              type='button'
              data-selected={!isDefaultValue(category.key)}
              aria-expanded={activeCategory === category.key}
              aria-haspopup='dialog'
              onClick={() => handleCategoryClick(category.key)}
              className={`relative z-10 px-1.5 py-0.5 sm:px-2 sm:py-1 md:px-4 md:py-2 text-xs sm:text-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap ${activeCategory === category.key
                ? isDefaultValue(category.key)
                  ? 'text-gray-900 dark:text-gray-100 cursor-default'
                  : 'text-green-600 dark:text-green-400 cursor-default'
                : isDefaultValue(category.key)
                  ? 'text-gray-700 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100 cursor-pointer'
                  : 'text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 cursor-pointer'
                }`}
            >
              <span>{getDisplayText(category.key)}</span>
              <svg className={`inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 ml-0.5 sm:ml-1 transition-transform duration-150 ${activeCategory === category.key ? 'rotate-180' : ''}`} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
              </svg>
            </button>
          </div>
        ))}
        {/* 通用年份排序切换按钮 */}
        <div className='relative'>
          <button
            type='button'
            data-selected={mergedValues.yearOrder !== 'none'}
            onClick={() => {
              let next;
              switch (mergedValues.yearOrder) {
                case 'none':
                  next = 'desc';
                  break;
                case 'desc':
                  next = 'asc';
                  break;
                case 'asc':
                  next = 'none';
                  break;
                default:
                  next = 'desc';
              }
              onChange({ ...mergedValues, yearOrder: next });
            }}
            className={`relative z-10 px-1.5 py-0.5 sm:px-2 sm:py-1 md:px-4 md:py-2 text-xs sm:text-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap ${mergedValues.yearOrder === 'none'
              ? 'text-gray-700 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100 cursor-pointer'
              : 'text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 cursor-pointer'
              }`}
            aria-label={`按年份${mergedValues.yearOrder === 'none' ? '排序' : mergedValues.yearOrder === 'desc' ? '降序' : '升序'}排序`}
          >
            <span>年份</span>
            {mergedValues.yearOrder === 'none' ? (
              <ArrowUpDown className='inline-block ml-1 w-4 h-4 sm:w-4 sm:h-4' />
            ) : mergedValues.yearOrder === 'desc' ? (
              <ArrowDownWideNarrow className='inline-block ml-1 w-4 h-4 sm:w-4 sm:h-4' />
            ) : (
              <ArrowUpNarrowWide className='inline-block ml-1 w-4 h-4 sm:w-4 sm:h-4' />
            )}
          </button>
        </div>
      </div>

      {dropdownMounted && displayCategory && typeof document !== 'undefined' && createPortal(
        <>
        {isNarrow && <div className={`f1-filter-scrim ${dropdownClosing ? 'ptv-scrim-out' : 'ptv-scrim-in'}`} onClick={() => setActiveCategory(null)} aria-hidden='true' />}
        <div
          ref={dropdownRef}
          role='dialog'
          aria-modal={isNarrow || undefined}
          aria-label='筛选搜索结果'
          aria-hidden={!isOpen}
          className={`f1-filter-panel ${isNarrow ? 'f1-filter-panel--sheet' : ''} ${dropdownClosing ? 'ptv-pop-out' : 'ptv-pop-in'}`}
          onKeyDown={(event) => {
            if (!isNarrow || event.key !== 'Tab') return;
            const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }}
          style={isNarrow ? undefined : {
            left: `${dropdownPosition.x}px`,
            top: `${dropdownPosition.y}px`,
            width: `${dropdownPosition.width}px`,
            maxHeight: 'min(50dvh, 440px)',
          }}
        >
          <header><strong>{isNarrow ? '筛选与排序' : categories.find((category) => category.key === displayCategory)?.label || '年份排序'}</strong><button type='button' onClick={() => setActiveCategory(null)} aria-label='关闭筛选'><X size={18} aria-hidden /></button></header>
          {isNarrow && <div className='f1-filter-sheet-tabs'>{[...categories.map((category) => ({ key: category.key, label: category.label })), { key: 'yearOrder' as const, label: '年份排序' }].map((category) => <button type='button' key={category.key} aria-pressed={displayCategory === category.key} onClick={() => { setRenderedCategory(category.key); setActiveCategory(category.key); }}>{category.label}</button>)}</div>}
          <div className='f1-filter-options'>
              {(displayCategory === 'yearOrder' ? [{ label: '默认顺序', value: 'none' }, { label: '年份由新到旧', value: 'desc' }, { label: '年份由旧到新', value: 'asc' }] : categories.find((cat) => cat.key === displayCategory)?.options || []).map((option) => (
                <button
                  type='button'
                  key={option.value}
                  data-selected={isOptionSelected(displayCategory, option.value)}
                  aria-pressed={isOptionSelected(displayCategory, option.value)}
                  tabIndex={isOpen ? undefined : -1}
                  onClick={() => handleOptionSelect(displayCategory, option.value)}
                  className={`px-2 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm rounded-lg transition-colors duration-150 text-left ${isOptionSelected(displayCategory, option.value)
                    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200 dark:border-green-700'
                    : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-gray-700/80'
                    }`}
                >
                  {option.label}
                </button>
              ))}
          </div>
        </div>
        </>,
        document.body
      )}
    </>
  );
};

export default SearchResultFilter;


