'use client';

import { Plus, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';

import { F1_TRANSITIONS } from '@/lib/motion';
import type { DanmakuFilterRule, EpisodeFilterRule } from '@/lib/types';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

const ruleStyles = {
  danmaku: {
    spinnerClass: 'w-4 h-4 border-2 border-gray-300 border-t-teal-500 rounded-full animate-spin',
    enabledClass: 'text-apex-accent-on-soft hover:text-apex-accent-on-soft transition-colors duration-150',
  },
  episode: {
    spinnerClass: 'w-4 h-4 border-2 border-gray-300 border-t-green-500 rounded-full animate-spin',
    enabledClass: 'text-green-500 hover:text-green-400 transition-colors duration-150',
  },
};

interface FilterRuleListProps {
  rules: readonly (DanmakuFilterRule | EpisodeFilterRule)[];
  variant: keyof typeof ruleStyles;
  loading: boolean;
  onToggle: (id: string | undefined) => void;
  onDelete: (id: string | undefined) => void;
}

export function FilterRuleList({
  rules,
  variant,
  loading,
  onToggle,
  onDelete,
}: FilterRuleListProps) {
  const { spinnerClass, enabledClass } = ruleStyles[variant];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          当前规则
        </h3>
        <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full">
          <AnimatedNumber value={rules.length} />
        </span>
      </div>

      {loading ? (
        <div className='text-center py-12 text-gray-500 dark:text-gray-400'>
          <div className='inline-flex items-center gap-2'>
            <div className={spinnerClass}></div>
            <span>加载中...</span>
          </div>
        </div>
      ) : (
        <>
          <div>
            <AnimatePresence initial={false}>
              {rules.map((rule) => (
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
                        onClick={() => onToggle(rule.id)}
                        className='flex-shrink-0 active:scale-95 transition-transform duration-150'
                      >
                        {rule.enabled ? (
                          <ToggleRight
                            size={28}
                            className={enabledClass}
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
                        onClick={() => onDelete(rule.id)}
                        className='flex-shrink-0 !text-red-500 dark:!text-red-400'
                        aria-label='删除规则'
                      />
                    </div>
                  </div>
                </m.div>
              ))}
            </AnimatePresence>
          </div>
          {rules.length === 0 && (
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
  );
}

interface FilterRuleFooterProps {
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
}

export function FilterRuleFooter({ saving, onClose, onSave }: FilterRuleFooterProps) {
  return (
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
          onClick={onSave}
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
  );
}
