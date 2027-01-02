'use client';

import { Plus, X } from 'lucide-react';
import {
  AnimatePresence,
  type PanInfo,
  useDragControls,
} from 'motion/react';
import * as m from 'motion/react-m';
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';
import type { DanmakuFilterRule, EpisodeFilterRule } from '@/lib/types';

import { useEscapeKey } from '@/hooks/useDialogEffects';
import { useFixedBodyScrollLock } from '@/hooks/useFixedBodyScrollLock';
import { useHydrated } from '@/hooks/useHydrated';
import { FilterRuleFooter, FilterRuleList } from '@/components/FilterRuleControls';
import { ApexButton } from '@/components/ui/ApexButton';

type AnyFilterRule = DanmakuFilterRule | EpisodeFilterRule;

export interface FilterRuleSheetProps<TConfig extends { rules: AnyFilterRule[] }> {
  isOpen: boolean;
  onClose: () => void;
  variant: 'danmaku' | 'episode';
  title: string;
  placeholder: string;
  helpText: ReactNode;
  zIndexClass: string;
  backdropBlur?: boolean;
  surfaceClassName: string;
  inputTransitionClass?: string;
  initialConfig: () => TConfig;
  normalizeConfig?: (config: TConfig) => TConfig;
  loadConfig: () => Promise<TConfig>;
  saveConfig: (config: TConfig) => Promise<void>;
  beforeSave?: (config: TConfig) => TConfig | null;
  loadErrorLabel: string;
  saveErrorLabel: string;
  topSlot?: (
    config: TConfig,
    setConfig: Dispatch<SetStateAction<TConfig>>
  ) => ReactNode;
  onConfigUpdate?: (config: TConfig) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function FilterRuleSheet<TConfig extends { rules: AnyFilterRule[] }>({
  isOpen,
  onClose,
  variant,
  title,
  placeholder,
  helpText,
  zIndexClass,
  backdropBlur = false,
  surfaceClassName,
  inputTransitionClass = 'transition-colors duration-150',
  initialConfig,
  normalizeConfig,
  loadConfig,
  saveConfig,
  beforeSave,
  loadErrorLabel,
  saveErrorLabel,
  topSlot,
  onConfigUpdate,
  onShowToast,
}: FilterRuleSheetProps<TConfig>) {
  const [config, setConfig] = useState<TConfig>(() => initialConfig());
  const [newKeyword, setNewKeyword] = useState('');
  const [newType, setNewType] = useState<'normal' | 'regex'>('normal');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inputKey, setInputKey] = useState(0); // 用于强制重新渲染输入框
  const inputRef = useRef<HTMLInputElement>(null); // 用于直接操作输入框 DOM
  const mounted = useHydrated();
  const dragControls = useDragControls();
  const loadConfigRef = useRef(loadConfig);
  loadConfigRef.current = loadConfig;
  const loadErrorLabelRef = useRef(loadErrorLabel);
  loadErrorLabelRef.current = loadErrorLabel;

  useEscapeKey(isOpen && mounted, onClose);

  // 阻止背景滚动
  useFixedBodyScrollLock(isOpen && mounted);

  // 加载配置
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const run = async () => {
      setLoading(true);
      try {
        const loaded = await loadConfigRef.current();
        if (active) {
          setConfig(loaded);
        }
      } catch (error) {
        console.error(loadErrorLabelRef.current, error);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const applyNormalize = (prev: TConfig): TConfig =>
    normalizeConfig ? normalizeConfig(prev) : prev;

  // 保存配置
  const handleSave = async () => {
    const nextConfig = beforeSave ? beforeSave(config) : config;
    if (!nextConfig) {
      return;
    }

    setSaving(true);
    try {
      await saveConfig(nextConfig);
      if (onConfigUpdate) {
        onConfigUpdate(nextConfig);
      }
      if (onShowToast) {
        onShowToast('保存成功！', 'success');
      }
      // 延迟关闭面板，让用户看到toast
      setTimeout(() => {
        onClose();
      }, 300);
    } catch (error) {
      console.error(saveErrorLabel, error);
      if (onShowToast) {
        onShowToast('保存失败，请重试', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  // 添加规则
  const handleAddRule = () => {
    if (!newKeyword.trim()) {
      if (onShowToast) {
        onShowToast('请输入关键字', 'info');
      }
      return;
    }

    const newRule: AnyFilterRule = {
      keyword: newKeyword.trim(),
      type: newType,
      enabled: true,
      id: Date.now().toString(),
    };

    setConfig((prev) => {
      const normalized = applyNormalize(prev);
      return {
        ...normalized,
        rules: [...normalized.rules, newRule],
      };
    });

    // 清空输入框并强制重新渲染
    setNewKeyword('');

    // 使用 setTimeout 确保在状态更新后操作 DOM
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.value = ''; // 直接清空 DOM 值
        inputRef.current.blur(); // 失去焦点，阻止自动填充
      }
      setInputKey((prev) => prev + 1); // 强制重新渲染输入框
    }, 0);
  };

  // 删除规则
  const handleDeleteRule = (id: string | undefined) => {
    if (!id) return;
    setConfig((prev) => {
      const normalized = applyNormalize(prev);
      return {
        ...normalized,
        rules: normalized.rules.filter((rule) => rule.id !== id),
      };
    });
  };

  // 切换规则启用状态
  const handleToggleRule = (id: string | undefined) => {
    if (!id) return;
    setConfig((prev) => {
      const normalized = applyNormalize(prev);
      return {
        ...normalized,
        rules: normalized.rules.map((rule) =>
          rule.id === id ? { ...rule, enabled: !rule.enabled } : rule
        ),
      };
    });
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.y > 100 || info.velocity.y > 500) {
      onClose();
    }
  };

  if (!mounted) return null;

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div
          key={`${variant}-filter-overlay`}
          className={`fixed inset-0 ${zIndexClass} flex items-end justify-center`}
          style={{
            touchAction: 'none',
          }}
        >
          {/* 背景遮罩 */}
          <m.div
            key={`${variant}-filter-scrim`}
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            onWheel={(e) => {
              e.preventDefault();
            }}
            style={
              backdropBlur
                ? {
                    backdropFilter: 'blur(4px)',
                    touchAction: 'none',
                  }
                : {
                    touchAction: 'none',
                  }
            }
          />

          {/* 弹窗主体 */}
          <m.div
            key={`${variant}-filter-surface`}
            role='dialog'
            aria-modal='true'
            aria-label={title}
            className={surfaceClassName}
            initial={{ y: '100%' }}
            animate={{ y: 0, transition: F1_SPRING.sheet }}
            exit={{ y: '100%', transition: F1_TRANSITIONS.modalExit }}
            drag='y'
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            style={{
              paddingBottom: 'env(safe-area-inset-bottom)',
              overscrollBehavior: 'contain',
              touchAction: 'auto',
            }}
          >
            {/* 顶部拖拽指示器与头部（绑定下拉关闭手势） */}
            <div
              className='shrink-0 cursor-grab active:cursor-grabbing select-none'
              onPointerDown={(e) => dragControls.start(e)}
              style={{ touchAction: 'none' }}
            >
              <div className='pt-3 pb-2'>
                <div className='flex justify-center'>
                  <div className='w-12 h-1.5 bg-gray-300 dark:bg-gray-600 rounded-full'></div>
                </div>
              </div>

              <div className='flex items-center justify-between px-4 pb-3 border-b border-gray-100 dark:border-gray-800'>
                <h2 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
                  {title}
                </h2>
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onClose}
                  className='p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors duration-150'
                  aria-label='关闭'
                >
                  <X size={20} className='text-gray-500 dark:text-gray-400' />
                </button>
              </div>
            </div>

            {/* 内容区域 */}
            <div className='min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-4'>
              {/* 添加规则 */}
              <div className='bg-gray-50 dark:bg-gray-800 rounded-xl p-4 space-y-3'>
                {topSlot?.(config, setConfig)}
                <h3 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                  添加屏蔽规则
                </h3>
                <div className='space-y-3'>
                  <input
                    key={inputKey}
                    ref={inputRef}
                    type='text'
                    value={newKeyword}
                    onChange={(e) => setNewKeyword(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleAddRule()}
                    placeholder={placeholder}
                    autoComplete='off'
                    autoCorrect='off'
                    autoCapitalize='off'
                    spellCheck='false'
                    data-form-type='other'
                    data-lpignore='true'
                    className={`w-full px-4 py-3 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg border border-gray-200 dark:border-gray-600 focus:border-apex-accent focus:outline-none focus:ring-2 focus:ring-apex-accent/20 ${inputTransitionClass}`}
                  />
                  <div className='flex gap-2'>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as 'normal' | 'regex')}
                      className={`flex-1 px-4 py-3 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg border border-gray-200 dark:border-gray-600 focus:border-apex-accent focus:outline-none focus:ring-2 focus:ring-apex-accent/20 ${inputTransitionClass}`}
                    >
                      <option value='normal'>普通模式</option>
                      <option value='regex'>正则模式</option>
                    </select>
                    <ApexButton
                      tone='primary'
                      size='lg'
                      pull={false}
                      icon={<Plus size={18} aria-hidden='true' />}
                      iconPosition='start'
                      onClick={handleAddRule}
                      className='!rounded-xl'
                    >
                      添加
                    </ApexButton>
                  </div>
                </div>
                <p className='text-xs text-gray-500 dark:text-gray-400 leading-relaxed'>
                  {helpText}
                </p>
              </div>

              {/* 规则列表 */}
              <FilterRuleList
                variant={variant}
                rules={config.rules}
                loading={loading}
                onToggle={handleToggleRule}
                onDelete={handleDeleteRule}
              />
            </div>

            {/* 底部按钮 */}
            <FilterRuleFooter saving={saving} onClose={onClose} onSave={handleSave} />
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  return createPortal(content, document.body);
}
