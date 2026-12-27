'use client';

import { SlidersHorizontal, X } from 'lucide-react';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ApexButton } from '@/components/ui/ApexButton';
import { getFilterPopoverStyle } from '@/lib/filterPopover';

interface MultiLevelOption {
  label: string;
  value: string;
}

interface MultiLevelCategory {
  key: string;
  label: string;
  options: MultiLevelOption[];
  multiSelect?: boolean;
}

interface MultiLevelSelectorProps {
  onChange: (values: Record<string, string>) => void;
  contentType?: 'movie' | 'tv' | 'show' | 'anime-tv' | 'anime-movie';
}

const MultiLevelSelector: React.FC<MultiLevelSelectorProps> = ({
  onChange,
  contentType = 'movie',
}) => {
  const selectorId = useId();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileActiveTab, setMobileActiveTab] = useState<string>('');
  const [dropdownPosition, setDropdownPosition] = useState<React.CSSProperties>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const categoryRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);

  // 根据内容类型获取对应的类型选项
  const getTypeOptions = (
    contentType: 'movie' | 'tv' | 'show' | 'anime-tv' | 'anime-movie'
  ) => {
    const baseOptions = [{ label: '全部', value: 'all' }];

    switch (contentType) {
      case 'movie':
        return [
          ...baseOptions,
          { label: '喜剧', value: 'comedy' },
          { label: '爱情', value: 'romance' },
          { label: '动作', value: 'action' },
          { label: '科幻', value: 'sci-fi' },
          { label: '悬疑', value: 'suspense' },
          { label: '犯罪', value: 'crime' },
          { label: '惊悚', value: 'thriller' },
          { label: '冒险', value: 'adventure' },
          { label: '音乐', value: 'music' },
          { label: '历史', value: 'history' },
          { label: '奇幻', value: 'fantasy' },
          { label: '恐怖', value: 'horror' },
          { label: '战争', value: 'war' },
          { label: '传记', value: 'biography' },
          { label: '歌舞', value: 'musical' },
          { label: '武侠', value: 'wuxia' },
          { label: '情色', value: 'erotic' },
          { label: '灾难', value: 'disaster' },
          { label: '西部', value: 'western' },
          { label: '纪录片', value: 'documentary' },
          { label: '短片', value: 'short' },
        ];
      case 'tv':
        return [
          ...baseOptions,
          { label: '喜剧', value: 'comedy' },
          { label: '爱情', value: 'romance' },
          { label: '悬疑', value: 'suspense' },
          { label: '武侠', value: 'wuxia' },
          { label: '古装', value: 'costume' },
          { label: '家庭', value: 'family' },
          { label: '犯罪', value: 'crime' },
          { label: '科幻', value: 'sci-fi' },
          { label: '恐怖', value: 'horror' },
          { label: '历史', value: 'history' },
          { label: '战争', value: 'war' },
          { label: '动作', value: 'action' },
          { label: '冒险', value: 'adventure' },
          { label: '传记', value: 'biography' },
          { label: '剧情', value: 'drama' },
          { label: '奇幻', value: 'fantasy' },
          { label: '惊悚', value: 'thriller' },
          { label: '灾难', value: 'disaster' },
          { label: '歌舞', value: 'musical' },
          { label: '音乐', value: 'music' },
        ];
      case 'show':
        return [
          ...baseOptions,
          { label: '真人秀', value: 'reality' },
          { label: '脱口秀', value: 'talkshow' },
          { label: '音乐', value: 'music' },
          { label: '歌舞', value: 'musical' },
        ];
      case 'anime-tv':
      case 'anime-movie':
      default:
        return baseOptions;
    }
  };

  // 根据内容类型获取对应的地区选项
  const getRegionOptions = (
    contentType: 'movie' | 'tv' | 'show' | 'anime-tv' | 'anime-movie'
  ) => {
    const baseOptions = [{ label: '全部', value: 'all' }];

    switch (contentType) {
      case 'movie':
      case 'anime-movie':
        return [
          ...baseOptions,
          { label: '华语', value: 'chinese' },
          { label: '欧美', value: 'western' },
          { label: '韩国', value: 'korean' },
          { label: '日本', value: 'japanese' },
          { label: '中国大陆', value: 'mainland_china' },
          { label: '美国', value: 'usa' },
          { label: '中国香港', value: 'hong_kong' },
          { label: '中国台湾', value: 'taiwan' },
          { label: '英国', value: 'uk' },
          { label: '法国', value: 'france' },
          { label: '德国', value: 'germany' },
          { label: '意大利', value: 'italy' },
          { label: '西班牙', value: 'spain' },
          { label: '印度', value: 'india' },
          { label: '泰国', value: 'thailand' },
          { label: '俄罗斯', value: 'russia' },
          { label: '加拿大', value: 'canada' },
          { label: '澳大利亚', value: 'australia' },
          { label: '爱尔兰', value: 'ireland' },
          { label: '瑞典', value: 'sweden' },
          { label: '巴西', value: 'brazil' },
          { label: '丹麦', value: 'denmark' },
        ];
      case 'tv':
      case 'anime-tv':
      case 'show':
        return [
          ...baseOptions,
          { label: '华语', value: 'chinese' },
          { label: '欧美', value: 'western' },
          { label: '国外', value: 'foreign' },
          { label: '韩国', value: 'korean' },
          { label: '日本', value: 'japanese' },
          { label: '中国大陆', value: 'mainland_china' },
          { label: '中国香港', value: 'hong_kong' },
          { label: '美国', value: 'usa' },
          { label: '英国', value: 'uk' },
          { label: '泰国', value: 'thailand' },
          { label: '中国台湾', value: 'taiwan' },
          { label: '意大利', value: 'italy' },
          { label: '法国', value: 'france' },
          { label: '德国', value: 'germany' },
          { label: '西班牙', value: 'spain' },
          { label: '俄罗斯', value: 'russia' },
          { label: '瑞典', value: 'sweden' },
          { label: '巴西', value: 'brazil' },
          { label: '丹麦', value: 'denmark' },
          { label: '印度', value: 'india' },
          { label: '加拿大', value: 'canada' },
          { label: '爱尔兰', value: 'ireland' },
          { label: '澳大利亚', value: 'australia' },
        ];
      default:
        return baseOptions;
    }
  };

  const getLabelOptions = (
    contentType: 'movie' | 'tv' | 'show' | 'anime-tv' | 'anime-movie'
  ) => {
    const baseOptions = [{ label: '全部', value: 'all' }];
    switch (contentType) {
      case 'anime-movie':
        return [
          ...baseOptions,
          { label: '定格动画', value: 'stop_motion' },
          { label: '传记', value: 'biography' },
          { label: '美国动画', value: 'us_animation' },
          { label: '爱情', value: 'romance' },
          { label: '黑色幽默', value: 'dark_humor' },
          { label: '歌舞', value: 'musical' },
          { label: '儿童', value: 'children' },
          { label: '二次元', value: 'anime' },
          { label: '动物', value: 'animal' },
          { label: '青春', value: 'youth' },
          { label: '历史', value: 'history' },
          { label: '励志', value: 'inspirational' },
          { label: '恶搞', value: 'parody' },
          { label: '治愈', value: 'healing' },
          { label: '运动', value: 'sports' },
          { label: '后宫', value: 'harem' },
          { label: '情色', value: 'erotic' },
          { label: '人性', value: 'human_nature' },
          { label: '悬疑', value: 'suspense' },
          { label: '恋爱', value: 'love' },
          { label: '魔幻', value: 'fantasy' },
          { label: '科幻', value: 'sci_fi' },
        ];
      case 'anime-tv':
        return [
          ...baseOptions,
          { label: '黑色幽默', value: 'dark_humor' },
          { label: '历史', value: 'history' },
          { label: '歌舞', value: 'musical' },
          { label: '励志', value: 'inspirational' },
          { label: '恶搞', value: 'parody' },
          { label: '治愈', value: 'healing' },
          { label: '运动', value: 'sports' },
          { label: '后宫', value: 'harem' },
          { label: '情色', value: 'erotic' },
          { label: '国漫', value: 'chinese_anime' },
          { label: '人性', value: 'human_nature' },
          { label: '悬疑', value: 'suspense' },
          { label: '恋爱', value: 'love' },
          { label: '魔幻', value: 'fantasy' },
          { label: '科幻', value: 'sci_fi' },
        ];
      default:
        return baseOptions;
    }
  };

  // 根据内容类型获取对应的平台选项
  const getPlatformOptions = (
    contentType: 'movie' | 'tv' | 'show' | 'anime-tv' | 'anime-movie'
  ) => {
    const baseOptions = [{ label: '全部', value: 'all' }];

    switch (contentType) {
      case 'movie':
        return baseOptions; // 电影不需要平台选项
      case 'tv':
      case 'anime-tv':
      case 'show':
        return [
          ...baseOptions,
          { label: '腾讯视频', value: 'tencent' },
          { label: '爱奇艺', value: 'iqiyi' },
          { label: '优酷', value: 'youku' },
          { label: '湖南卫视', value: 'hunan_tv' },
          { label: 'Netflix', value: 'netflix' },
          { label: 'HBO', value: 'hbo' },
          { label: 'BBC', value: 'bbc' },
          { label: 'NHK', value: 'nhk' },
          { label: 'CBS', value: 'cbs' },
          { label: 'NBC', value: 'nbc' },
          { label: 'tvN', value: 'tvn' },
        ];
      default:
        return baseOptions;
    }
  };

  // 动态生成年份选项
  const currentYear = new Date().getFullYear();
  const currentDecade = Math.floor(currentYear / 10) * 10;
  const yearOptions: MultiLevelOption[] = [
    { label: '全部', value: 'all' },
    { label: `${currentDecade}年代`, value: `${currentDecade}s` },
  ];

  // 添加当前年份到当前年代的起始年份
  for (let year = currentYear; year >= currentDecade; year--) {
    yearOptions.push({ label: String(year), value: String(year) });
  }

  // 添加历史年代
  for (let decade = currentDecade - 10; decade >= 1960; decade -= 10) {
    yearOptions.push({ label: `${decade}年代`, value: `${decade}s` });
  }
  yearOptions.push({ label: '更早', value: 'earlier' });

  // 分类配置
  const categories: MultiLevelCategory[] = [
    ...(contentType !== 'anime-tv' && contentType !== 'anime-movie'
      ? [
        {
          key: 'type',
          label: '类型',
          options: getTypeOptions(contentType),
        },
      ]
      : [
        {
          key: 'label',
          label: '类型',
          options: getLabelOptions(contentType),
        },
      ]),
    {
      key: 'region',
      label: '地区',
      options: getRegionOptions(contentType),
    },
    {
      key: 'year',
      label: '年代',
      options: yearOptions,
    },
    // 只在电视剧和综艺时显示平台选项
    ...(contentType === 'tv' ||
      contentType === 'show' ||
      contentType === 'anime-tv'
      ? [
        {
          key: 'platform',
          label: '平台',
          options: getPlatformOptions(contentType),
        },
      ]
      : []),
    {
      key: 'sort',
      label: '排序',
      options: [
        { label: '综合排序', value: 'T' },
        { label: '近期热度', value: 'U' },
        {
          label:
            contentType === 'tv' || contentType === 'show'
              ? '首播时间'
              : '首映时间',
          value: 'R',
        },
        { label: '高分优先', value: 'S' },
      ],
    },
  ];

  // 计算下拉框位置
  const calculateDropdownPosition = (categoryKey: string) => {
    const element = categoryRefs.current[categoryKey];
    if (element) {
      setDropdownPosition(getFilterPopoverStyle(element, {
        width: 300, tabletWidth: 480, desktopMaxWidth: 600, maxHeight: 420, heightRatio: 0.56,
      }));
    }
  };

  // 处理分类点击
  const handleCategoryClick = (categoryKey: string) => {
    if (activeCategory === categoryKey) {
      setActiveCategory(null);
    } else {
      setActiveCategory(categoryKey);
      calculateDropdownPosition(categoryKey);
    }
  };

  // 处理选项选择
  const emitSelection = (nextValues: Record<string, string>) => {
    setValues(nextValues);

    // 构建传递给父组件的值，排序传递 value，其他传递 label
    const selectionsForParent: Record<string, string> = {
      type: 'all',
      region: 'all',
      year: 'all',
      platform: 'all',
      label: 'all',
      sort: 'T',
    };

    Object.entries(nextValues).forEach(([key, value]) => {
      if (value && value !== 'all' && (key !== 'sort' || value !== 'T')) {
        const category = categories.find((cat) => cat.key === key);
        if (category) {
          const option = category.options.find((opt) => opt.value === value);
          if (option) {
            // 排序传递 value，其他传递 label
            selectionsForParent[key] =
              key === 'sort' ? option.value : option.label;
          }
        }
      }
    });

    onChange(selectionsForParent);
  };

  const handleOptionSelect = (
    categoryKey: string,
    optionValue: string,
    keepSheetOpen = false
  ) => {
    const newValues = {
      ...values,
      [categoryKey]: optionValue,
    };

    emitSelection(newValues);

    if (!keepSheetOpen) {
      setActiveCategory(null);
      categoryRefs.current[categoryKey]
        ?.querySelector<HTMLButtonElement>('button')
        ?.focus({ preventScroll: true });
    }
  };

  const handleResetAll = () => {
    emitSelection({});
  };

  // 手机端抽屉开启时锁定页面滚动并支持 Escape 关闭
  useEffect(() => {
    if (!mobileSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileSheetOpen(false);
        mobileTriggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileSheetOpen]);

  // 获取显示文本
  const getDisplayText = (categoryKey: string) => {
    const category = categories.find((cat) => cat.key === categoryKey);
    if (!category) return '';

    const value = values[categoryKey];

    if (
      !value ||
      value === 'all' ||
      (categoryKey === 'sort' && value === 'T')
    ) {
      return category.label;
    }
    const option = category.options.find((opt) => opt.value === value);
    return option?.label || category.label;
  };

  // 检查是否为默认值
  const isDefaultValue = (categoryKey: string) => {
    const value = values[categoryKey];
    return (
      !value || value === 'all' || (categoryKey === 'sort' && value === 'T')
    );
  };

  const activeFilterCount = categories.reduce(
    (count, cat) => count + (isDefaultValue(cat.key) ? 0 : 1),
    0
  );

  // 检查选项是否被选中
  const isOptionSelected = (categoryKey: string, optionValue: string) => {
    let value = values[categoryKey];
    if (value === undefined) {
      value = 'all';
      if (categoryKey === 'sort') {
        value = 'T';
      }
    }
    return value === optionValue;
  };

  // 监听滚动和窗口大小变化事件
  useEffect(() => {
    const handleScroll = (event: Event) => {
      // 面板内部滚动保留打开状态，页面和筛选轨道滚动时关闭。
      if (
        event.target instanceof Node &&
        dropdownRef.current?.contains(event.target)
      ) return;
      if (activeCategory) {
        setActiveCategory(null);
      }
    };

    const handleResize = () => {
      if (activeCategory) {
        calculateDropdownPosition(activeCategory);
      }
    };

    document.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('scroll', handleResize);
    return () => {
      document.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('scroll', handleResize);
    };
  }, [activeCategory]);

  // 点击外部或按 Escape 关闭下拉框
  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        !Object.values(categoryRefs.current).some(
          (ref) => ref && ref.contains(event.target as Node)
        )
      ) {
        setActiveCategory(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && activeCategory) {
        const triggerButton =
          categoryRefs.current[activeCategory]?.querySelector<HTMLButtonElement>(
            'button'
          );
        setActiveCategory(null);
        triggerButton?.focus({ preventScroll: true });
      }
    };

    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeCategory]);

  // Portal options enter the keyboard flow at the selected item.
  useEffect(() => {
    if (!activeCategory) return;
    const frame = window.requestAnimationFrame(() => {
      const option =
        dropdownRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
        dropdownRef.current?.querySelector<HTMLButtonElement>('[role="option"]');
      option?.focus({ preventScroll: true });
      if (option && dropdownRef.current) {
        dropdownRef.current.scrollTop = Math.max(0, option.offsetTop - 8);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeCategory]);

  const handleOptionsKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')
    );
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = Math.min(index + 1, options.length - 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = Math.max(index - 1, 0);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    else if (event.key === 'Tab' && activeCategory) {
      // Restore the trigger before native Tab advances through the page.
      categoryRefs.current[activeCategory]
        ?.querySelector<HTMLButtonElement>('button')
        ?.focus({ preventScroll: true });
      setActiveCategory(null);
      return;
    } else return;
    event.preventDefault();
    options[next]?.focus();
  };

  const currentMobileTab =
    categories.some((cat) => cat.key === mobileActiveTab)
      ? mobileActiveTab
      : categories[0]?.key || '';

  return (
    <>
      {/* 手机端（<768px）：收纳为单个「筛选」触发按钮，打开底部抽屉 */}
      <div className='md:hidden inline-flex items-center'>
        <ApexButton
          ref={mobileTriggerRef}
          type='button'
          tone={activeFilterCount > 0 ? 'primary' : 'surface'}
          size='sm'
          pull={false}
          onClick={() => {
            setMobileActiveTab(currentMobileTab);
            setMobileSheetOpen(true);
          }}
          aria-expanded={mobileSheetOpen}
          aria-haspopup='dialog'
          aria-label='筛选与排序'
          className='f1-douban-mobile-filter-btn'
          icon={<SlidersHorizontal aria-hidden='true' />}
          iconPosition='start'
        >
          {activeFilterCount > 0 ? `筛选 · ${activeFilterCount}` : '筛选'}
        </ApexButton>
      </div>

      {/* 桌面端与平板端（>=768px）：保持原有胶囊筛选栏 */}
      <div className='hidden md:inline-flex relative items-center gap-1.5 sm:gap-2 p-0.5'>
        {categories.map((category) => {
          const isOpen = activeCategory === category.key;
          const isModified = !isDefaultValue(category.key);
          return (
            <div
              key={category.key}
              ref={(el) => {
                categoryRefs.current[category.key] = el;
              }}
              className='relative shrink-0'
            >
              <ApexButton
                type='button'
                tone={isOpen || isModified ? 'primary' : 'surface'}
                size='sm'
                pull={false}
                onClick={() => handleCategoryClick(category.key)}
                aria-expanded={isOpen}
                aria-haspopup='listbox'
                aria-controls={isOpen ? `${selectorId}-options` : undefined}
                className='relative z-10'
                icon={
                  <svg
                    className={`transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                    aria-hidden='true'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M19 9l-7 7-7-7'
                    />
                  </svg>
                }
                iconPosition='end'
              >
                {getDisplayText(category.key)}
              </ApexButton>
            </div>
          );
        })}
      </div>

      {/* 手机端底部筛选抽屉 */}
      {mobileSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className='f1-douban-sheet-scrim ptv-scrim-in'
              onClick={() => setMobileSheetOpen(false)}
              aria-hidden='true'
            />
            <div
              role='dialog'
              aria-modal='true'
              aria-label='内容筛选与排序'
              className='f1-douban-sheet ptv-sheet-in'
            >
              <header className='f1-douban-sheet-head'>
                <strong>筛选与排序</strong>
                <div className='flex items-center gap-1'>
                  {activeFilterCount > 0 && (
                    <button
                      type='button'
                      onClick={handleResetAll}
                      className='f1-douban-sheet-reset'
                    >
                      重置
                    </button>
                  )}
                  <button
                    type='button'
                    onClick={() => setMobileSheetOpen(false)}
                    aria-label='关闭筛选'
                    className='f1-douban-sheet-close'
                  >
                    <X size={18} aria-hidden='true' />
                  </button>
                </div>
              </header>
              <div className='f1-douban-sheet-tabs scrollbar-hide' role='tablist' aria-label='筛选维度'>
                {categories.map((category) => {
                  const isTabActive = currentMobileTab === category.key;
                  const isModified = !isDefaultValue(category.key);
                  return (
                    <button
                      key={category.key}
                      type='button'
                      role='tab'
                      aria-selected={isTabActive}
                      onClick={() => setMobileActiveTab(category.key)}
                      className='f1-douban-sheet-tab'
                      data-active={isTabActive ? 'true' : undefined}
                    >
                      <span>{category.label}</span>
                      {isModified && <span className='f1-douban-sheet-dot' aria-hidden='true' />}
                    </button>
                  );
                })}
              </div>
              <div className='f1-douban-sheet-options'>
                {categories
                  .find((cat) => cat.key === currentMobileTab)
                  ?.options.map((option) => {
                    const selected = isOptionSelected(currentMobileTab, option.value);
                    return (
                      <button
                        type='button'
                        key={option.value}
                        data-selected={selected ? 'true' : undefined}
                        aria-pressed={selected}
                        onClick={() =>
                          handleOptionSelect(currentMobileTab, option.value, true)
                        }
                      >
                        {option.label}
                      </button>
                    );
                  })}
              </div>
              <footer className='f1-douban-sheet-foot'>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  className='w-full'
                  onClick={() => setMobileSheetOpen(false)}
                >
                  完成
                </ApexButton>
              </footer>
            </div>
          </>,
          document.body
        )}

      {/* 展开的筛选选项 - 桌面端与平板端悬浮显示 */}
      {activeCategory &&
        createPortal(
          <div
            ref={dropdownRef}
            id={`${selectorId}-options`}
            role='listbox'
            onKeyDown={handleOptionsKeyDown}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (
                next &&
                !event.currentTarget.contains(next) &&
                !Object.values(categoryRefs.current).some((element) => element?.contains(next))
              ) {
                setActiveCategory(null);
              }
            }}
            aria-label={
              categories.find((cat) => cat.key === activeCategory)?.label ||
              '筛选项'
            }
            className='ptv-popover ptv-pop-in f1-discovery-options fixed z-[9999] overflow-y-auto rounded-xl border'
            style={dropdownPosition}
          >
            <div className='p-2.5 sm:p-3.5'>
              <div className='grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1.5 sm:gap-2'>
                {categories
                  .find((cat) => cat.key === activeCategory)
                  ?.options.map((option) => {
                    const selected = isOptionSelected(
                      activeCategory,
                      option.value
                    );
                    return (
                      <button
                        type='button'
                        role='option'
                        aria-selected={selected}
                        tabIndex={selected ? 0 : -1}
                        key={option.value}
                        onClick={() =>
                          handleOptionSelect(activeCategory, option.value)
                        }
                        className={`min-h-[36px] px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm rounded-lg border transition-colors duration-150 text-left ${
                          selected
                            ? 'border-apex-accent/40 bg-apex-selected text-apex-accent font-semibold'
                            : 'border-transparent text-apex-text hover:bg-apex-soft'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default MultiLevelSelector;
