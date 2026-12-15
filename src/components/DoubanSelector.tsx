/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';

import MultiLevelSelector from './MultiLevelSelector';
import WeekdaySelector from './WeekdaySelector';

interface FilterScrollTrackProps {
  children: React.ReactNode;
  activeKey?: string;
}

const FilterScrollTrack: React.FC<FilterScrollTrackProps> = ({
  children,
  activeKey,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [scrollCue, setScrollCue] = useState({ left: false, right: false });

  const updateScrollCue = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
    setScrollCue((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    updateScrollCue();
    el.addEventListener('scroll', updateScrollCue, { passive: true });
    window.addEventListener('resize', updateScrollCue);

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(updateScrollCue);
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);

    return () => {
      el.removeEventListener('scroll', updateScrollCue);
      window.removeEventListener('resize', updateScrollCue);
      observer?.disconnect();
    };
  }, [updateScrollCue, activeKey]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const rafId = window.requestAnimationFrame(() => {
      updateScrollCue();
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const activeBtn = el.querySelector<HTMLElement>(
        'button[aria-pressed="true"]'
      );
      if (!activeBtn) return;

      const trackRect = el.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      const pad = 16;
      if (btnRect.left < trackRect.left + pad || btnRect.right > trackRect.right - pad) {
        const targetLeft = Math.max(
          0,
          Math.min(
            el.scrollWidth - el.clientWidth,
            el.scrollLeft + (btnRect.left - trackRect.left) - el.clientWidth / 2 + btnRect.width / 2
          )
        );
        el.scrollTo({ left: targetLeft, behavior: smoothScrollBehavior() });
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [activeKey, updateScrollCue]);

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

  return (
    <div
      className='f1-filter-track-wrap'
      data-has-more-left={scrollCue.left ? 'true' : 'false'}
      data-has-more-right={scrollCue.right ? 'true' : 'false'}
    >
      <div
        ref={trackRef}
        className='f1-filter-track scrollbar-hide'
        onFocusCapture={revealFocusedFilter}
      >
        {children}
      </div>
    </div>
  );
};

interface SelectorOption {
  label: string;
  value: string;
}

interface DoubanSelectorProps {
  type: 'movie' | 'tv' | 'show' | 'anime';
  primarySelection?: string;
  secondarySelection?: string;
  onPrimaryChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
  onMultiLevelChange?: (values: Record<string, string>) => void;
  onWeekdayChange: (weekday: string) => void;
  /** 「每日放送」的展示视图：卡片网格 / 时刻表时间轴 */
  viewMode?: 'grid' | 'schedule';
  onViewModeChange?: (viewMode: 'grid' | 'schedule') => void;
}

const DoubanSelector: React.FC<DoubanSelectorProps> = ({
  type,
  primarySelection,
  secondarySelection,
  onPrimaryChange,
  onSecondaryChange,
  onMultiLevelChange,
  onWeekdayChange,
  viewMode = 'grid',
  onViewModeChange,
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

  // 电影的一级选择器选项
  const moviePrimaryOptions: SelectorOption[] = [
    { label: '全部', value: '全部' },
    { label: '热门电影', value: '热门' },
    { label: '最新电影', value: '最新' },
    { label: '豆瓣高分', value: '豆瓣高分' },
    { label: '冷门佳片', value: '冷门佳片' },
  ];

  // 电影的二级选择器选项
  const movieSecondaryOptions: SelectorOption[] = [
    { label: '全部', value: '全部' },
    { label: '华语', value: '华语' },
    { label: '欧美', value: '欧美' },
    { label: '韩国', value: '韩国' },
    { label: '日本', value: '日本' },
  ];

  // 电视剧一级选择器选项
  const tvPrimaryOptions: SelectorOption[] = [
    { label: '全部', value: '全部' },
    { label: '最近热门', value: '最近热门' },
  ];

  // 电视剧二级选择器选项
  const tvSecondaryOptions: SelectorOption[] = [
    { label: '全部', value: 'tv' },
    { label: '国产', value: 'tv_domestic' },
    { label: '欧美', value: 'tv_american' },
    { label: '日本', value: 'tv_japanese' },
    { label: '韩国', value: 'tv_korean' },
    { label: '动漫', value: 'tv_animation' },
    { label: '纪录片', value: 'tv_documentary' },
  ];

  // 综艺一级选择器选项
  const showPrimaryOptions: SelectorOption[] = [
    { label: '全部', value: '全部' },
    { label: '最近热门', value: '最近热门' },
  ];

  // 综艺二级选择器选项
  const showSecondaryOptions: SelectorOption[] = [
    { label: '全部', value: 'show' },
    { label: '国内', value: 'show_domestic' },
    { label: '国外', value: 'show_foreign' },
  ];

  // 动漫一级选择器选项
  const animePrimaryOptions: SelectorOption[] = [
    { label: '每日放送', value: '每日放送' },
    { label: '番剧', value: '番剧' },
    { label: '剧场版', value: '剧场版' },
  ];

  const scheduleValue = '__schedule__';
  const animeSelectorOptions: SelectorOption[] = [
    { label: '每日放送', value: '每日放送' },
    { label: '时刻表', value: scheduleValue },
    { label: '番剧', value: '番剧' },
    { label: '剧场版', value: '剧场版' },
  ];

  // 处理多级选择器变化
  const handleMultiLevelChange = (values: Record<string, string>) => {
    onMultiLevelChange?.(values);
  };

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
    if (type === 'movie') {
      const activeIndex = moviePrimaryOptions.findIndex(
        (opt) =>
          opt.value === (primarySelection || moviePrimaryOptions[0].value)
      );
      updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
    } else if (type === 'tv') {
      const activeIndex = tvPrimaryOptions.findIndex(
        (opt) => opt.value === (primarySelection || tvPrimaryOptions[1].value)
      );
      updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
    } else if (type === 'anime') {
      const activeValue =
        primarySelection === '每日放送' && viewMode === 'schedule'
          ? scheduleValue
          : primarySelection || animePrimaryOptions[0].value;
      const activeIndex = animeSelectorOptions.findIndex(
        (opt) => opt.value === activeValue
      );
      updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
    } else if (type === 'show') {
      const activeIndex = showPrimaryOptions.findIndex(
        (opt) => opt.value === (primarySelection || showPrimaryOptions[1].value)
      );
      updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
    }

    // 副选择器初始位置
    let secondaryActiveIndex = -1;
    if (type === 'movie') {
      secondaryActiveIndex = movieSecondaryOptions.findIndex(
        (opt) =>
          opt.value === (secondarySelection || movieSecondaryOptions[0].value)
      );
    } else if (type === 'tv') {
      secondaryActiveIndex = tvSecondaryOptions.findIndex(
        (opt) =>
          opt.value === (secondarySelection || tvSecondaryOptions[0].value)
      );
    } else if (type === 'show') {
      secondaryActiveIndex = showSecondaryOptions.findIndex(
        (opt) =>
          opt.value === (secondarySelection || showSecondaryOptions[0].value)
      );
    }

    if (secondaryActiveIndex >= 0) {
      updateIndicatorPosition(
        secondaryActiveIndex,
        secondaryContainerRef,
        secondaryButtonRefs,
        setSecondaryIndicatorStyle
      );
    }
  }, [type]); // 只在type变化时重新计算

  // 监听主选择器变化
  useEffect(() => {
    if (type === 'movie') {
      const activeIndex = moviePrimaryOptions.findIndex(
        (opt) => opt.value === primarySelection
      );
      const cleanup = updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
      return cleanup;
    } else if (type === 'tv') {
      const activeIndex = tvPrimaryOptions.findIndex(
        (opt) => opt.value === primarySelection
      );
      const cleanup = updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
      return cleanup;
    } else if (type === 'anime') {
      const activeValue =
        primarySelection === '每日放送' && viewMode === 'schedule'
          ? scheduleValue
          : primarySelection;
      const activeIndex = animeSelectorOptions.findIndex(
        (opt) => opt.value === activeValue
      );
      const cleanup = updateIndicatorPosition(
        activeIndex,
        primaryContainerRef,
        primaryButtonRefs,
        setPrimaryIndicatorStyle
      );
      return cleanup;
    } else if (type === 'show') {
      const activeIndex = showPrimaryOptions.findIndex(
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
  }, [primarySelection, viewMode]);

  // 监听副选择器变化
  useEffect(() => {
    let activeIndex = -1;
    let options: SelectorOption[] = [];

    if (type === 'movie') {
      activeIndex = movieSecondaryOptions.findIndex(
        (opt) => opt.value === secondarySelection
      );
      options = movieSecondaryOptions;
    } else if (type === 'tv') {
      activeIndex = tvSecondaryOptions.findIndex(
        (opt) => opt.value === secondarySelection
      );
      options = tvSecondaryOptions;
    } else if (type === 'show') {
      activeIndex = showSecondaryOptions.findIndex(
        (opt) => opt.value === secondarySelection
      );
      options = showSecondaryOptions;
    }

    if (options.length > 0) {
      const cleanup = updateIndicatorPosition(
        activeIndex,
        secondaryContainerRef,
        secondaryButtonRefs,
        setSecondaryIndicatorStyle
      );
      return cleanup;
    }
  }, [secondarySelection]);

  // 视口或侧边栏宽度变化时同步更新胶囊指示器位置
  useEffect(() => {
    const syncIndicators = () => {
      if (type === 'movie') {
        const pIdx = moviePrimaryOptions.findIndex(
          (opt) => opt.value === (primarySelection || moviePrimaryOptions[0].value)
        );
        updateIndicatorPosition(pIdx, primaryContainerRef, primaryButtonRefs, setPrimaryIndicatorStyle);
        const sIdx = movieSecondaryOptions.findIndex(
          (opt) => opt.value === (secondarySelection || movieSecondaryOptions[0].value)
        );
        if (sIdx >= 0) updateIndicatorPosition(sIdx, secondaryContainerRef, secondaryButtonRefs, setSecondaryIndicatorStyle);
      } else if (type === 'tv') {
        const pIdx = tvPrimaryOptions.findIndex(
          (opt) => opt.value === (primarySelection || tvPrimaryOptions[1].value)
        );
        updateIndicatorPosition(pIdx, primaryContainerRef, primaryButtonRefs, setPrimaryIndicatorStyle);
        const sIdx = tvSecondaryOptions.findIndex(
          (opt) => opt.value === (secondarySelection || tvSecondaryOptions[0].value)
        );
        if (sIdx >= 0) updateIndicatorPosition(sIdx, secondaryContainerRef, secondaryButtonRefs, setSecondaryIndicatorStyle);
      } else if (type === 'anime') {
        const activeValue =
          primarySelection === '每日放送' && viewMode === 'schedule'
            ? scheduleValue
            : primarySelection || animePrimaryOptions[0].value;
        const pIdx = animeSelectorOptions.findIndex((opt) => opt.value === activeValue);
        updateIndicatorPosition(pIdx, primaryContainerRef, primaryButtonRefs, setPrimaryIndicatorStyle);
      } else if (type === 'show') {
        const pIdx = showPrimaryOptions.findIndex(
          (opt) => opt.value === (primarySelection || showPrimaryOptions[1].value)
        );
        updateIndicatorPosition(pIdx, primaryContainerRef, primaryButtonRefs, setPrimaryIndicatorStyle);
        const sIdx = showSecondaryOptions.findIndex(
          (opt) => opt.value === (secondarySelection || showSecondaryOptions[0].value)
        );
        if (sIdx >= 0) updateIndicatorPosition(sIdx, secondaryContainerRef, secondaryButtonRefs, setSecondaryIndicatorStyle);
      }
    };

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncIndicators);
    if (primaryContainerRef.current) observer?.observe(primaryContainerRef.current);
    if (secondaryContainerRef.current) observer?.observe(secondaryContainerRef.current);
    window.addEventListener('resize', syncIndicators);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncIndicators);
    };
  }, [type, primarySelection, secondarySelection, viewMode]);

  // 渲染胶囊式选择器
  const renderCapsuleSelector = (
    options: SelectorOption[],
    activeValue: string | undefined,
    onChange: (value: string) => void,
    isPrimary = false
  ) => {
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

  return (
    <div className='f1-filter-rows'>
      {/* 电影类型 - 显示两级选择器 */}
      {type === 'movie' && (
        <div className='f1-filter-rows'>
          {/* 一级选择器 */}
          <div className='f1-filter-row'>
            <span className='f1-filter-label'>分类</span>
            <FilterScrollTrack activeKey={`movie-p-${primarySelection || moviePrimaryOptions[0].value}`}>
              {renderCapsuleSelector(
                moviePrimaryOptions,
                primarySelection || moviePrimaryOptions[0].value,
                onPrimaryChange,
                true
              )}
            </FilterScrollTrack>
          </div>

          {/* 二级选择器 - 只在非"全部"时显示 */}
          {primarySelection !== '全部' ? (
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>地区</span>
              <FilterScrollTrack activeKey={`movie-s-${secondarySelection || movieSecondaryOptions[0].value}`}>
                {renderCapsuleSelector(
                  movieSecondaryOptions,
                  secondarySelection || movieSecondaryOptions[0].value,
                  onSecondaryChange,
                  false
                )}
              </FilterScrollTrack>
            </div>
          ) : (
            /* 多级选择器 - 只在选中"全部"时显示 */
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>筛选</span>
              <FilterScrollTrack activeKey={`movie-m-${primarySelection}`}>
                <MultiLevelSelector
                  key={`${type}-${primarySelection}`}
                  onChange={handleMultiLevelChange}
                  contentType={type}
                />
              </FilterScrollTrack>
            </div>
          )}
        </div>
      )}

      {/* 电视剧类型 - 显示两级选择器 */}
      {type === 'tv' && (
        <div className='f1-filter-rows'>
          {/* 一级选择器 */}
          <div className='f1-filter-row'>
            <span className='f1-filter-label'>分类</span>
            <FilterScrollTrack activeKey={`tv-p-${primarySelection || tvPrimaryOptions[1].value}`}>
              {renderCapsuleSelector(
                tvPrimaryOptions,
                primarySelection || tvPrimaryOptions[1].value,
                onPrimaryChange,
                true
              )}
            </FilterScrollTrack>
          </div>

          {/* 二级选择器 - 只在选中"最近热门"时显示，选中"全部"时显示多级选择器 */}
          {(primarySelection || tvPrimaryOptions[1].value) === '最近热门' ? (
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>类型</span>
              <FilterScrollTrack activeKey={`tv-s-${secondarySelection || tvSecondaryOptions[0].value}`}>
                {renderCapsuleSelector(
                  tvSecondaryOptions,
                  secondarySelection || tvSecondaryOptions[0].value,
                  onSecondaryChange,
                  false
                )}
              </FilterScrollTrack>
            </div>
          ) : (primarySelection || tvPrimaryOptions[1].value) === '全部' ? (
            /* 多级选择器 - 只在选中"全部"时显示 */
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>筛选</span>
              <FilterScrollTrack activeKey={`tv-m-${primarySelection}`}>
                <MultiLevelSelector
                  key={`${type}-${primarySelection}`}
                  onChange={handleMultiLevelChange}
                  contentType={type}
                />
              </FilterScrollTrack>
            </div>
          ) : null}
        </div>
      )}

      {/* 动漫类型 - 显示一级选择器和多级选择器 */}
      {type === 'anime' && (
        <div className='f1-filter-rows'>
          <div className='f1-filter-row'>
            <span className='f1-filter-label'>分类</span>
            <FilterScrollTrack
              activeKey={`anime-p-${
                primarySelection === '每日放送' && viewMode === 'schedule'
                  ? scheduleValue
                  : primarySelection || animePrimaryOptions[0].value
              }`}
            >
              {renderCapsuleSelector(
                animeSelectorOptions,
                primarySelection === '每日放送' && viewMode === 'schedule'
                  ? scheduleValue
                  : primarySelection || animePrimaryOptions[0].value,
                (value) => {
                  if (value === scheduleValue) {
                    onPrimaryChange('每日放送');
                    onViewModeChange?.('schedule');
                    return;
                  }
                  onPrimaryChange(value);
                  onViewModeChange?.('grid');
                },
                true
              )}
            </FilterScrollTrack>
          </div>

          {/* 筛选部分 - 根据一级选择器显示不同内容 */}
          {(primarySelection || animePrimaryOptions[0].value) === '每日放送' ? (
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>星期</span>
              <FilterScrollTrack activeKey={`anime-weekday-${primarySelection}`}>
                <WeekdaySelector onWeekdayChange={onWeekdayChange} />
              </FilterScrollTrack>
            </div>
          ) : (
            // 其他分类下显示原有的筛选功能
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>筛选</span>
              <FilterScrollTrack activeKey={`anime-m-${primarySelection}`}>
                {(primarySelection || animePrimaryOptions[0].value) ===
                '番剧' ? (
                  <MultiLevelSelector
                    key={`anime-tv-${primarySelection}`}
                    onChange={handleMultiLevelChange}
                    contentType='anime-tv'
                  />
                ) : (
                  <MultiLevelSelector
                    key={`anime-movie-${primarySelection}`}
                    onChange={handleMultiLevelChange}
                    contentType='anime-movie'
                  />
                )}
              </FilterScrollTrack>
            </div>
          )}
        </div>
      )}

      {/* 综艺类型 - 显示两级选择器 */}
      {type === 'show' && (
        <div className='f1-filter-rows'>
          {/* 一级选择器 */}
          <div className='f1-filter-row'>
            <span className='f1-filter-label'>分类</span>
            <FilterScrollTrack activeKey={`show-p-${primarySelection || showPrimaryOptions[1].value}`}>
              {renderCapsuleSelector(
                showPrimaryOptions,
                primarySelection || showPrimaryOptions[1].value,
                onPrimaryChange,
                true
              )}
            </FilterScrollTrack>
          </div>

          {/* 二级选择器 - 只在选中"最近热门"时显示，选中"全部"时显示多级选择器 */}
          {(primarySelection || showPrimaryOptions[1].value) === '最近热门' ? (
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>类型</span>
              <FilterScrollTrack activeKey={`show-s-${secondarySelection || showSecondaryOptions[0].value}`}>
                {renderCapsuleSelector(
                  showSecondaryOptions,
                  secondarySelection || showSecondaryOptions[0].value,
                  onSecondaryChange,
                  false
                )}
              </FilterScrollTrack>
            </div>
          ) : (primarySelection || showPrimaryOptions[1].value) === '全部' ? (
            /* 多级选择器 - 只在选中"全部"时显示 */
            <div className='f1-filter-row'>
              <span className='f1-filter-label'>筛选</span>
              <FilterScrollTrack activeKey={`show-m-${primarySelection}`}>
                <MultiLevelSelector
                  key={`${type}-${primarySelection}`}
                  onChange={handleMultiLevelChange}
                  contentType={type}
                />
              </FilterScrollTrack>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

export default DoubanSelector;
