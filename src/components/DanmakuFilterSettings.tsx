'use client';

import { getDanmakuFilterConfig, saveDanmakuFilterConfig } from '@/lib/db.client';
import { DanmakuFilterConfig } from '@/lib/types';

import { FilterRuleSheet } from '@/components/FilterRuleSheet';

interface DanmakuFilterSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdate?: (config: DanmakuFilterConfig) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const createInitialDanmakuConfig = (): DanmakuFilterConfig => ({ rules: [] });

async function loadDanmakuConfig(): Promise<DanmakuFilterConfig> {
  const loadedConfig = await getDanmakuFilterConfig();
  if (!loadedConfig) {
    return { rules: [] };
  }
  return {
    ...loadedConfig,
    rules: (loadedConfig.rules ?? []).map((rule, index) => ({
      ...rule,
      id: rule.id || `legacy-${rule.type}-${rule.keyword}-${index}`,
    })),
  };
}

export default function DanmakuFilterSettings({
  isOpen,
  onClose,
  onConfigUpdate,
  onShowToast,
}: DanmakuFilterSettingsProps) {
  return (
    <FilterRuleSheet<DanmakuFilterConfig>
      isOpen={isOpen}
      onClose={onClose}
      variant='danmaku'
      title='弹幕关键字屏蔽设置'
      placeholder='输入要屏蔽的关键字'
      helpText={
        <>
          💡 普通模式：包含关键字即屏蔽
          <br />
          🔧 正则模式：支持正则表达式匹配
        </>
      }
      zIndexClass='z-[2000]'
      backdropBlur
      surfaceClassName='ptv-modal-surface relative flex w-full flex-col overflow-hidden rounded-t-3xl max-h-[85dvh]'
      inputTransitionClass='transition-all duration-200'
      initialConfig={createInitialDanmakuConfig}
      loadConfig={loadDanmakuConfig}
      saveConfig={saveDanmakuFilterConfig}
      loadErrorLabel='加载弹幕过滤配置失败:'
      saveErrorLabel='保存弹幕过滤配置失败:'
      onConfigUpdate={onConfigUpdate}
      onShowToast={onShowToast}
    />
  );
}
