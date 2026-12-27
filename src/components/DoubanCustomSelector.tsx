/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import { ChevronDown } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { GlassTabs } from '@/components/liquid-glass';
import { smoothScrollBehavior } from '@/lib/motion';

const GLASS_TABS_MAX_OPTIONS = 6;

interface CustomCategory {
  name: string;
  type: 'movie' | 'tv';
  query: string;
}

interface DoubanCustomSelectorProps {
  customCategories: CustomCategory[];
  primarySelection?: string;
  secondarySelection?: string;
  onPrimaryChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
}

const DoubanCustomSelector: React.FC<DoubanCustomSelectorProps> = ({
  customCategories,
  primarySelection,
  secondarySelection,
  onPrimaryChange,
  onSecondaryChange,
}) => {
  // 为不同的选择器创建独立的refs和状态
  const primaryContainerRef = useRef<HTMLDivElement>(null);
  const primaryButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [primaryIndicatorStyle, setPrimaryIndicatorStyle] = useState<{
    left: number;
    width: number;
  }>({ left: 0, width: 0 });

  const secondaryContainerRef = useRef<HTMLDivElement>(null);
  const secondaryButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [secondaryIndicatorStyle, setSecondaryIndicatorStyle] = useState<{
    left: number;
    width: number;
  }>({ left: 0, width: 0 });

  // 一级与二级选择器滚动容器的ref及滚动提示状态
  const primaryScrollContainerRef = useRef<HTMLDivElement>(null);
  const secondaryScrollContainerRef = useRef<HTMLDivElement>(null);
  const [primaryScrollCue, setPrimaryScrollCue] = useState({
    left: false,
    right: false,
  });
  const [secondaryScrollCue, setSecondaryScrollCue] = useState({
    left: false,
    right: false,
  });

  const syncScrollCue = useCallback(
    (
      el: HTMLDivElement | null,
      setter: React.Dispatch<
        React.SetStateAction<{ left: boolean; right: boolean }>
      >
    ) => {
      if (!el) return;
      const left = el.scrollLeft > 4;
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
      setter((prev) =>
        prev.left === left && prev.right === right ? prev : { left, right }
      );
    },
    []
  );

  // 根据 customCategories 生成一级选择器选项（按 type 分组，电影优先）
  const primaryOptions = React.useMemo(() => {
    const types = Array.from(new Set(customCategories.map((cat) => cat.type)));
    // 确保电影类型排在前面
    const sortedTypes = types.sort((a, b) => {
      if (a === 'movie' && b !== 'movie') return -1;
      if (a !== 'movie' && b === 'movie') return 1;
      return 0;
    });
    return sortedTypes.map((type) => ({
      label: type === 'movie' ? '电影' : '剧集',
      value: type,
    }));
  }, [customCategories]);

  // 根据选中的一级选项生成二级选择器选项
  const secondaryOptions = React.useMemo(() => {
    if (!primarySelection) return [];
    return customCategories
      .filter((cat) => cat.type === primarySelection)
      .map((cat) => ({
        label: cat.name || cat.query,
        value: cat.query,
      }));
  }, [customCategories, primarySelection]);

  // 仅在纵向滚轮能够继续横移时消费事件，保留触控板横滚和页面缩放。
  const handleSecondaryWheel = useCallback((event: WheelEvent) => {
    const container = secondaryScrollContainerRef.current;
    if (
      !container ||
      event.ctrlKey ||
      event.shiftKey ||
      Math.abs(event.deltaX) >= Math.abs(event.deltaY)
    ) return;

    const maxScroll = container.scrollWidth - container.clientWidth;
    if (
      maxScroll <= 1 ||
      (event.deltaY < 0 && container.scrollLeft <= 1) ||
      (event.deltaY > 0 && container.scrollLeft >= maxScroll - 1)
    ) return;

    const unit =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2 ? container.clientWidth : 1;
    event.preventDefault();
    container.scrollLeft += event.deltaY * unit;
  }, []);

  useEffect(() => {
    const container = secondaryScrollContainerRef.current;
    container?.addEventListener('wheel', handleSecondaryWheel, { passive: false });
    return () => container?.removeEventListener('wheel', handleSecondaryWheel);
  }, [handleSecondaryWheel, secondaryOptions.length]);

  // 更新指示器位置的通用函数
  const updateIndicatorPosition = (
    activeIndex: number,
    containerRef: React.RefObject<HTMLDivElement | null>,
    buttonRefs: React.MutableRefObject<(HTMLButtonElement | null)[]>,
    setIndicatorStyle: React.Dispatch<
      React.SetStateAction<{ left: number; width: number }>
    >
  ) => {
    if (
      activeIndex >= 0 &&
      buttonRefs.current[activeIndex] &&
      containerRef.current
    ) {
      const timeoutId = setTimeout(() => {
        const button = buttonRefs.current[activeIndex];
        const container = containerRef.current;
        if (button && container) {
          const buttonRect = button.getBoundingClientRect();
          const containerRect = container.getBoundingClientRect();

          if (buttonRect.width > 0) {
            setIndicatorStyle({
              left: buttonRect.left - containerRect.left,
              width: buttonRect.width,
            });
          }
        }
      }, 0);
      return () => clearTimeout(timeoutId);
    }
  };

  // 组件挂载时立即计算初始位置
  useEffect(() => {
    // 主选择器初始位置
    if (primaryOptions.length > 0) {
      const activeIndex = primaryOptions.findIndex(
        (opt) => opt.value === (primarySelection || primaryOptions[0].value)
      );
      updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
    }

    // 副选择器初始位置
    if (secondaryOptions.length > 0) {
      const activeIndex = secondaryOptions.findIndex(
        (opt) => opt.value === (secondarySelection || secondaryOptions[0].value)
      );
      updateIndicatorPosition(
        activeIndex,
        secondaryContainerRef,
        secondaryButtonRefs,
        setSecondaryIndicatorStyle
      );
    }
  }, [primaryOptions, secondaryOptions]); // 当选项变化时重新计算

  // 监听主选择器变化
  useEffect(() => {
    if (primaryOptions.length > 0) {
      const activeIndex = primaryOptions.findIndex(
        (opt) => opt.value === primarySelection
      );
      const cleanup = updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
      return cleanup;
    }
  }, [primarySelection, primaryOptions]);

  // 监听副选择器变化
  useEffect(() => {
    if (secondaryOptions.length > 0) {
      const activeIndex = secondaryOptions.findIndex(
        (opt) => opt.value === secondarySelection
      );
      const cleanup = updateIndicatorPosition(
        activeIndex,
        secondaryContainerRef,
        secondaryButtonRefs,
        setSecondaryIndicatorStyle
      );
      return cleanup;
    }
  }, [secondarySelection, secondaryOptions]);

  // 监听滚动与尺寸变化，更新滚动提示与胶囊指示器
  useEffect(() => {
    const pScroll = primaryScrollContainerRef.current;
    const sScroll = secondaryScrollContainerRef.current;
    const syncAll = () => {
      syncScrollCue(pScroll, setPrimaryScrollCue);
      syncScrollCue(sScroll, setSecondaryScrollCue);
      if (primaryOptions.length > 0) {
        const pIdx = primaryOptions.findIndex(
          (opt) => opt.value === (primarySelection || primaryOptions[0].value)
        );
        updateIndicatorPosition(
          pIdx,
          primaryContainerRef,
          primaryButtonRefs,
          setPrimaryIndicatorStyle
        );
      }
      if (secondaryOptions.length > 0) {
        const sIdx = secondaryOptions.findIndex(
          (opt) =>
            opt.value === (secondarySelection || secondaryOptions[0].value)
        );
        updateIndicatorPosition(
          sIdx,
          secondaryContainerRef,
          secondaryButtonRefs,
          setSecondaryIndicatorStyle
        );
      }
    };

    const onPrimaryScroll = () => syncScrollCue(pScroll, setPrimaryScrollCue);
    const onSecondaryScroll = () =>
      syncScrollCue(sScroll, setSecondaryScrollCue);

    syncAll();
    pScroll?.addEventListener('scroll', onPrimaryScroll, { passive: true });
    sScroll?.addEventListener('scroll', onSecondaryScroll, { passive: true });
    window.addEventListener('resize', syncAll);

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(syncAll);
    if (pScroll) observer?.observe(pScroll);
    if (sScroll) observer?.observe(sScroll);
    if (primaryContainerRef.current)
      observer?.observe(primaryContainerRef.current);
    if (secondaryContainerRef.current)
      observer?.observe(secondaryContainerRef.current);

    return () => {
      pScroll?.removeEventListener('scroll', onPrimaryScroll);
      sScroll?.removeEventListener('scroll', onSecondaryScroll);
      window.removeEventListener('resize', syncAll);
      observer?.disconnect();
    };
  }, [
    primaryOptions,
    secondaryOptions,
    primarySelection,
    secondarySelection,
    syncScrollCue,
  ]);

  // 选中二级项时自动将该项滚入可视区
  useEffect(() => {
    const el = secondaryScrollContainerRef.current;
    if (!el) return;
    const rafId = window.requestAnimationFrame(() => {
      syncScrollCue(el, setSecondaryScrollCue);
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const activeBtn = el.querySelector<HTMLElement>(
        'button[aria-pressed="true"], [role="radio"][aria-checked="true"]'
      );
      if (!activeBtn) return;
      const trackRect = el.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      const pad = 16;
      if (
        btnRect.left < trackRect.left + pad ||
        btnRect.right > trackRect.right - pad
      ) {
        const targetLeft = Math.max(
          0,
          Math.min(
            el.scrollWidth - el.clientWidth,
            el.scrollLeft +
              (btnRect.left - trackRect.left) -
              el.clientWidth / 2 +
              btnRect.width / 2
          )
        );
        el.scrollTo({ left: targetLeft, behavior: smoothScrollBehavior() });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [secondarySelection, secondaryOptions, syncScrollCue]);

  // 渲染胶囊式选择器（<=6 项使用液态玻璃 GlassTabs，超出时回退可横滚胶囊条）
  const renderCapsuleSelector = (
    options: { label: string; value: string }[],
    activeValue: string | undefined,
    onChange: (value: string) => void,
    isPrimary = false,
    ariaLabel = '分类切换'
  ) => {
    if (options.length <= GLASS_TABS_MAX_OPTIONS) {
      return (
        <GlassTabs
          size='sm'
          aria-label={ariaLabel}
          value={activeValue ?? options[0]?.value ?? ''}
          onValueChange={onChange}
          options={options}
          className='shrink-0'
        />
      );
    }

    const containerRef = isPrimary
      ? primaryContainerRef
      : secondaryContainerRef;
    const buttonRefs = isPrimary ? primaryButtonRefs : secondaryButtonRefs;
    const indicatorStyle = isPrimary
      ? primaryIndicatorStyle
      : secondaryIndicatorStyle;

    return (
      <div
        ref={containerRef}
        className='relative inline-flex rounded-xl border border-apex-line bg-apex-soft p-1'
      >
        {/* 滑动的高对比度背景指示器 */}
        {indicatorStyle.width > 0 && (
          <div
            className='absolute left-0 top-1 bottom-1 rounded-lg border border-apex-accent/25 bg-apex-surface shadow-sm transition-[transform,width] duration-[240ms] ease-[cubic-bezier(.16,1,.3,1)]'
            style={{
              transform: `translateX(${indicatorStyle.left}px)`,
              width: `${indicatorStyle.width}px`,
            }}
          />
        )}

        {options.map((option, index) => {
          const isActive = activeValue === option.value;
          return (
            <button
              type='button'
              key={option.value}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              onClick={() => onChange(option.value)}
              aria-pressed={isActive}
              className={`relative z-10 min-h-[36px] px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm rounded-lg transition-colors duration-150 whitespace-nowrap ${
                isActive
                  ? 'font-semibold text-apex-accent cursor-default'
                  : 'font-medium text-apex-muted-on-soft hover:text-apex-text cursor-pointer'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    );
  };

  const revealFocusedFilter = (event: React.FocusEvent<HTMLDivElement>) => {
    const track = event.currentTarget;
    const button = (event.target as HTMLElement).closest('button');
    // Portal dropdowns belong to this React tree but are outside the scroll track.
    if (!button || !track.contains(button)) return;
    const bounds = track.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    const delta =
      target.left < bounds.left + 16
        ? target.left - bounds.left - 16
        : target.right > bounds.right - 16
          ? target.right - bounds.right + 16
          : 0;
    if (delta) track.scrollBy({ left: delta, behavior: 'auto' });
  };

  // 如果没有自定义分类，则不渲染任何内容
  if (!customCategories || customCategories.length === 0) {
    return null;
  }

  return (
    <div className='f1-filter-rows'>
      {/* 两级选择器包装 */}
      <div className='f1-filter-rows f1-filter-rows--pair'>
        {/* 一级选择器 */}
        <div className='f1-filter-row f1-filter-row--primary'>
          <span className='f1-filter-label'>类型</span>
          <div
            className='f1-filter-track-wrap'
            data-has-more-left={primaryScrollCue.left ? 'true' : 'false'}
            data-has-more-right={primaryScrollCue.right ? 'true' : 'false'}
          >
            <div
              ref={primaryScrollContainerRef}
              className='f1-filter-track scrollbar-hide'
              onFocusCapture={revealFocusedFilter}
            >
              {renderCapsuleSelector(
                primaryOptions,
                primarySelection || primaryOptions[0]?.value,
                onPrimaryChange,
                true,
                '自定义分类类型'
              )}
            </div>
          </div>
        </div>

        {/* 二级选择器 */}
        {secondaryOptions.length > 0 && (
          <div className='f1-filter-row f1-filter-row--secondary'>
            <span className='f1-filter-label'>片单</span>
            <div className='f1-mobile-select-wrap md:hidden'>
              <select
                aria-label='自定义片单'
                value={secondarySelection || secondaryOptions[0]?.value || ''}
                onChange={(e) => onSecondaryChange(e.target.value)}
                className='f1-mobile-select'
              >
                {secondaryOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className='f1-mobile-select-chevron' size={15} aria-hidden='true' />
            </div>
            <div
              className='hidden md:block f1-filter-track-wrap'
              data-has-more-left={secondaryScrollCue.left ? 'true' : 'false'}
              data-has-more-right={secondaryScrollCue.right ? 'true' : 'false'}
            >
              <div
                ref={secondaryScrollContainerRef}
                className='f1-filter-track scrollbar-hide'
                onFocusCapture={revealFocusedFilter}
              >
                {renderCapsuleSelector(
                  secondaryOptions,
                  secondarySelection || secondaryOptions[0]?.value,
                  onSecondaryChange,
                  false,
                  '自定义片单'
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DoubanCustomSelector;
