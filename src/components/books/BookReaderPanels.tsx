'use client';

import {
  ChevronUp,
  Gauge,
  Headphones,
  Loader2,
  Moon,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Sun,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
import { AnimatePresence, type PanInfo, useDragControls } from 'motion/react';
import * as m from 'motion/react-m';
import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import type { BookTtsVoice } from '@/lib/book.types';
import { cn } from '@/lib/cn';
import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';

import {
  LIBRARY_FIELD,
  LIBRARY_MUTED,
  LIBRARY_PAGE,
  READER_SHEET,
  READER_SLIDER,
} from '@/components/media/library';
import { AnimatedNumber, NumberFlowGroup } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

export type BookReaderTheme = 'light' | 'sepia' | 'dark';
export type BookReaderMode = 'paginated' | 'scrolled';

export interface BookReaderSettings {
  fontSize: number;
  lineHeight: number;
  theme: BookReaderTheme;
  mode: BookReaderMode;
}

export type BookReaderTtsStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'error';

const isRightDrawerDismissed = (info: PanInfo) =>
  info.offset.x > 90 || info.velocity.x > 450;

const isBottomSheetDismissed = (info: PanInfo, offsetThreshold = 90) =>
  info.offset.y > offsetThreshold || info.velocity.y > 480;

export interface BookReaderTocDrawerProps {
  mounted: boolean;
  open: boolean;
  onClose: () => void;
  drawerRef: RefObject<HTMLDivElement | null>;
  listRef?: RefObject<HTMLDivElement | null>;
  keyPrefix: string;
  children: ReactNode;
}

export function BookReaderTocDrawer({
  mounted,
  open,
  onClose,
  drawerRef,
  listRef,
  keyPrefix,
  children,
}: BookReaderTocDrawerProps) {
  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key={`${keyPrefix}-toc-scrim`}
          className='ptv-modal-scrim f1-reader-drawer-overlay fixed inset-0 z-[var(--z-drawer)]'
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
          exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
          onClick={onClose}
        >
          <m.div
            key={`${keyPrefix}-toc-drawer`}
            ref={drawerRef}
            role='dialog'
            aria-modal='true'
            aria-label='章节目录'
            tabIndex={-1}
            className='ptv-modal-surface f1-reader-drawer absolute right-0 top-0 flex h-screen w-[22rem] max-w-[88vw] flex-col overflow-hidden border-l supports-[height:100dvh]:h-[100dvh]'
            initial={{ x: '100%' }}
            animate={{ x: 0, transition: F1_SPRING.drawer }}
            exit={{ x: '100%', transition: F1_TRANSITIONS.modalExit }}
            drag='x'
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.04, right: 0.4 }}
            onDragEnd={(_, info) => {
              if (isRightDrawerDismissed(info)) {
                onClose();
              }
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className='f1-reader-drawer-heading shrink-0 px-4 pt-[calc(1rem+var(--safe-top))] pr-[max(1rem,env(safe-area-inset-right))]'>
              <h2>目录</h2>
              <ApexButton
                tone='surface'
                size='md'
                iconOnly
                pull={false}
                touchExpand
                onClick={onClose}
                aria-label='关闭目录'
                className='h-10 w-10'
              >
                <X className='h-4 w-4' aria-hidden='true' />
              </ApexButton>
            </div>
            <div
              className='f1-reader-drawer-list min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pr-[max(1rem,env(safe-area-inset-right))]'
              ref={listRef}
            >
              {children}
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export interface BookReaderSettingsDrawerProps {
  mounted: boolean;
  open: boolean;
  onClose: () => void;
  drawerRef: RefObject<HTMLDivElement | null>;
  isMobileSettingsSheet: boolean;
  keyPrefix: string;
  subtitle: string;
  paginatedDesc: string;
  showThemeIcons?: boolean;
  settings: BookReaderSettings;
  onChangeMode: (mode: BookReaderMode) => void;
  onChangeTheme: (theme: BookReaderTheme) => void;
  onChangeFontSize: (fontSize: number) => void;
  onChangeLineHeight: (lineHeight: number) => void;
  footerSlot?: ReactNode;
}

export function BookReaderSettingsDrawer({
  mounted,
  open,
  onClose,
  drawerRef,
  isMobileSettingsSheet,
  keyPrefix,
  subtitle,
  paginatedDesc,
  showThemeIcons = false,
  settings,
  onChangeMode,
  onChangeTheme,
  onChangeFontSize,
  onChangeLineHeight,
  footerSlot,
}: BookReaderSettingsDrawerProps) {
  const settingsDragControls = useDragControls();

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key={`${keyPrefix}-settings-scrim`}
          className='ptv-modal-scrim f1-reader-settings-overlay fixed inset-0 z-[var(--z-drawer)] flex'
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
          exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
          onClick={onClose}
        >
          <m.div
            key={
              isMobileSettingsSheet
                ? `${keyPrefix}-settings-sheet`
                : `${keyPrefix}-settings-drawer`
            }
            ref={drawerRef}
            role='dialog'
            aria-modal='true'
            aria-label='阅读设置'
            tabIndex={-1}
            className={cn(
              READER_SHEET,
              'ptv-modal-surface f1-reader-settings max-h-[90vh] w-full max-w-sm overflow-y-auto overscroll-contain p-5 supports-[height:100dvh]:max-h-[calc(100dvh-2rem)]'
            )}
            initial={isMobileSettingsSheet ? { y: '100%' } : { x: '100%' }}
            animate={
              isMobileSettingsSheet
                ? { y: 0, transition: F1_SPRING.sheet }
                : { x: 0, transition: F1_SPRING.drawer }
            }
            exit={
              isMobileSettingsSheet
                ? { y: '100%', transition: F1_TRANSITIONS.modalExit }
                : { x: '100%', transition: F1_TRANSITIONS.modalExit }
            }
            drag={isMobileSettingsSheet ? 'y' : 'x'}
            dragDirectionLock={!isMobileSettingsSheet}
            dragControls={settingsDragControls}
            dragListener={false}
            dragConstraints={
              isMobileSettingsSheet
                ? { top: 0, bottom: 0 }
                : { left: 0, right: 0 }
            }
            dragElastic={
              isMobileSettingsSheet
                ? { top: 0.04, bottom: 0.45 }
                : { left: 0.04, right: 0.4 }
            }
            onDragEnd={(_, info) => {
              if (
                isMobileSettingsSheet
                  ? isBottomSheetDismissed(info)
                  : isRightDrawerDismissed(info)
              ) {
                onClose();
              }
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className='f1-reader-settings-header mb-4 pr-12 select-none cursor-grab active:cursor-grabbing'
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                if (
                  (e.target as HTMLElement).closest(
                    'button, a, input, [role="button"]'
                  )
                ) {
                  return;
                }
                settingsDragControls.start(e);
              }}
            >
              {isMobileSettingsSheet ? (
                <span
                  aria-hidden='true'
                  className='pointer-events-none absolute left-1/2 -top-3 h-1 w-9 -translate-x-1/2 rounded-full bg-current opacity-25'
                />
              ) : null}
              <ApexButton
                tone='surface'
                size='md'
                iconOnly
                pull={false}
                touchExpand
                className='f1-reader-settings-close !h-11 !w-11'
                onClick={onClose}
                aria-label='关闭阅读设置'
              >
                <X className='h-4 w-4' aria-hidden='true' />
              </ApexButton>
              <div className='text-base font-semibold text-library-ink dark:text-library-night-ink'>
                阅读设置
              </div>
              <div className='mt-1 text-xs text-library-muted dark:text-library-night-muted'>
                {subtitle}
              </div>
            </div>
            <div className='f1-reader-settings-body space-y-6 p-1 text-sm'>
              <div>
                <div className='mb-2 font-medium'>阅读模式</div>
                <div className='grid grid-cols-2 gap-2'>
                  {(
                    [
                      {
                        key: 'paginated',
                        label: '翻页模式',
                        desc: paginatedDesc,
                      },
                      {
                        key: 'scrolled',
                        label: '滚动模式',
                        desc: '上下连续滚动',
                      },
                    ] as { key: BookReaderMode; label: string; desc: string }[]
                  ).map((mode) => (
                    <button
                      key={mode.key}
                      type='button'
                      aria-pressed={settings.mode === mode.key}
                      onClick={() => onChangeMode(mode.key)}
                      className={`rounded-md border px-3 py-3 text-left ${
                        settings.mode === mode.key
                          ? 'border-library-ochre bg-library-ochre-tint text-library-ochre dark:border-library-night-ochre dark:bg-library-night-ochre-tint dark:text-library-night-ochre'
                          : 'border-library-edge dark:border-library-night-edge'
                      }`}
                    >
                      <div className='font-medium'>{mode.label}</div>
                      <div className='mt-1 text-xs opacity-70'>{mode.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className='mb-2 font-medium'>主题</div>
                <div className='grid grid-cols-3 gap-2'>
                  {(['light', 'sepia', 'dark'] as BookReaderTheme[]).map(
                    (theme) => (
                      <button
                        key={theme}
                        type='button'
                        aria-pressed={settings.theme === theme}
                        onClick={() => onChangeTheme(theme)}
                        className={`rounded-md border px-3 py-2 ${
                          settings.theme === theme
                            ? 'border-library-ochre bg-library-ochre-tint text-library-ochre dark:border-library-night-ochre dark:bg-library-night-ochre-tint dark:text-library-night-ochre'
                            : 'border-library-edge dark:border-library-night-edge'
                        }`}
                      >
                        {showThemeIcons ? (
                          <div className='mb-1 flex justify-center'>
                            {theme === 'dark' ? (
                              <Moon className='h-4 w-4' />
                            ) : (
                              <Sun className='h-4 w-4' />
                            )}
                          </div>
                        ) : null}
                        {theme === 'light'
                          ? '浅色'
                          : theme === 'sepia'
                          ? '护眼'
                          : '深色'}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <div className='mb-2 flex items-center justify-between font-medium'>
                  字号{' '}
                  <span>
                    <AnimatedNumber
                      value={
                        Number.isFinite(settings.fontSize)
                          ? settings.fontSize
                          : 100
                      }
                      suffix='%'
                    />
                  </span>
                </div>
                <input
                  type='range'
                  aria-label='字体大小'
                  min='85'
                  max='140'
                  step='5'
                  value={settings.fontSize}
                  onChange={(e) => onChangeFontSize(Number(e.target.value))}
                  className={READER_SLIDER}
                />
              </div>

              <div>
                <div className='mb-2 flex items-center justify-between font-medium'>
                  行距{' '}
                  <span>
                    <AnimatedNumber
                      value={
                        Number.isFinite(settings.lineHeight)
                          ? settings.lineHeight
                          : 1.7
                      }
                      format={{
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      }}
                    />
                  </span>
                </div>
                <input
                  type='range'
                  aria-label='行距'
                  min='1.4'
                  max='2.2'
                  step='0.1'
                  value={settings.lineHeight}
                  onChange={(e) => onChangeLineHeight(Number(e.target.value))}
                  className={READER_SLIDER}
                />
              </div>

              {footerSlot}

              <div className='f1-reader-settings-footer flex justify-end'>
                <ApexButton
                  tone='primary'
                  size='md'
                  pull={false}
                  touchExpand
                  onClick={onClose}
                >
                  完成
                </ApexButton>
              </div>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export interface BookReaderTtsDockProps {
  keyPrefix: string;
  visible: boolean;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onClosePanel: () => void;
  panelRef: RefObject<HTMLDivElement | null>;
  title: string;
  statusText: string;
  status: BookReaderTtsStatus;
  available: boolean;
  loadingChunkIndex: number | null;
  currentChunkIndex: number;
  totalChunks: number;
  currentChunkPreview: string;
  chunkPercent: number;
  selectedVoiceName: string;
  displayedTimeLabel: string;
  durationLabel: string;
  duration: number;
  seekValue: number;
  onSeekStart: () => void;
  onSeekChange: (value: number) => void;
  onSeekCommit: (value: number) => void;
  onTogglePlay: () => void;
  onPrevChunk: () => void;
  onNextChunk: () => void;
  onStop: () => void;
  voices: BookTtsVoice[];
  selectedVoice: string;
  rateValue: number;
  pitchValue: number;
  volumeValue: number;
  rateSteps: readonly number[];
  pitchSteps: readonly number[];
  volumeSteps: readonly number[];
  onChangeVoice: (voice: string) => void;
  onChangeRate: (value: number) => void;
  onChangePitch: (value: number) => void;
  onChangeVolume: (value: number) => void;
  error: string;
  controlsVariant?: 'compact' | 'detailed';
  stopAriaLabel?: string;
}

export function BookReaderTtsDock({
  keyPrefix,
  visible,
  panelOpen,
  onTogglePanel,
  onClosePanel,
  panelRef,
  title,
  statusText,
  status,
  available,
  loadingChunkIndex,
  currentChunkIndex,
  totalChunks,
  currentChunkPreview,
  chunkPercent,
  selectedVoiceName,
  displayedTimeLabel,
  durationLabel,
  duration,
  seekValue,
  onSeekStart,
  onSeekChange,
  onSeekCommit,
  onTogglePlay,
  onPrevChunk,
  onNextChunk,
  onStop,
  voices,
  selectedVoice,
  rateValue,
  pitchValue,
  volumeValue,
  rateSteps,
  pitchSteps,
  volumeSteps,
  onChangeVoice,
  onChangeRate,
  onChangePitch,
  onChangeVolume,
  error,
  controlsVariant = 'compact',
  stopAriaLabel = '停止',
}: BookReaderTtsDockProps) {
  const ttsBarRef = useRef<HTMLDivElement | null>(null);
  const ttsDragControls = useDragControls();

  useEffect(() => {
    const el = ttsBarRef.current;
    if (!el) return;
    el.toggleAttribute('inert', !visible);
    if (!visible && el.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [visible]);

  const commitFromTarget = (target: EventTarget) => {
    const next = Number((target as HTMLInputElement).value);
    onSeekCommit(next);
  };

  return (
    <div className='f1-reader-tts-dock pointer-events-none absolute inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-[min(94vw,34rem)] flex-col-reverse items-center gap-2'>
      <div
        ref={ttsBarRef}
        className={cn(
          'f1-reader-tts-bar w-full',
          visible ? 'pointer-events-auto' : 'pointer-events-none'
        )}
        data-visible={String(visible)}
        aria-hidden={!visible}
      >
        <div className={cn(READER_SHEET, 'overflow-visible')}>
          <div className='px-2 pt-2'>
            <input
              type='range'
              aria-label='朗读进度'
              min={0}
              max={Math.max(duration, 0)}
              step={0.1}
              value={Math.min(seekValue, Math.max(duration, 0))}
              disabled={!available || duration <= 0}
              tabIndex={visible ? undefined : -1}
              onPointerDown={onSeekStart}
              onMouseDown={onSeekStart}
              onTouchStart={onSeekStart}
              onChange={(e) => onSeekChange(Number(e.target.value))}
              onPointerUp={(e) => commitFromTarget(e.target)}
              onMouseUp={(e) => commitFromTarget(e.target)}
              onTouchEnd={(e) => commitFromTarget(e.target)}
              className={READER_SLIDER}
            />
          </div>
          <div className='px-3 py-2.5'>
            <div className='flex items-center gap-2'>
              <ApexButton
                tone='primary'
                size='md'
                iconOnly
                pull={false}
                touchExpand
                aria-label={status === 'playing' ? '暂停朗读' : '开始朗读'}
                onClick={onTogglePlay}
                disabled={!available || loadingChunkIndex !== null}
                tabIndex={visible ? undefined : -1}
                className='h-10 w-10'
              >
                {loadingChunkIndex !== null ? (
                  <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
                ) : status === 'playing' ? (
                  <Pause className='h-4 w-4' aria-hidden='true' />
                ) : (
                  <Play className='h-4 w-4' aria-hidden='true' />
                )}
              </ApexButton>
              <div className='min-w-0 flex-1'>
                <div className='truncate text-sm font-medium text-library-ink dark:text-library-night-ink'>
                  {title}
                </div>
                <div className='mt-0.5 flex items-center gap-2 text-[11px] text-library-muted dark:text-library-night-muted'>
                  <span className='truncate'>{statusText}</span>
                  {totalChunks > 0 ? (
                    <NumberFlowGroup>
                      <span className='inline-flex items-center'>
                        <AnimatedNumber
                          value={
                            Number.isFinite(currentChunkIndex)
                              ? currentChunkIndex + 1
                              : 1
                          }
                        />
                        <span>/</span>
                        <AnimatedNumber
                          value={
                            Number.isFinite(totalChunks) ? totalChunks : 0
                          }
                        />
                      </span>
                    </NumberFlowGroup>
                  ) : null}
                </div>
              </div>
              <ApexButton
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                touchExpand
                aria-label={
                  panelOpen ? '收起听书控制面板' : '展开听书控制面板'
                }
                aria-expanded={panelOpen}
                onClick={onTogglePanel}
                tabIndex={visible ? undefined : -1}
                className='h-9 w-9'
              >
                <ChevronUp
                  className={`h-4 w-4 transition-transform ${
                    panelOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden='true'
                />
              </ApexButton>
            </div>
            <div className='mt-2 flex items-center justify-between text-[11px] text-library-muted dark:text-library-night-muted'>
              <span>{selectedVoiceName}</span>
              <span>
                {displayedTimeLabel} / {durationLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {visible && panelOpen ? (
          <m.div
            key={`${keyPrefix}-tts-panel`}
            ref={panelRef}
            role='dialog'
            aria-label='听书控制'
            tabIndex={-1}
            className='f1-reader-tts-panel pointer-events-auto w-full'
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0, transition: F1_SPRING.sheet }}
            exit={{ opacity: 0, y: 16, transition: F1_TRANSITIONS.modalExit }}
            drag='y'
            dragControls={ttsDragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.4 }}
            onDragEnd={(_, info) => {
              if (isBottomSheetDismissed(info, 60)) {
                onClosePanel();
              }
            }}
          >
            <div className={cn(READER_SHEET, 'p-4 shadow-2xl')}>
              <div
                className='mb-3 flex items-center justify-between select-none cursor-grab active:cursor-grabbing'
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      'button, a, input, [role="button"]'
                    )
                  ) {
                    return;
                  }
                  ttsDragControls.start(e);
                }}
              >
                <div className='flex items-center gap-2 text-sm font-medium text-library-ink dark:text-library-night-ink'>
                  <Headphones className='h-4 w-4 text-library-ochre dark:text-library-night-ochre' />
                  听书控制
                </div>
                <ApexButton
                  tone='surface'
                  size='sm'
                  iconOnly
                  pull={false}
                  touchExpand
                  aria-label='关闭听书控制'
                  onClick={onClosePanel}
                  className='h-8 w-8'
                >
                  <X className='h-4 w-4' aria-hidden='true' />
                </ApexButton>
              </div>

              <div
                className={cn(
                  'mb-4 flex items-center justify-between rounded-md px-3 py-2 text-xs',
                  LIBRARY_PAGE,
                  LIBRARY_MUTED
                )}
              >
                <span className='truncate'>{currentChunkPreview}</span>
                <span className='ml-2 shrink-0'>
                  <AnimatedNumber
                    value={
                      Number.isFinite(chunkPercent)
                        ? Math.round(chunkPercent)
                        : 0
                    }
                    suffix='%'
                  />
                </span>
              </div>

              <div className='mb-4 flex items-center justify-center gap-3'>
                <ApexButton
                  tone='surface'
                  size='md'
                  iconOnly
                  pull={false}
                  touchExpand
                  aria-label='上一段'
                  onClick={onPrevChunk}
                  disabled={currentChunkIndex <= 0 || totalChunks === 0}
                  className='h-11 w-11'
                >
                  <SkipBack className='h-5 w-5' aria-hidden='true' />
                </ApexButton>
                <ApexButton
                  tone='primary'
                  size='lg'
                  iconOnly
                  pull={false}
                  touchExpand
                  aria-label={status === 'playing' ? '暂停朗读' : '开始朗读'}
                  onClick={onTogglePlay}
                  disabled={!available || loadingChunkIndex !== null}
                  className='h-14 w-14 shadow-lg'
                >
                  {loadingChunkIndex !== null ? (
                    <Loader2 className='h-5 w-5 animate-spin' aria-hidden='true' />
                  ) : status === 'playing' ? (
                    <Pause className='h-5 w-5' aria-hidden='true' />
                  ) : (
                    <Play className='h-5 w-5' aria-hidden='true' />
                  )}
                </ApexButton>
                <ApexButton
                  tone='surface'
                  size='md'
                  iconOnly
                  pull={false}
                  touchExpand
                  aria-label='下一段'
                  onClick={onNextChunk}
                  disabled={
                    currentChunkIndex >= totalChunks - 1 || totalChunks === 0
                  }
                  className='h-11 w-11'
                >
                  <SkipForward className='h-5 w-5' aria-hidden='true' />
                </ApexButton>
                <ApexButton
                  tone='surface'
                  size='md'
                  iconOnly
                  pull={false}
                  touchExpand
                  aria-label={stopAriaLabel}
                  onClick={onStop}
                  disabled={status === 'idle' && totalChunks === 0}
                  className='h-11 w-11'
                >
                  <Square className='h-4 w-4' aria-hidden='true' />
                </ApexButton>
              </div>

              {controlsVariant === 'detailed' ? (
                <div className='space-y-4'>
                  <div>
                    <div className='mb-2 flex items-center gap-2 text-xs text-library-muted dark:text-library-night-muted'>
                      <Waves className='h-3.5 w-3.5' />
                      <span>音色</span>
                    </div>
                    <select
                      aria-label='朗读语音'
                      value={selectedVoice}
                      onChange={(e) => onChangeVoice(e.target.value)}
                      className={cn(LIBRARY_FIELD, 'px-3 py-2')}
                    >
                      {voices.map((voice) => (
                        <option key={voice.shortName} value={voice.shortName}>
                          {voice.displayName || voice.shortName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className='block'>
                    <div className='mb-2 flex items-center justify-between text-xs text-library-muted dark:text-library-night-muted'>
                      <span className='flex items-center gap-2'>
                        <Gauge className='h-3.5 w-3.5' />
                        语速
                      </span>
                      <span>
                        <AnimatedNumber
                          value={Number.isFinite(rateValue) ? rateValue : 0}
                          format={{ signDisplay: 'always' }}
                          suffix='%'
                        />
                      </span>
                    </div>
                    <input
                      type='range'
                      min={0}
                      max={rateSteps.length - 1}
                      step={1}
                      value={Math.max(0, rateSteps.indexOf(rateValue))}
                      onChange={(e) =>
                        onChangeRate(rateSteps[Number(e.target.value)] ?? 0)
                      }
                      className={READER_SLIDER}
                    />
                  </label>

                  <label className='block'>
                    <div className='mb-2 flex items-center justify-between text-xs text-library-muted dark:text-library-night-muted'>
                      <span className='flex items-center gap-2'>
                        <Waves className='h-3.5 w-3.5' />
                        音调
                      </span>
                      <span>
                        <AnimatedNumber
                          value={Number.isFinite(pitchValue) ? pitchValue : 0}
                          format={{ signDisplay: 'always' }}
                          suffix='Hz'
                        />
                      </span>
                    </div>
                    <input
                      type='range'
                      min={0}
                      max={pitchSteps.length - 1}
                      step={1}
                      value={Math.max(0, pitchSteps.indexOf(pitchValue))}
                      onChange={(e) =>
                        onChangePitch(pitchSteps[Number(e.target.value)] ?? 0)
                      }
                      className={READER_SLIDER}
                    />
                  </label>

                  <label className='block'>
                    <div className='mb-2 flex items-center justify-between text-xs text-library-muted dark:text-library-night-muted'>
                      <span className='flex items-center gap-2'>
                        <Volume2 className='h-3.5 w-3.5' />
                        音量
                      </span>
                      <span>
                        <AnimatedNumber
                          value={Number.isFinite(volumeValue) ? volumeValue : 0}
                          format={{ signDisplay: 'always' }}
                          suffix='%'
                        />
                      </span>
                    </div>
                    <input
                      type='range'
                      min={0}
                      max={volumeSteps.length - 1}
                      step={1}
                      value={Math.max(0, volumeSteps.indexOf(volumeValue))}
                      onChange={(e) =>
                        onChangeVolume(volumeSteps[Number(e.target.value)] ?? 0)
                      }
                      className={READER_SLIDER}
                    />
                  </label>
                </div>
              ) : (
                <>
                  <select
                    aria-label='朗读语音'
                    value={selectedVoice}
                    onChange={(e) => onChangeVoice(e.target.value)}
                    className={cn(LIBRARY_FIELD, 'mb-4 px-3 py-2')}
                  >
                    {voices.map((voice) => (
                      <option key={voice.shortName} value={voice.shortName}>
                        {voice.displayName || voice.shortName}
                      </option>
                    ))}
                  </select>
                  <label className='mb-3 block text-xs text-library-muted dark:text-library-night-muted'>
                    语速{' '}
                    <AnimatedNumber
                      value={Number.isFinite(rateValue) ? rateValue : 0}
                      format={{ signDisplay: 'always' }}
                      suffix='%'
                    />
                    <input
                      type='range'
                      min={0}
                      max={rateSteps.length - 1}
                      step={1}
                      value={Math.max(0, rateSteps.indexOf(rateValue))}
                      onChange={(e) =>
                        onChangeRate(rateSteps[Number(e.target.value)] ?? 0)
                      }
                      className={READER_SLIDER}
                    />
                  </label>
                  <label className='mb-3 block text-xs text-library-muted dark:text-library-night-muted'>
                    音调{' '}
                    <AnimatedNumber
                      value={Number.isFinite(pitchValue) ? pitchValue : 0}
                      format={{ signDisplay: 'always' }}
                      suffix='Hz'
                    />
                    <input
                      type='range'
                      min={0}
                      max={pitchSteps.length - 1}
                      step={1}
                      value={Math.max(0, pitchSteps.indexOf(pitchValue))}
                      onChange={(e) =>
                        onChangePitch(pitchSteps[Number(e.target.value)] ?? 0)
                      }
                      className={READER_SLIDER}
                    />
                  </label>
                  <label className='block text-xs text-library-muted dark:text-library-night-muted'>
                    音量{' '}
                    <AnimatedNumber
                      value={Number.isFinite(volumeValue) ? volumeValue : 0}
                      format={{ signDisplay: 'always' }}
                      suffix='%'
                    />
                    <input
                      type='range'
                      min={0}
                      max={volumeSteps.length - 1}
                      step={1}
                      value={Math.max(0, volumeSteps.indexOf(volumeValue))}
                      onChange={(e) =>
                        onChangeVolume(volumeSteps[Number(e.target.value)] ?? 0)
                      }
                      className={READER_SLIDER}
                    />
                  </label>
                </>
              )}

              {error ? (
                <div role='alert' className='mt-3 text-xs text-red-500'>
                  {error}
                </div>
              ) : null}
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
