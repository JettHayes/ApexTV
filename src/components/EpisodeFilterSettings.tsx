/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { Plus, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import {
  AnimatePresence,
  type PanInfo,
  useDragControls,
} from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { getEpisodeFilterConfig, saveEpisodeFilterConfig } from '@/lib/db.client';
import { normalizeEpisodeFilterConfig } from '@/lib/episode-filter';
import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';
import { EpisodeFilterConfig, EpisodeFilterRule } from '@/lib/types';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

interface EpisodeFilterSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdate?: (config: EpisodeFilterConfig) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export default function EpisodeFilterSettings({
  isOpen,
  onClose,
  onConfigUpdate,
  onShowToast,
}: EpisodeFilterSettingsProps) {
  const [config, setConfig] = useState<EpisodeFilterConfig>(normalizeEpisodeFilterConfig());
  const [newKeyword, setNewKeyword] = useState('');
  const [newType, setNewType] = useState<'normal' | 'regex'>('normal');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inputKey, setInputKey] = useState(0); // 用于强制重新渲染输入框
  const inputRef = useRef<HTMLInputElement>(null); // 用于直接操作输入框 DOM
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const dragControls = useDragControls();

  // Escape 关闭
  useEffect(() => {
    if (!isOpen || !mounted) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, mounted, onClose]);

  // 阻止背景滚动
  useEffect(() => {
    if (isOpen && mounted) {
      // 保存当前滚动位置
      const scrollY = window.scrollY;
      const scrollX = window.scrollX;
      const body = document.body;
      const html = document.documentElement;

      // 获取滚动条宽度
      const scrollBarWidth = window.innerWidth - html.clientWidth;

      // 保存原始样式
      const originalBodyStyle = {
        position: body.style.position,
        top: body.style.top,
        left: body.style.left,
        right: body.style.right,
        width: body.style.width,
        paddingRight: body.style.paddingRight,
        overflow: body.style.overflow,
      };

      // 设置body样式来阻止滚动，但保持原位置
      body.style.position = 'fixed';
      body.style.top = `-${scrollY}px`;
      body.style.left = `-${scrollX}px`;
      body.style.right = '0';
      body.style.width = '100%';
      body.style.overflow = 'hidden';
      body.style.paddingRight = `${scrollBarWidth}px`;

      return () => {
        // 恢复所有原始样式
        body.style.position = originalBodyStyle.position;
        body.style.top = originalBodyStyle.top;
        body.style.left = originalBodyStyle.left;
        body.style.right = originalBodyStyle.right;
        body.style.width = originalBodyStyle.width;
        body.style.paddingRight = originalBodyStyle.paddingRight;
        body.style.overflow = originalBodyStyle.overflow;

        // 使用 requestAnimationFrame 确保样式恢复后再滚动
        requestAnimationFrame(() => {
          window.scrollTo(scrollX, scrollY);
        });
      };
    }
  }, [isOpen, mounted]);

  // 加载配置
  useEffect(() => {
    if (isOpen) {
      loadConfig();
    }
  }, [isOpen]);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const loadedConfig = await getEpisodeFilterConfig();
      if (loadedConfig) {
        setConfig(normalizeEpisodeFilterConfig(loadedConfig));
      } else {
        setConfig(normalizeEpisodeFilterConfig());
      }
    } catch (error) {
      console.error('加载集数过滤配置失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleReverseMode = () => {
    setConfig((prev) => {
      const normalizedConfig = normalizeEpisodeFilterConfig(prev);
      return {
        ...normalizedConfig,
        reverseMode: !normalizedConfig.reverseMode,
      };
    });
  };

  // 保存配置
  const handleSave = async () => {
    const normalizedConfig = normalizeEpisodeFilterConfig(config);
    if (normalizedConfig.reverseMode && normalizedConfig.rules.length === 0) {
      if (onShowToast) {
        onShowToast('启用相反模式时，至少需要添加一条规则', 'info');
      }
      return;
    }

    setSaving(true);
    try {
      await saveEpisodeFilterConfig(normalizedConfig);
      if (onConfigUpdate) {
        onConfigUpdate(normalizedConfig);
      }
      if (onShowToast) {
        onShowToast('保存成功！', 'success');
      }
      // 延迟关闭面板，让用户看到toast
      setTimeout(() => {
        onClose();
      }, 300);
    } catch (error) {
      console.error('保存集数过滤配置失败:', error);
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

    const newRule: EpisodeFilterRule = {
      keyword: newKeyword.trim(),
      type: newType,
      enabled: true,
      id: Date.now().toString(),
    };

    setConfig((prev) => {
      const normalizedConfig = normalizeEpisodeFilterConfig(prev);
      return {
        ...normalizedConfig,
        rules: [...normalizedConfig.rules, newRule],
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
      setInputKey(prev => prev + 1); // 强制重新渲染输入框
    }, 0);
  };

  // 删除规则
  const handleDeleteRule = (id: string | undefined) => {
    if (!id) return;
    setConfig((prev) => {
      const normalizedConfig = normalizeEpisodeFilterConfig(prev);
      return {
        ...normalizedConfig,
        rules: normalizedConfig.rules.filter((rule) => rule.id !== id),
      };
    });
  };

  // 切换规则启用状态
  const handleToggleRule = (id: string | undefined) => {
    if (!id) return;
    setConfig((prev) => {
      const normalizedConfig = normalizeEpisodeFilterConfig(prev);
      return {
        ...normalizedConfig,
        rules: normalizedConfig.rules.map((rule) =>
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
          key='episode-filter-overlay'
          className='fixed inset-0 z-[10000] flex items-end justify-center'
          style={{
            touchAction: 'none',
          }}
        >
          {/* 背景遮罩 */}
          <m.div
            key='episode-filter-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            onWheel={(e) => {
              e.preventDefault();
            }}
            style={{
              touchAction: 'none',
            }}
          />

          {/* 弹窗主体 */}
          <m.div
            key='episode-filter-surface'
            role='dialog'
            aria-modal='true'
            aria-label='集数屏蔽设置'
            className='ptv-dialog ptv-dialog-edge relative w-full rounded-t-3xl overflow-hidden max-h-[85dvh] flex flex-col'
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
                  集数屏蔽设置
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
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
          {/* 添加规则 */}
          <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3 rounded-xl bg-white dark:bg-gray-700/60 border border-gray-200 dark:border-gray-600 px-4 py-3">
              <div className="min-w-0">
                <h3 className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  相反模式
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  开启后，将屏蔽改为仅显示符合规则的集数。
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-600 dark:text-amber-400">
                  启用时必须至少保留一条规则才能保存。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(config.reverseMode)}
                aria-label={config.reverseMode ? '关闭相反模式' : '开启相反模式'}
                onClick={handleToggleReverseMode}
                className="flex-shrink-0 active:scale-95 transition-transform duration-150"
                title={config.reverseMode ? '关闭相反模式' : '开启相反模式'}
              >
                {config.reverseMode ? (
                  <ToggleRight
                    size={28}
                    className="text-green-500 hover:text-green-400 transition-colors duration-150"
                  />
                ) : (
                  <ToggleLeft
                    size={28}
                    className="text-gray-400 hover:text-gray-300 transition-colors duration-150"
                  />
                )}
              </button>
            </div>

            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
              添加屏蔽规则
            </h3>
            <div className="space-y-3">
              <input
                key={inputKey}
                ref={inputRef}
                type="text"
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleAddRule()}
                placeholder="输入要屏蔽的集数关键字（如：预告、花絮）"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck="false"
                data-form-type="other"
                data-lpignore="true"
                className="w-full px-4 py-3 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg border border-gray-200 dark:border-gray-600 focus:border-apex-accent focus:outline-none focus:ring-2 focus:ring-apex-accent/20 transition-colors duration-150"
              />
              <div className="flex gap-2">
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as 'normal' | 'regex')}
                  className="flex-1 px-4 py-3 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg border border-gray-200 dark:border-gray-600 focus:border-apex-accent focus:outline-none focus:ring-2 focus:ring-apex-accent/20 transition-colors duration-150"
                >
                  <option value="normal">普通模式</option>
                  <option value="regex">正则模式</option>
                </select>
                <ApexButton
                  tone="primary"
                  size="lg"
                  pull={false}
                  icon={<Plus size={18} aria-hidden="true" />}
                  iconPosition="start"
                  onClick={handleAddRule}
                  className="!rounded-xl"
                >
                  添加
                </ApexButton>
              </div>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
              💡 普通模式：集数标题包含关键字即命中规则<br/>
              🔄 相反模式：仅显示命中规则的集数<br/>
              🔧 正则模式：支持正则表达式匹配（如：^预告.*匹配以"预告"开头的集数）
            </p>
          </div>

          {/* 规则列表 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
                当前规则
              </h3>
              <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full">
                <AnimatedNumber value={config.rules.length} />
              </span>
            </div>

            {loading ? (
              <div className='text-center py-12 text-gray-500 dark:text-gray-400'>
                <div className='inline-flex items-center gap-2'>
                  <div className='w-4 h-4 border-2 border-gray-300 border-t-green-500 rounded-full animate-spin'></div>
                  <span>加载中...</span>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <AnimatePresence initial={false}>
                    {config.rules.map((rule) => (
                      <m.div
                        key={rule.id}
                        initial={{ opacity: 0, y: -8, height: 0 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          height: 'auto',
                          transition: F1_TRANSITIONS.collapse,
                        }}
                        exit={{
                          opacity: 0,
                          y: -6,
                          height: 0,
                          transition: F1_TRANSITIONS.fast,
                        }}
                        className='overflow-hidden'
                      >
                        <div className='pb-2'>
                          <div className='bg-gray-50 dark:bg-gray-800 rounded-xl p-4 flex items-center gap-3 active:bg-gray-100 dark:active:bg-gray-750 transition-colors duration-150'>
                          {/* 启用/禁用按钮 */}
                          <button
                            type='button'
                            role='switch'
                            aria-checked={rule.enabled}
                            aria-label={rule.enabled ? `禁用规则 ${rule.keyword}` : `启用规则 ${rule.keyword}`}
                            onClick={() => handleToggleRule(rule.id)}
                            className='flex-shrink-0 active:scale-95 transition-transform duration-150'
                          >
                            {rule.enabled ? (
                              <ToggleRight
                                size={28}
                                className='text-green-500 hover:text-green-400 transition-colors duration-150'
                              />
                            ) : (
                              <ToggleLeft
                                size={28}
                                className='text-gray-400 hover:text-gray-300 transition-colors duration-150'
                              />
                            )}
                          </button>

                          {/* 关键字 */}
                          <div className='flex-1 min-w-0'>
                            <div className='flex flex-col gap-1.5'>
                              <span
                                className={`font-mono text-sm break-all leading-relaxed ${
                                  rule.enabled ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'
                                }`}
                              >
                                {rule.keyword}
                              </span>
                              <span
                                className={`inline-flex items-center self-start text-xs px-2.5 py-1 rounded-full font-medium ${
                                  rule.type === 'regex'
                                    ? 'bg-apex-selected dark:bg-apex-selected/30 text-apex-accent-on-soft dark:text-apex-accent-on-soft'
                                    : 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                }`}
                              >
                                {rule.type === 'regex' ? '🔧 正则' : '💬 普通'}
                              </span>
                            </div>
                          </div>

                          {/* 删除按钮 */}
                          <ApexButton
                            tone='surface'
                            size='sm'
                            iconOnly
                            pull={false}
                            icon={<Trash2 size={16} aria-hidden='true' />}
                            onClick={() => handleDeleteRule(rule.id)}
                            className='flex-shrink-0 !text-red-500 dark:!text-red-400'
                            aria-label='删除规则'
                          />
                          </div>
                        </div>
                      </m.div>
                    ))}
                  </AnimatePresence>
                </div>
                {config.rules.length === 0 && (
                  <m.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, transition: F1_TRANSITIONS.fast }}
                    className='text-center py-12 text-gray-500 dark:text-gray-400'
                  >
                    <div className='inline-flex flex-col items-center gap-3'>
                      <div className='w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center'>
                        <Plus size={24} className='text-gray-400' />
                      </div>
                      <div>
                        <p className='font-medium'>暂无屏蔽规则</p>
                        <p className='text-sm mt-1'>点击上方添加关键字</p>
                      </div>
                    </div>
                  </m.div>
                )}
              </>
            )}
          </div>
        </div>

        {/* 底部按钮 */}
        <div className="shrink-0 border-t border-gray-100 dark:border-gray-800 px-4 py-4">
          <div className="flex gap-3">
            <ApexButton
              tone="surface"
              size="lg"
              pull={false}
              onClick={onClose}
              className="flex-1 !rounded-xl"
            >
              取消
            </ApexButton>
            <ApexButton
              tone="primary"
              size="lg"
              pull={false}
              onClick={handleSave}
              disabled={saving}
              className="flex-1 !rounded-xl"
            >
              {saving ? (
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>保存中...</span>
                </span>
              ) : (
                '保存'
              )}
            </ApexButton>
          </div>
        </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  // 使用 Portal 将组件渲染到 document.body
  return createPortal(content, document.body);
}
