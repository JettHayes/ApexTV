// React Hook for Live Page Synchronization
'use client';

import { useCallback, useEffect, useRef } from 'react';

import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import type { LiveState } from '@/types/watch-room';

export interface LiveChannelSyncCoreOptions {
  channelId: string;
  channelName: string;
  channelUrl: string;
  onRemoteChange?: (state: LiveState) => void;
  logPrefix?: string;
}

export function useLiveChannelSyncCore({
  channelId,
  channelName,
  channelUrl,
  onRemoteChange,
  logPrefix,
}: LiveChannelSyncCoreOptions) {
  const watchRoom = useWatchRoomContextSafe();
  const syncingRef = useRef(false); // 防止循环同步

  // 检查是否在房间内
  const isInRoom = !!(watchRoom && watchRoom.currentRoom);
  const isOwner = watchRoom?.isOwner || false;
  const currentRoom = watchRoom?.currentRoom;
  const socket = watchRoom?.socket;

  // 房主：广播频道/源切换
  const broadcastChange = useCallback(() => {
    if (!isOwner || !socket || syncingRef.current || !watchRoom) return;
    if (!channelId || !channelName || !channelUrl) return;

    const state: LiveState = {
      type: 'live',
      channelId,
      channelName,
      channelUrl,
    };

    if (logPrefix) {
      console.log(`${logPrefix} Broadcasting channel change:`, state);
    }
    watchRoom.changeLiveChannel(state);
  }, [isOwner, socket, channelId, channelName, channelUrl, watchRoom, logPrefix]);

  // 房员：接收并同步房主的切换
  useEffect(() => {
    if (!socket || !currentRoom || isOwner || !isInRoom) return;

    const handleLiveChange = (state: LiveState) => {
      if (syncingRef.current) return;

      if (logPrefix) {
        console.log(`${logPrefix} Received channel change:`, state);
      }
      syncingRef.current = true;

      try {
        onRemoteChange?.(state);
      } finally {
        setTimeout(() => {
          syncingRef.current = false;
        }, 1000);
      }
    };

    socket.on('live:change', handleLiveChange);

    return () => {
      socket.off('live:change', handleLiveChange);
    };
  }, [socket, currentRoom, isOwner, onRemoteChange, isInRoom, logPrefix]);

  // 房主：当频道/源改变时自动广播
  useEffect(() => {
    if (!isOwner || !channelId || !isInRoom) return;

    // 防止初始化时广播
    if (syncingRef.current) return;

    const timer = setTimeout(() => {
      broadcastChange();
    }, 500); // 延迟广播，避免频繁触发

    return () => clearTimeout(timer);
  }, [isOwner, channelId, channelUrl, broadcastChange, isInRoom]);

  return {
    isInRoom,
    isOwner,
    shouldDisableControls: isInRoom && !isOwner,
    broadcastChange,
  };
}

interface UseLiveSyncOptions {
  currentChannelId: string;
  currentChannelName: string;
  currentChannelUrl: string;
  onChannelChange?: (channelId: string, channelUrl: string) => void;
}

export function useLiveSync({
  currentChannelId,
  currentChannelName,
  currentChannelUrl,
  onChannelChange,
}: UseLiveSyncOptions) {
  const handleRemoteChange = useCallback(
    (state: LiveState) => {
      if (onChannelChange) {
        onChannelChange(state.channelId, state.channelUrl);
      }
    },
    [onChannelChange]
  );

  const { isInRoom, isOwner, shouldDisableControls, broadcastChange } =
    useLiveChannelSyncCore({
      channelId: currentChannelId,
      channelName: currentChannelName,
      channelUrl: currentChannelUrl,
      onRemoteChange: handleRemoteChange,
      logPrefix: '[LiveSync]',
    });

  return {
    isInRoom,
    isOwner,
    shouldDisableControls, // 房员禁用频道切换
    broadcastChannelChange: broadcastChange, // 导出供手动调用
  };
}
