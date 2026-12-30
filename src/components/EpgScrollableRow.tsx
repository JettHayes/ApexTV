'use client';

/* eslint-disable react-hooks/exhaustive-deps */

import { BarChart3,Clock, List, Target, Tv } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';
import { formatTimeToHHMM, parseCustomTimeFormat } from '@/lib/time';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

interface EpgProgram {
  start: string;
  end: string;
  title: string;
}

interface EpgScrollableRowProps {
  programs: EpgProgram[];
  currentTime?: Date;
  isLoading?: boolean;
  compact?: boolean;
}

type ViewMode = 'list' | 'timeline';

export default function EpgScrollableRow({
  programs,
  currentTime = new Date(),
  isLoading = false,
  compact = false,
}: EpgScrollableRowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const timelineHorizontalRef = useRef<HTMLDivElement>(null);
  const timelineVerticalRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [currentPlayingIndex, setCurrentPlayingIndex] = useState<number>(-1);
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  // 处理滚轮事件，实现横向滚动
  const handleWheel = (e: WheelEvent) => {
    if (isHovered && containerRef.current) {
      e.preventDefault(); // 阻止默认的竖向滚动

      const container = containerRef.current;
      const scrollAmount = e.deltaY * 4; // 增加滚动速度

      // 根据滚轮方向进行横向滚动
      container.scrollBy({
        left: scrollAmount,
        behavior: smoothScrollBehavior()
      });
    }
  };

  // 阻止页面竖向滚动
  const preventPageScroll = (e: WheelEvent) => {
    if (isHovered) {
      e.preventDefault();
    }
  };

  // 自动滚动到正在播放的节目（列表视图）
  const scrollToCurrentProgram = () => {
    if (containerRef.current) {
      const currentProgramIndex = programs.findIndex(program => isCurrentlyPlaying(program));
      if (currentProgramIndex !== -1) {
        const programElement = containerRef.current.children[currentProgramIndex] as HTMLElement;
        if (programElement) {
          const container = containerRef.current;
          const programLeft = programElement.offsetLeft;
          const containerWidth = container.clientWidth;
          const programWidth = programElement.offsetWidth;

          // 计算滚动位置，使正在播放的节目居中显示
          const scrollLeft = programLeft - (containerWidth / 2) + (programWidth / 2);

          container.scrollTo({
            left: Math.max(0, scrollLeft),
            behavior: smoothScrollBehavior()
          });
        }
      }
    }
  };

  // 自动滚动到正在播放的节目（时间线视图）
  const scrollToCurrentProgramTimeline = () => {
    const currentProgramIndex = programs.findIndex(program => isCurrentlyPlaying(program));
    if (currentProgramIndex === -1) return;

    // 横向时间线
    if (timelineHorizontalRef.current && !compact && window.innerWidth >= 768) {
      const programElement = timelineHorizontalRef.current.children[currentProgramIndex] as HTMLElement;
      if (programElement) {
        const container = timelineHorizontalRef.current;
        const programLeft = programElement.offsetLeft;
        const containerWidth = container.clientWidth;
        const programWidth = programElement.offsetWidth;

        const scrollLeft = programLeft - (containerWidth / 2) + (programWidth / 2);

        container.scrollTo({
          left: Math.max(0, scrollLeft),
          behavior: smoothScrollBehavior()
        });
      }
    }
    // 竖向时间线
    else if (timelineVerticalRef.current) {
      const programElement = timelineVerticalRef.current.children[currentProgramIndex] as HTMLElement;
      if (programElement) {
        // 找到包含滚动的父容器
        const scrollContainer = timelineVerticalRef.current.parentElement;
        if (scrollContainer) {
          const programTop = programElement.offsetTop;
          const containerHeight = scrollContainer.clientHeight;
          const programHeight = programElement.offsetHeight;

          const scrollTop = programTop - (containerHeight / 2) + (programHeight / 2);

          scrollContainer.scrollTo({
            top: Math.max(0, scrollTop),
            behavior: smoothScrollBehavior()
          });
        }
      }
    }
  };

  useEffect(() => {
    if (isHovered) {
      // 鼠标悬停时阻止页面滚动
      document.addEventListener('wheel', preventPageScroll, { passive: false });
      document.addEventListener('wheel', handleWheel, { passive: false });
    } else {
      // 鼠标离开时恢复页面滚动
      document.removeEventListener('wheel', preventPageScroll);
      document.removeEventListener('wheel', handleWheel);
    }

    return () => {
      document.removeEventListener('wheel', preventPageScroll);
      document.removeEventListener('wheel', handleWheel);
    };
  }, [isHovered]);

  // 组件加载后自动滚动到正在播放的节目
  useEffect(() => {
    // 延迟执行，确保DOM完全渲染
    const timer = setTimeout(() => {
      // 初始化当前正在播放的节目索引
      const initialPlayingIndex = programs.findIndex(program => isCurrentlyPlaying(program));
      setCurrentPlayingIndex(initialPlayingIndex);
      scrollToCurrentProgram();
    }, 100);

    return () => clearTimeout(timer);
  }, [programs, currentTime]);

  // 定时刷新正在播放状态
  useEffect(() => {
    // 每分钟刷新一次正在播放状态
    const interval = setInterval(() => {
      // 更新当前正在播放的节目索引
      const newPlayingIndex = programs.findIndex(program => {
        try {
          const start = parseCustomTimeFormat(program.start);
          const end = parseCustomTimeFormat(program.end);
          return currentTime >= start && currentTime < end;
        } catch {
          return false;
        }
      });

      if (newPlayingIndex !== currentPlayingIndex) {
        setCurrentPlayingIndex(newPlayingIndex);
        // 如果正在播放的节目发生变化，自动滚动到新位置
        scrollToCurrentProgram();
      }
    }, 60000); // 60秒 = 1分钟

    return () => clearInterval(interval);
  }, [programs, currentTime, currentPlayingIndex]);

  // 切换视图时自动跳转到当前播放位置
  useEffect(() => {
    // 延迟执行，确保DOM完全渲染
    const timer = setTimeout(() => {
      if (viewMode === 'list') {
        scrollToCurrentProgram();
      } else if (viewMode === 'timeline') {
        scrollToCurrentProgramTimeline();
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [viewMode]);

  // 格式化时间显示
  const formatTime = (timeString: string) => {
    return formatTimeToHHMM(timeString);
  };

  // 判断节目是否正在播放
  const isCurrentlyPlaying = (program: EpgProgram) => {
    try {
      const start = parseCustomTimeFormat(program.start);
      const end = parseCustomTimeFormat(program.end);
      return currentTime >= start && currentTime < end;
    } catch {
      return false;
    }
  };

  // 计算节目时长（分钟）
  const getProgramDuration = (program: EpgProgram) => {
    try {
      const start = parseCustomTimeFormat(program.start);
      const end = parseCustomTimeFormat(program.end);
      return (end.getTime() - start.getTime()) / (1000 * 60); // 转换为分钟
    } catch {
      return 30; // 默认30分钟
    }
  };

  // 计算当前时间在时间线上的位置百分比
  const getCurrentTimePosition = () => {
    if (programs.length === 0) return 0;

    try {
      const firstProgram = programs[0];
      const lastProgram = programs[programs.length - 1];
      const startTime = parseCustomTimeFormat(firstProgram.start).getTime();
      const endTime = parseCustomTimeFormat(lastProgram.end).getTime();
      const currentTimeMs = currentTime.getTime();

      if (currentTimeMs < startTime) return 0;
      if (currentTimeMs > endTime) return 100;

      return ((currentTimeMs - startTime) / (endTime - startTime)) * 100;
    } catch {
      return 0;
    }
  };

  // 加载中状态
  if (isLoading) {
    return (
      <div className={compact ? 'f1-epg-compact' : ''}>
        <div className='flex items-center justify-between gap-3 py-1'>
          <h4 className='flex items-center gap-2 text-sm font-semibold text-apex-text'>
            <Clock className='h-4 w-4 text-apex-accent' />
            今日节目单
          </h4>
          <div className='flex items-center gap-2 text-xs text-apex-muted'>
            <div className='h-3.5 w-3.5 rounded-full border-2 border-apex-line border-t-apex-action animate-spin' />
            <span>加载节目单...</span>
          </div>
        </div>
      </div>
    );
  }

  // 无节目单状态（紧凑单行展示，避免留出大块空白）
  if (!programs || programs.length === 0) {
    return (
      <div className={compact ? 'f1-epg-compact' : ''}>
        <div className='flex items-center justify-between gap-3 py-0.5'>
          <h4 className='flex items-center gap-2 text-sm font-semibold text-apex-text'>
            <Clock className='h-4 w-4 text-apex-muted' />
            今日节目单
          </h4>
          <div className='inline-flex items-center gap-1.5 rounded-lg bg-apex-soft/70 px-2.5 py-1 text-xs text-apex-muted'>
            <Tv className='h-3.5 w-3.5' />
            <span>暂无节目单数据</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={compact ? 'f1-epg-compact' : ''}>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
        <h4 className='flex items-center gap-2 text-sm font-semibold text-apex-text'>
          <Clock className='h-4 w-4 text-apex-accent' />
          <span>今日节目单</span>
          <span className='rounded-md bg-apex-soft px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-apex-muted'>
            <AnimatedNumber value={programs.length} />
          </span>
        </h4>
        <div className='flex items-center gap-2'>
          {/* 视图切换按钮 */}
          <div className='flex items-center gap-1.5' role='group' aria-label='节目单视图切换'>
            <ApexButton
              tone={viewMode === 'list' ? 'primary' : 'surface'}
              size='sm'
              pull={false}
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className='!px-3'
              icon={<List className='h-3.5 w-3.5' aria-hidden='true' />}
              iconPosition='start'
              title='列表视图'
            >
              <span className='hidden sm:inline'>列表</span>
            </ApexButton>
            <ApexButton
              tone={viewMode === 'timeline' ? 'primary' : 'surface'}
              size='sm'
              pull={false}
              onClick={() => setViewMode('timeline')}
              aria-pressed={viewMode === 'timeline'}
              className='!px-3'
              icon={<BarChart3 className='h-3.5 w-3.5' aria-hidden='true' />}
              iconPosition='start'
              title='时间线视图'
            >
              <span className='hidden sm:inline'>时间线</span>
            </ApexButton>
          </div>

          {/* 当前播放按钮 */}
          {currentPlayingIndex !== -1 && (
            <ApexButton
              tone='surface'
              size='sm'
              pull={false}
              onClick={viewMode === 'list' ? scrollToCurrentProgram : scrollToCurrentProgramTimeline}
              className='!px-3'
              icon={<Target className='h-3.5 w-3.5 text-apex-accent' aria-hidden='true' />}
              iconPosition='start'
              title='滚动到当前播放位置'
            >
              <span className='hidden sm:inline'>定位当前</span>
              <span className='sm:hidden'>当前</span>
            </ApexButton>
          )}
        </div>
      </div>

      {/* 列表视图 */}
      {viewMode === 'list' && (
        <div
          className='ptv-content-in relative'
          onMouseEnter={() => setIsHovered(!compact)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <div
            ref={containerRef}
            className='f1-epg-list flex gap-2.5 overflow-x-auto scrollbar-hide pb-1 pt-0.5'
          >
            {programs.map((program, index) => {
              const isPlaying = index === currentPlayingIndex;
              const isFinishedProgram = index < currentPlayingIndex;
              const isUpcomingProgram = index > currentPlayingIndex;

              return (
                <div
                  key={index}
                  className={`f1-epg-program flex min-h-[96px] w-44 sm:w-48 flex-shrink-0 flex-col rounded-xl border p-3 transition-colors duration-150 ${
                    isPlaying
                      ? 'border-apex-accent/50 bg-apex-selected/85 shadow-sm'
                      : isFinishedProgram
                        ? 'border-apex-line/60 bg-apex-soft/50 opacity-75'
                        : isUpcomingProgram
                          ? 'border-apex-line bg-apex-panel hover:border-apex-accent/35'
                          : 'border-apex-line bg-apex-panel hover:border-apex-accent/35'
                  }`}
                >
                  {/* 时间显示在顶部 */}
                  <div className='mb-2 flex flex-shrink-0 items-center justify-between font-mono text-[11px] tabular-nums'>
                    <span
                      className={`font-semibold ${
                        isPlaying
                          ? 'text-apex-accent-on-soft'
                          : isFinishedProgram
                            ? 'text-apex-muted'
                            : 'text-apex-accent'
                      }`}
                    >
                      {formatTime(program.start)}
                    </span>
                    <span className='text-apex-muted'>
                      {formatTime(program.end)}
                    </span>
                  </div>

                  {/* 标题在中间 */}
                  <div
                    className={`flex-1 text-xs sm:text-[13px] font-medium ${
                      isFinishedProgram ? 'text-apex-muted' : 'text-apex-text'
                    }`}
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      lineHeight: '1.45',
                      maxHeight: '2.9em',
                    }}
                    title={program.title}
                  >
                    {program.title}
                  </div>

                  {/* 正在播放状态在底部 */}
                  {isPlaying && (
                    <div className='mt-auto flex flex-shrink-0 items-center gap-1.5 pt-2'>
                      <span className='h-1.5 w-1.5 rounded-full bg-apex-action animate-pulse' />
                      <span className='text-[11px] font-semibold text-apex-accent-on-soft'>
                        正在播出
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 时间线视图 */}
      {viewMode === 'timeline' && (
        <div className='ptv-content-in relative'>
          {/* 电脑端：横向时间线 */}
          <div className={compact ? 'hidden' : 'hidden md:block'}>
            <div className='rounded-xl bg-apex-panel p-3.5'>
              <div
                className='relative'
                onMouseEnter={() => {
                  const container = timelineHorizontalRef.current;
                  if (container) {
                    const handleWheel = (e: WheelEvent) => {
                      if (container.scrollWidth > container.clientWidth) {
                        e.preventDefault();
                        container.scrollLeft += e.deltaY * 4;
                      }
                    };
                    container.addEventListener('wheel', handleWheel, { passive: false });
                    (container as any)._wheelHandler = handleWheel;
                  }
                }}
                onMouseLeave={() => {
                  const container = timelineHorizontalRef.current;
                  if (container && (container as any)._wheelHandler) {
                    container.removeEventListener('wheel', (container as any)._wheelHandler);
                    delete (container as any)._wheelHandler;
                  }
                }}
              >
                <div
                  ref={timelineHorizontalRef}
                  className='flex max-h-[380px] overflow-x-auto scrollbar-hide pb-1'
                >
                  {programs.map((program, index) => {
                    const isPlaying = index === currentPlayingIndex;
                    const isFinished = index < currentPlayingIndex;
                    const duration = getProgramDuration(program);

                    return (
                      <div key={index} className='flex flex-shrink-0 flex-col items-center pr-3 last:pr-0'>
                        {/* 节目信息卡片 */}
                        <div
                          className={`mb-3 flex h-[106px] w-48 flex-col rounded-xl border p-3 transition-colors duration-150 ${
                            isPlaying
                              ? 'border-apex-accent/50 bg-apex-selected/85 shadow-sm'
                              : isFinished
                                ? 'border-apex-line/60 bg-apex-soft/50 opacity-75'
                                : 'border-apex-line bg-apex-surface'
                          }`}
                        >
                          <div className='mb-1.5 flex flex-shrink-0 items-center justify-between font-mono text-[11px] tabular-nums'>
                            <span
                              className={`font-semibold ${
                                isPlaying
                                  ? 'text-apex-accent-on-soft'
                                  : isFinished
                                    ? 'text-apex-muted'
                                    : 'text-apex-accent'
                              }`}
                            >
                              {formatTime(program.start)}
                            </span>
                            <span className='text-apex-muted'>
                              {Math.round(duration)}分钟
                            </span>
                          </div>
                          <div
                            className={`flex-1 text-[13px] font-medium ${
                              isFinished ? 'text-apex-muted' : 'text-apex-text'
                            }`}
                            style={{
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              lineHeight: '1.4',
                            }}
                            title={program.title}
                          >
                            {program.title}
                          </div>
                          {isPlaying ? (
                            <div className='mt-auto flex flex-shrink-0 items-center gap-1.5 pt-1.5'>
                              <span
                                aria-hidden='true'
                                className='h-1.5 w-1.5 rounded-full bg-apex-action animate-pulse'
                              />
                              <span className='text-[11px] font-semibold text-apex-accent-on-soft'>
                                正在播出
                              </span>
                            </div>
                          ) : (
                            <span className='sr-only'>
                              {isFinished ? '已结束' : '即将播出'}
                            </span>
                          )}
                        </div>

                        {/* 时间线轴 */}
                        <div className='flex w-full flex-shrink-0 items-center'>
                          <div
                            aria-hidden='true'
                            className={`h-2.5 w-2.5 flex-shrink-0 rounded-full border-2 ${
                              isPlaying
                                ? 'border-apex-action bg-apex-action animate-pulse'
                                : isFinished
                                  ? 'border-apex-line bg-apex-line'
                                  : 'border-apex-accent bg-apex-surface'
                            }`}
                          />
                          {index < programs.length - 1 && (
                            <div
                              className={`h-0.5 flex-1 ${
                                isPlaying
                                  ? 'bg-apex-action'
                                  : isFinished
                                    ? 'bg-apex-line'
                                    : 'bg-apex-accent/35'
                              }`}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 手机端：竖向时间线 */}
          <div className={compact ? 'block' : 'md:hidden'}>
            <div className='relative max-h-[420px] overflow-y-auto rounded-xl bg-apex-panel p-3.5'>
              <div ref={timelineVerticalRef} className='relative'>
                {programs.map((program, index) => {
                  const isPlaying = index === currentPlayingIndex;
                  const isFinished = index < currentPlayingIndex;
                  const duration = getProgramDuration(program);

                  return (
                    <div key={index} className='relative mb-2.5 flex gap-3 last:mb-0'>
                      {/* 时间线轴 */}
                      <div className='relative flex flex-shrink-0 flex-col items-center pt-1.5'>
                        <div
                          aria-hidden='true'
                          className={`z-10 h-2.5 w-2.5 rounded-full border-2 ${
                            isPlaying
                              ? 'border-apex-action bg-apex-action animate-pulse'
                              : isFinished
                                ? 'border-apex-line bg-apex-line'
                                : 'border-apex-accent bg-apex-surface'
                          }`}
                        />
                        {index < programs.length - 1 && (
                          <div
                            className={`absolute w-0.5 ${
                              isPlaying
                                ? 'bg-apex-action'
                                : isFinished
                                  ? 'bg-apex-line'
                                  : 'bg-apex-accent/35'
                            }`}
                            style={{
                              top: '0.5rem',
                              bottom: 'calc(-0.75rem - 100%)',
                              left: '50%',
                              transform: 'translateX(-50%)',
                            }}
                          />
                        )}
                      </div>

                      {/* 节目信息 */}
                      <div
                        className={`flex-1 rounded-xl border p-3 transition-colors duration-150 ${
                          isPlaying
                            ? 'border-apex-accent/50 bg-apex-selected/85'
                            : isFinished
                              ? 'border-apex-line/60 bg-apex-soft/50 opacity-75'
                              : 'border-apex-line bg-apex-surface'
                        }`}
                      >
                        <div className='mb-1 flex items-center justify-between font-mono text-[11px] tabular-nums'>
                          <span
                            className={`font-semibold ${
                              isPlaying
                                ? 'text-apex-accent-on-soft'
                                : isFinished
                                  ? 'text-apex-muted'
                                  : 'text-apex-accent'
                            }`}
                          >
                            {formatTime(program.start)}
                          </span>
                          <span className='text-apex-muted'>
                            {Math.round(duration)}分钟
                          </span>
                        </div>
                        <div
                          className={`text-sm font-medium ${
                            isFinished ? 'text-apex-muted' : 'text-apex-text'
                          }`}
                        >
                          {program.title}
                        </div>
                        {isPlaying ? (
                          <div className='mt-1.5 flex items-center gap-1.5'>
                            <span
                              aria-hidden='true'
                              className='h-1.5 w-1.5 rounded-full bg-apex-action animate-pulse'
                            />
                            <span className='text-[11px] font-semibold text-apex-accent-on-soft'>
                              正在播出
                            </span>
                          </div>
                        ) : (
                          <span className='sr-only'>
                            {isFinished ? '已结束' : '即将播出'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
