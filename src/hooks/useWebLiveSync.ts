// React Hook for Web Live Page Synchronization
'use client';

import { useCallback } from 'react';

import { useLiveChannelSyncCore } from '@/hooks/useLiveSync';

import type { LiveState } from '@/types/watch-room';

interface UseWebLiveSyncOptions {
  currentSourceKey: string;
  currentSourceName: string;
  currentSourcePlatform: string;
  currentSourceRoomId: string;
  onSourceChange?: (sourceKey: string, platform: string, roomId: string) => void;
}

export function useWebLiveSync({
  currentSourceKey,
  currentSourceName,
  currentSourcePlatform,
  currentSourceRoomId,
  onSourceChange,
}: UseWebLiveSyncOptions) {
  // 使用 channelId 存储 sourceKey，channelUrl 存储 platform:roomId
  const encodedChannelUrl =
    currentSourcePlatform && currentSourceRoomId
      ? `${currentSourcePlatform}:${currentSourceRoomId}`
      : '';

  const handleRemoteChange = useCallback(
    (state: LiveState) => {
      // 解析 channelUrl 获取 platform 和 roomId
      const separator = state.channelUrl.indexOf(':');
      const platform = separator < 0 ? '' : state.channelUrl.slice(0, separator);
      const roomId = separator < 0 ? '' : state.channelUrl.slice(separator + 1);

      // 调用回调函数来切换直播源
      if (onSourceChange && platform && roomId) {
        onSourceChange(state.channelId, platform, roomId);
      }
    },
    [onSourceChange]
  );

  const { isInRoom, isOwner, shouldDisableControls, broadcastChange } =
    useLiveChannelSyncCore({
      channelId: currentSourceKey,
      channelName: currentSourceName,
      channelUrl: encodedChannelUrl,
      onRemoteChange: handleRemoteChange,
    });

  return {
    isInRoom,
    isOwner,
    shouldDisableControls, // 房员禁用直播源切换
    broadcastSourceChange: broadcastChange, // 导出供手动调用
  };
}
