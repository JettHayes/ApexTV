'use client';

import { ToggleLeft, ToggleRight } from 'lucide-react';

import { getEpisodeFilterConfig, saveEpisodeFilterConfig } from '@/lib/db.client';
import { normalizeEpisodeFilterConfig } from '@/lib/episode-filter';
import { EpisodeFilterConfig } from '@/lib/types';

import { FilterRuleSheet } from '@/components/FilterRuleSheet';

interface EpisodeFilterSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdate?: (config: EpisodeFilterConfig) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const createInitialEpisodeConfig = (): EpisodeFilterConfig =>
  normalizeEpisodeFilterConfig();

async function loadEpisodeConfig(): Promise<EpisodeFilterConfig> {
  const loadedConfig = await getEpisodeFilterConfig();
  return loadedConfig
    ? normalizeEpisodeFilterConfig(loadedConfig)
    : normalizeEpisodeFilterConfig();
}

export default function EpisodeFilterSettings({
  isOpen,
  onClose,
  onConfigUpdate,
  onShowToast,
}: EpisodeFilterSettingsProps) {
  return (
    <FilterRuleSheet<EpisodeFilterConfig>
      isOpen={isOpen}
      onClose={onClose}
      variant='episode'
      title='集数屏蔽设置'
      placeholder='输入要屏蔽的集数关键字（如：预告、花絮）'
      helpText={
        <>
          💡 普通模式：集数标题包含关键字即命中规则
          <br />
          🔄 相反模式：仅显示命中规则的集数
          <br />
          🔧 正则模式：支持正则表达式匹配（如：^预告.*匹配以&quot;预告&quot;开头的集数）
        </>
      }
      zIndexClass='z-[10000]'
      surfaceClassName='ptv-dialog ptv-dialog-edge relative w-full rounded-t-3xl overflow-hidden max-h-[85dvh] flex flex-col'
      inputTransitionClass='transition-colors duration-150'
      initialConfig={createInitialEpisodeConfig}
      normalizeConfig={normalizeEpisodeFilterConfig}
      loadConfig={loadEpisodeConfig}
      saveConfig={saveEpisodeFilterConfig}
      beforeSave={(config) => {
        const normalizedConfig = normalizeEpisodeFilterConfig(config);
        if (normalizedConfig.reverseMode && normalizedConfig.rules.length === 0) {
          if (onShowToast) {
            onShowToast('启用相反模式时，至少需要添加一条规则', 'info');
          }
          return null;
        }
        return normalizedConfig;
      }}
      loadErrorLabel='加载集数过滤配置失败:'
      saveErrorLabel='保存集数过滤配置失败:'
      topSlot={(config, setConfig) => (
        <div className='flex items-start justify-between gap-3 rounded-xl bg-white dark:bg-gray-700/60 border border-gray-200 dark:border-gray-600 px-4 py-3'>
          <div className='min-w-0'>
            <h3 className='text-sm font-medium text-gray-800 dark:text-gray-200'>
              相反模式
            </h3>
            <p className='mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400'>
              开启后，将屏蔽改为仅显示符合规则的集数。
            </p>
            <p className='mt-1 text-xs leading-relaxed text-amber-600 dark:text-amber-400'>
              启用时必须至少保留一条规则才能保存。
            </p>
          </div>
          <button
            type='button'
            role='switch'
            aria-checked={Boolean(config.reverseMode)}
            aria-label={config.reverseMode ? '关闭相反模式' : '开启相反模式'}
            onClick={() =>
              setConfig((prev) => {
                const normalizedConfig = normalizeEpisodeFilterConfig(prev);
                return {
                  ...normalizedConfig,
                  reverseMode: !normalizedConfig.reverseMode,
                };
              })
            }
            className='flex-shrink-0 active:scale-95 transition-transform duration-150'
            title={config.reverseMode ? '关闭相反模式' : '开启相反模式'}
          >
            {config.reverseMode ? (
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
        </div>
      )}
      onConfigUpdate={onConfigUpdate}
      onShowToast={onShowToast}
    />
  );
}
