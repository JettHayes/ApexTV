// 全局聊天悬浮窗和房间信息按钮
'use client';

import { AlertCircle, Crown, Info, Link, Loader2, LogOut, Maximize2, MessageCircle, Minimize2, Send, Smile, Users, X, XCircle } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { usePathname } from 'next/navigation';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';

import { useVoiceChat } from '@/hooks/useVoiceChat';
import { F1_SPRING, F1_TRANSITIONS, smoothScrollBehavior } from '@/lib/motion';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  AnimatedCopyCheckIcon,
  AnimatedMicIcon,
  AnimatedNumber,
  AnimatedVolumeIcon,
} from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

const EMOJI_LIST = ['😀', '😂', '😍', '🥰', '😎', '🤔', '👍', '👏', '🎉', '❤️', '🔥', '⭐'];

interface ViewportBounds {
  width: number;
  height: number;
  bottomInset: number;
  isFullscreen: boolean;
}

const INITIAL_VIEWPORT_BOUNDS: ViewportBounds = {
  width: 1280,
  height: 800,
  bottomInset: 0,
  isFullscreen: false,
};

function readViewportBounds(): ViewportBounds {
  if (typeof window === 'undefined') {
    return INITIAL_VIEWPORT_BOUNDS;
  }
  const vv = window.visualViewport;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return {
    width: Math.round(vv?.width || window.innerWidth),
    height: Math.round(vv?.height || window.innerHeight),
    bottomInset: vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0,
    isFullscreen: Boolean(document.fullscreenElement || doc.webkitFullscreenElement),
  };
}

export default function ChatFloatingWindow() {
  const pathname = usePathname();
  const watchRoom = useWatchRoomContextSafe();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [message, setMessage] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showRoomInfo, setShowRoomInfo] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [viewport, setViewport] = useState<ViewportBounds>(INITIAL_VIEWPORT_BOUNDS);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastMessageCountRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  const isMinimizedRef = useRef(isMinimized);
  const currentRoomIdRef = useRef<string | null>(null);

  const syncViewportBounds = useCallback(() => {
    setViewport(readViewportBounds());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(syncViewportBounds);
    const vv = window.visualViewport;
    window.addEventListener('resize', syncViewportBounds);
    window.addEventListener('orientationchange', syncViewportBounds);
    document.addEventListener('fullscreenchange', syncViewportBounds);
    document.addEventListener('webkitfullscreenchange', syncViewportBounds);
    vv?.addEventListener('resize', syncViewportBounds);
    vv?.addEventListener('scroll', syncViewportBounds);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncViewportBounds);
      window.removeEventListener('orientationchange', syncViewportBounds);
      document.removeEventListener('fullscreenchange', syncViewportBounds);
      document.removeEventListener('webkitfullscreenchange', syncViewportBounds);
      vv?.removeEventListener('resize', syncViewportBounds);
      vv?.removeEventListener('scroll', syncViewportBounds);
    };
  }, [syncViewportBounds]);

  // 语音聊天状态
  const [isMicEnabled, setIsMicEnabled] = useState(false);
  const [isSpeakerEnabled, setIsSpeakerEnabled] = useState(true);
  const [isReconnecting, setIsReconnecting] = useState(false);

  const hasRoom = Boolean(watchRoom?.currentRoom);
  const chatOpen = hasRoom && isOpen && !isMinimized;

  // 使用语音聊天hook
  const voiceChat = useVoiceChat({
    socket: watchRoom?.socket || null,
    roomId: watchRoom?.currentRoom?.id || null,
    isMicEnabled,
    isSpeakerEnabled,
    members: watchRoom?.members || [],
  });

  useEffect(() => {
    const openTools = () => { setIsOpen(true); setIsMinimized(false); };
    window.addEventListener('apex-open-room-tools', openTools);
    return () => window.removeEventListener('apex-open-room-tools', openTools);
  }, []);

  // 当房间变化时重置状态
  useEffect(() => {
    const roomId = watchRoom?.currentRoom?.id || null;
    if (roomId !== currentRoomIdRef.current) {
      currentRoomIdRef.current = roomId;
      lastMessageCountRef.current = 0;
      setUnreadCount(0);
      setIsOpen(false);
      setIsMinimized(false);
      setShowRoomInfo(false);
      setShowLeaveConfirm(false);
    }
  }, [watchRoom?.currentRoom?.id]);

  // 同步窗口状态到 ref
  useEffect(() => {
    isOpenRef.current = isOpen;
    isMinimizedRef.current = isMinimized;
  }, [isOpen, isMinimized]);

  // 自动滚动到底部
  useEffect(() => {
    if (messagesEndRef.current && watchRoom?.currentRoom) {
      messagesEndRef.current.scrollIntoView({ behavior: smoothScrollBehavior() });
    }
  }, [watchRoom?.chatMessages, watchRoom?.currentRoom]);

  // 跟踪未读消息数量
  useEffect(() => {
    if (!watchRoom?.chatMessages) {
      lastMessageCountRef.current = 0;
      return;
    }

    const currentCount = watchRoom.chatMessages.length;

    // 如果消息数量减少了（比如切换房间），重置计数器和未读数
    if (currentCount < lastMessageCountRef.current) {
      lastMessageCountRef.current = currentCount;
      setUnreadCount(0);
      return;
    }

    if (currentCount > lastMessageCountRef.current) {
      // 有新消息
      const newMessageCount = currentCount - lastMessageCountRef.current;

      if (!isOpenRef.current && !isMinimizedRef.current) {
        // 只有在聊天窗口完全关闭时才增加未读计数
        setUnreadCount(prev => prev + newMessageCount);
      }
    }
    lastMessageCountRef.current = currentCount;
  }, [watchRoom?.chatMessages]);

  // 打开聊天窗口时清空未读计数
  useEffect(() => {
    if (isOpen || isMinimized) {
      setUnreadCount(0);
    }
  }, [isOpen, isMinimized]);

  // Escape 关闭房间信息弹窗、表情选择器或聊天悬浮窗
  useEffect(() => {
    if (!hasRoom || showLeaveConfirm || (!showRoomInfo && !showEmojiPicker && !chatOpen)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (showRoomInfo) {
        setShowRoomInfo(false);
      } else if (showEmojiPicker) {
        setShowEmojiPicker(false);
      } else if (chatOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasRoom, showLeaveConfirm, showRoomInfo, showEmojiPicker, chatOpen]);

  // 处理手动重连
  const handleReconnect = async () => {
    if (!watchRoom?.manualReconnect) return;

    setIsReconnecting(true);
    try {
      await watchRoom.manualReconnect();
    } catch (error) {
      console.error('[ChatFloatingWindow] Reconnect failed:', error);
    } finally {
      setIsReconnecting(false);
    }
  };

  const isCompactViewport = viewport.width < 768;
  const isScreenRoom = pathname === '/watch-room/screen';
  const isMusicRoom = pathname === '/watch-room/music';

  // Clamp margins so floating controls never cover Leave, Mute, or Send buttons across resize/fullscreen/orientation
  const topClearance = Math.min(76, Math.max(12, Math.floor(viewport.height * 0.14)));
  const bottomClearance = viewport.bottomInset > 100 ? 12 : viewport.isFullscreen
    ? 76
    : isScreenRoom
      ? 76
      : isCompactViewport && !isMusicRoom
        ? 72
        : 16;
  const clampedChatWidth = Math.max(240, Math.min(isCompactViewport ? 340 : 384, viewport.width - 24));
  const clampedChatHeight = Math.max(0, Math.min(560, viewport.height - topClearance - bottomClearance));

  const fabStackStyle: CSSProperties = {
    right: 'max(12px, env(safe-area-inset-right))',
    bottom: `calc(${bottomClearance + viewport.bottomInset}px + env(safe-area-inset-bottom))`,
    maxWidth: 'calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right))',
  };

  const chatWindowStyle: CSSProperties = {
    width: `min(${clampedChatWidth}px, calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)))`,
    maxHeight: `min(${clampedChatHeight}px, calc(100dvh - ${topClearance + bottomClearance}px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))`,
  };

  // 如果没有加入房间，只显示重连按钮（如果需要）
  if (!watchRoom?.currentRoom) {
    // 重连失败时显示重连按钮
    if (watchRoom?.reconnectFailed) {
      return (
        <div
          className="f1-room-fab-stack fixed z-[700] flex flex-col items-end gap-3"
          style={fabStackStyle}
        >
          <ApexButton
            type="button"
            tone="primary"
            size="lg"
            iconOnly
            pull={false}
            onClick={handleReconnect}
            disabled={isReconnecting}
            className="group relative !bg-[var(--ptv-danger-fill)] !text-white shadow-2xl motion-safe:animate-pulse"
            aria-label="连接失败，点击重连"
            title="连接失败，点击重连"
          >
            {isReconnecting ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            )}
          </ApexButton>
        </div>
      );
    }
    return null;
  }

  const { chatMessages, sendChatMessage, members, isOwner, currentRoom, leaveRoom } = watchRoom;

  // 邀请链接：打开即自动加入当前房间
  const inviteUrl = typeof window !== 'undefined' && currentRoom
    ? `${window.location.origin}/watch-room?room=${currentRoom.id}`
    : '';

  const handleSendMessage = () => {
    if (!message.trim()) return;

    sendChatMessage(message.trim(), 'text');
    setMessage('');
    setShowEmojiPicker(false);
  };

  const handleSendEmoji = (emoji: string) => {
    sendChatMessage(emoji, 'emoji');
    setShowEmojiPicker(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleLeaveRoom = () => {
    setShowLeaveConfirm(true);
  };

  const handleConfirmLeaveRoom = () => {
    setShowLeaveConfirm(false);
    leaveRoom();
    setShowRoomInfo(false);
  };

  return (
    <>
      {/* 房间信息模态框 */}
      <AnimatePresence>
        {hasRoom && showRoomInfo && (
          <m.div
            key='room-info-scrim'
            className='fixed inset-0 z-[760] ptv-modal-scrim flex items-center justify-center p-3 sm:p-4'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={() => setShowRoomInfo(false)}
            onTouchMove={(e) => {
              e.preventDefault();
            }}
            onWheel={(e) => {
              e.preventDefault();
            }}
            style={{
              touchAction: 'none',
            }}
          >
            {/* 房间信息面板 */}
            <m.div
              key='room-info-dialog'
              role='dialog'
              aria-modal='true'
              aria-label='房间信息'
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: F1_SPRING.snappy }}
              exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
              className='f1-room-info-dialog ptv-dialog flex w-[min(28rem,calc(100vw-24px-env(safe-area-inset-left)-env(safe-area-inset-right)))] max-h-[calc(100dvh-24px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col overflow-hidden'
            >
            <div
              className='flex min-h-0 flex-1 flex-col p-5 sm:p-6'
              data-panel-content
              onTouchMove={(e) => {
                e.stopPropagation();
              }}
              style={{
                touchAction: 'auto',
              }}
            >
              {/* 标题栏 */}
              <div className='flex shrink-0 items-center justify-between mb-4'>
                <div className='flex items-center gap-3'>
                  <Info className='h-5 w-5 text-apex-accent' />
                  <h3 className='text-lg font-bold text-apex-text'>房间信息</h3>
                </div>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  iconOnly
                  pull={false}
                  onClick={() => setShowRoomInfo(false)}
                  className='!h-9 !w-9 rounded-full'
                  aria-label='关闭'
                >
                  <X className='h-5 w-5' />
                </ApexButton>
              </div>

              {/* 内容（可平滑滚动，防止横屏裁切底部退出按钮） */}
              <div className='min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-0.5'>
                {/* 房间基本信息 */}
                <div className='space-y-3'>
                  <div className='flex items-center justify-between gap-3 rounded-lg bg-gray-50 dark:bg-gray-800 p-3.5 border border-gray-200 dark:border-gray-700'>
                    <span className='shrink-0 text-sm font-medium text-gray-600 dark:text-gray-400'>房间名称</span>
                    <span className='min-w-0 break-words text-right text-sm font-semibold text-gray-900 dark:text-gray-100'>{currentRoom.name}</span>
                  </div>

                  <div className='flex items-center justify-between gap-3 rounded-lg bg-gray-50 dark:bg-gray-800 p-3.5 border border-gray-200 dark:border-gray-700'>
                    <span className='shrink-0 text-sm font-medium text-gray-600 dark:text-gray-400'>房间号</span>
                    <span className='text-lg font-mono font-bold text-gray-900 dark:text-gray-100'>{currentRoom.id}</span>
                  </div>

                  {currentRoom.description && (
                    <div className='rounded-lg bg-gray-50 dark:bg-gray-800 p-3.5 border border-gray-200 dark:border-gray-700'>
                      <span className='text-sm font-medium text-gray-600 dark:text-gray-400 block mb-1.5'>房间描述</span>
                      <p className='text-sm text-gray-700 dark:text-gray-300 break-words'>{currentRoom.description}</p>
                    </div>
                  )}

                  <div className='flex items-center justify-between gap-3 rounded-lg bg-gray-50 dark:bg-gray-800 p-3.5 border border-gray-200 dark:border-gray-700'>
                    <span className='shrink-0 text-sm font-medium text-gray-600 dark:text-gray-400'>房主</span>
                    <span className='min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-gray-100'>{currentRoom.ownerName}</span>
                  </div>
                </div>

                {/* 一键加入链接 */}
                <div className='rounded-lg bg-gray-50 dark:bg-gray-800 p-3.5 border border-gray-200 dark:border-gray-700'>
                  <div className='flex items-center gap-2 mb-2'>
                    <Link className='h-4 w-4 text-gray-600 dark:text-gray-400' />
                    <span className='text-sm font-medium text-gray-600 dark:text-gray-400'>一键加入链接</span>
                  </div>
                  <div className='flex items-center gap-2'>
                    <input
                      readOnly
                      value={inviteUrl}
                      onFocus={(e) => e.target.select()}
                      className='flex-1 min-w-0 min-h-[38px] rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 px-2.5 py-1.5 text-xs text-gray-600 dark:text-gray-300 truncate focus:outline-none'
                      aria-label='邀请链接'
                    />
                    <ApexButton
                      type='button'
                      tone='primary'
                      size='sm'
                      pull={false}
                      icon={<AnimatedCopyCheckIcon copied={inviteCopied} size={14} />}
                      iconPosition='start'
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inviteUrl);
                          setInviteCopied(true);
                          setTimeout(() => setInviteCopied(false), 2000);
                        } catch {
                          // 剪贴板不可用时回退到手动选择输入框
                        }
                      }}
                      className='!h-[38px] shrink-0 rounded-lg px-3 text-xs'
                    >
                      {inviteCopied ? '已复制' : '复制'}
                    </ApexButton>
                  </div>
                  <p className='mt-2 text-xs text-apex-muted'>
                    好友打开链接后即可自动加入房间（密码房仍需输入密码）
                  </p>
                </div>

                {/* 成员列表 */}
                <div className='rounded-lg bg-gray-50 dark:bg-gray-800 p-3.5 border border-gray-200 dark:border-gray-700'>
                  <div className='flex items-center gap-2 mb-3'>
                    <Users className='h-4 w-4 text-gray-600 dark:text-gray-400' />
                    <span className='text-sm font-medium text-gray-600 dark:text-gray-400'>
                      成员列表 (<AnimatedNumber value={members.length} />)
                    </span>
                  </div>
                  <div className='space-y-2 max-h-40 overflow-y-auto overscroll-contain'>
                    {members.map((member) => (
                      <div
                        key={member.id}
                        className='flex items-center justify-between gap-2 bg-white dark:bg-gray-700 rounded-lg p-2.5 border border-gray-200 dark:border-gray-600'
                      >
                        <div className='flex min-w-0 flex-1 items-center gap-3'>
                          <div className="w-8 h-8 shrink-0 rounded-full bg-apex-action flex items-center justify-center text-apex-action-ink font-bold text-sm">
                            {member.name.charAt(0).toUpperCase()}
                          </div>
                          <span className='truncate text-sm font-medium text-gray-900 dark:text-gray-100'>{member.name}</span>
                        </div>
                        {member.isOwner && (
                          <span className='shrink-0 text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 px-2 py-1 rounded-full font-bold'>
                            房主
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 固定底部操作按钮 */}
              <div className='shrink-0 pt-4'>
                <ApexButton
                  type='button'
                  tone={isOwner ? 'primary' : 'surface'}
                  size='lg'
                  pull={false}
                  onClick={handleLeaveRoom}
                  icon={
                    isOwner ? (
                      <XCircle className='h-5 w-5' aria-hidden='true' />
                    ) : (
                      <LogOut className='h-5 w-5' aria-hidden='true' />
                    )
                  }
                  iconPosition='start'
                  className={`min-h-[44px] w-full rounded-lg ${
                    isOwner ? '!bg-[var(--ptv-danger-fill)] !text-white' : ''
                  }`}
                >
                  {isOwner ? '解散房间' : '退出房间'}
                </ApexButton>
              </div>
            </div>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>

      {/* 统一右下角悬浮锚点栈：安全区边界钳制，避免在全屏/缩放/旋转后遮挡退出、静音与发送按钮 */}
      <div
        className='f1-room-fab-stack fixed z-[700] flex flex-col items-end gap-3 pointer-events-none'
        style={fabStackStyle}
      >
        {/* 聊天关闭或最小化时展示重连气泡与房间信息按钮；聊天展开时收纳进窗口头部以严格限高 */}
        {!chatOpen && watchRoom?.reconnectFailed && (
          <ApexButton
            type='button'
            tone='primary'
            size='lg'
            iconOnly
            pull={false}
            onClick={handleReconnect}
            disabled={isReconnecting}
            className='pointer-events-auto group relative !bg-[var(--ptv-danger-fill)] !text-white shadow-2xl motion-safe:animate-pulse'
            aria-label='连接失败，点击重连'
            title='连接失败，点击重连'
          >
            {isReconnecting ? (
              <Loader2 className='h-5 w-5 animate-spin' aria-hidden='true' />
            ) : (
              <AlertCircle className='h-5 w-5' aria-hidden='true' />
            )}
          </ApexButton>
        )}

        {!chatOpen && (
          <ApexButton
            type='button'
            tone='surface'
            size='lg'
            iconOnly
            pull={false}
            onClick={() => setShowRoomInfo(true)}
            className='pointer-events-auto shadow-lg'
            aria-label='房间信息'
            title='房间信息'
          >
            <Info className='h-5 w-5' />
          </ApexButton>
        )}

        {/* 完整聊天窗口（含退场动画与视口边界钳制） */}
        <AnimatePresence mode='wait' initial={false}>
          {chatOpen ? (
            <m.div
              key='chat-window-open'
              className='f1-room-chat pointer-events-auto origin-bottom-right flex flex-col rounded-2xl bg-[var(--ptv-elevated)] shadow-2xl'
              style={chatWindowStyle}
              data-compact-height={clampedChatHeight < 320 || undefined}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: F1_SPRING.snappy }}
              exit={{ opacity: 0, y: 10, transition: F1_TRANSITIONS.modalExit }}
            >
            {/* 头部 */}
            <div className="f1-room-chat-heading shrink-0 rounded-t-2xl">
              {/* 第一行: 标题和窗口控制 */}
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <MessageCircle className="h-4 w-4 shrink-0 text-[var(--ptv-text)]" />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[var(--ptv-text)]">聊天室</h3>
                    <p className="text-xs text-[var(--ptv-muted)]">
                      <AnimatedNumber value={members.length} /> 人在线
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {watchRoom?.reconnectFailed && (
                    <ApexButton
                      type="button"
                      tone="surface"
                      size="sm"
                      iconOnly
                      pull={false}
                      onClick={handleReconnect}
                      disabled={isReconnecting}
                      className="!h-9 !w-9 rounded-lg text-apex-error"
                      aria-label="连接失败，点击重连"
                      title="连接失败，点击重连"
                    >
                      {isReconnecting ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="h-4 w-4" aria-hidden="true" />
                      )}
                    </ApexButton>
                  )}
                  <ApexButton
                    type="button"
                    tone="surface"
                    size="sm"
                    iconOnly
                    pull={false}
                    onClick={() => setShowRoomInfo(true)}
                    className="!h-9 !w-9 rounded-lg"
                    aria-label="房间信息"
                    title="房间信息"
                  >
                    <Info className="h-4 w-4" />
                  </ApexButton>
                  <ApexButton
                    type="button"
                    tone="surface"
                    size="sm"
                    iconOnly
                    pull={false}
                    onClick={() => setIsMinimized(true)}
                    className="!h-9 !w-9 rounded-lg"
                    aria-label="最小化"
                  >
                    <Minimize2 className="h-4 w-4" />
                  </ApexButton>
                  <ApexButton
                    type="button"
                    tone="surface"
                    size="sm"
                    iconOnly
                    pull={false}
                    onClick={() => setIsOpen(false)}
                    className="!h-9 !w-9 rounded-lg"
                    aria-label="关闭"
                  >
                    <X className="h-4 w-4" />
                  </ApexButton>
                </div>
              </div>

              {/* 第二行: 语音控制按钮 */}
              <div className="f1-room-chat-toolbar border-t">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {/* 麦克风按钮 */}
                  <ApexButton
                    type='button'
                    tone={isMicEnabled ? 'primary' : 'surface'}
                    size='sm'
                    pull={false}
                    onClick={() => setIsMicEnabled(!isMicEnabled)}
                    disabled={voiceChat.isConnecting}
                    icon={<AnimatedMicIcon muted={!isMicEnabled} size={16} />}
                    iconPosition='start'
                    className="rounded-lg px-3 text-xs"
                    aria-label={isMicEnabled ? '关闭麦克风' : '开启麦克风'}
                    aria-pressed={isMicEnabled}
                  >
                    {isMicEnabled ? '麦克风开' : '麦克风关'}
                  </ApexButton>

                  {/* 喇叭按钮 */}
                  <ApexButton
                    type='button'
                    tone={isSpeakerEnabled ? 'primary' : 'surface'}
                    size='sm'
                    pull={false}
                    onClick={() => setIsSpeakerEnabled(!isSpeakerEnabled)}
                    icon={<AnimatedVolumeIcon muted={!isSpeakerEnabled} size={16} />}
                    iconPosition='start'
                    className="rounded-lg px-3 text-xs"
                    aria-label={isSpeakerEnabled ? '关闭喇叭' : '开启喇叭'}
                    aria-pressed={isSpeakerEnabled}
                  >
                    {isSpeakerEnabled ? '喇叭开' : '喇叭关'}
                  </ApexButton>
                </div>

                {/* 状态指示 */}
                {(voiceChat.isConnecting || voiceChat.error || isMicEnabled) && (
                  <div className="mt-1 text-center text-xs text-[var(--ptv-muted)]">
                    {voiceChat.isConnecting && '正在连接...'}
                    {voiceChat.error && (
                      <span className="text-apex-error">{voiceChat.error}</span>
                    )}
                    {!voiceChat.isConnecting && !voiceChat.error && isMicEnabled && (
                      <span>
                        {voiceChat.strategy === 'webrtc-fallback' ? 'WebRTC模式' : '服务器中转模式'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 消息列表：始终可平滑滚动，防止矮屏裁切发送栏 */}
            <div className="f1-room-messages min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5">
              {chatMessages.length === 0 ? (
                <div className="flex h-full min-h-[72px] items-center justify-center text-center">
                  <div>
                    <MessageCircle className="mx-auto mb-1.5 h-9 w-9 text-[var(--ptv-muted)]" />
                    <p className="text-sm text-[var(--ptv-muted)]">还没有消息</p>
                    <p className="text-xs text-[var(--ptv-muted)]">发送第一条消息吧</p>
                  </div>
                </div>
              ) : (
                <>
                  <AnimatePresence initial={false}>
                    {chatMessages.map((msg) => (
                      <m.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.fast }}
                        className='flex flex-col gap-1'
                      >
                        <div className='flex items-baseline gap-2'>
                          <span className='truncate text-xs font-semibold text-apex-accent'>{msg.userName}</span>
                          <span className='shrink-0 text-xs text-[var(--ptv-muted)]'>{formatTime(msg.timestamp)}</span>
                        </div>
                        <div
                          className={`max-w-[85%] break-words rounded-lg px-3 py-2 ${
                            msg.type === 'emoji'
                              ? 'text-3xl'
                              : 'bg-[var(--ptv-soft)] text-[var(--ptv-text)] text-sm'
                          }`}
                        >
                          {msg.content}
                        </div>
                      </m.div>
                    ))}
                  </AnimatePresence>
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* 输入区域（固定底部，不被消息区挤压） */}
            <div className="f1-room-chat-composer shrink-0 border-t border-[var(--ptv-line)] p-2.5 sm:p-3">
              {/* 表情选择器 */}
              <AnimatePresence>
                {showEmojiPicker && (
                  <m.div
                    key='emoji-picker'
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: F1_SPRING.snappy }}
                    exit={{ opacity: 0, y: 6, transition: F1_TRANSITIONS.modalExit }}
                    className='mb-2 grid max-h-28 grid-cols-6 gap-1.5 overflow-y-auto rounded-lg bg-[var(--ptv-soft)] p-2'
                  >
                    {EMOJI_LIST.map((emoji) => (
                      <button
                        type='button'
                        key={emoji}
                        onClick={() => handleSendEmoji(emoji)}
                        className='rounded p-1 text-xl transition-colors hover:bg-apex-panel'
                      >
                        {emoji}
                      </button>
                    ))}
                  </m.div>
                )}
              </AnimatePresence>

              <div className="flex items-center gap-2">
                <ApexButton
                  type="button"
                  tone="surface"
                  size="md"
                  iconOnly
                  pull={false}
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  className="shrink-0 rounded-lg"
                  aria-label="表情"
                  aria-expanded={showEmojiPicker}
                >
                  <Smile className="h-5 w-5" />
                </ApexButton>
                <input
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="输入消息..."
                  aria-label="悬浮聊天消息"
                  className="min-w-0 flex-1 min-h-[40px] rounded-lg bg-[var(--ptv-soft)] px-3 py-2 text-base sm:text-sm text-[var(--ptv-text)] placeholder:text-apex-muted focus:outline-none focus:ring-2 focus:ring-apex-accent"
                  maxLength={200}
                />
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  iconOnly
                  pull={false}
                  onClick={handleSendMessage}
                  disabled={!message.trim()}
                  className="shrink-0 rounded-lg"
                  aria-label="发送"
                >
                  <Send className="h-5 w-5" />
                </ApexButton>
              </div>
            </div>

            {/* 房间信息提示 */}
            <div className="shrink-0 rounded-b-2xl border-t border-apex-line bg-apex-soft/70 px-4 py-1.5 text-center text-xs text-[var(--ptv-muted)]">
              {isOwner ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-apex-warning">
                  <Crown className='h-3.5 w-3.5' aria-hidden='true' />
                  您是房主
                </span>
              ) : (
                <span className="block truncate">房间: {watchRoom.currentRoom.name}</span>
              )}
            </div>
            </m.div>
          ) : isOpen && isMinimized ? (
            /* 最小化的聊天窗口 */
            <m.div
              key='chat-window-minimized'
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: F1_SPRING.snappy }}
              exit={{ opacity: 0, y: 6, transition: F1_TRANSITIONS.modalExit }}
              className='pointer-events-auto flex items-center gap-2 rounded-xl border border-apex-line bg-apex-elevated px-3.5 py-2 text-apex-text shadow-2xl'
            >
              <MessageCircle className='h-5 w-5 text-apex-accent' />
              <span className='text-sm font-medium text-apex-text'>聊天室</span>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                onClick={() => setIsMinimized(false)}
                className='ml-1 rounded-lg'
                aria-label='展开'
              >
                <Maximize2 className='h-4 w-4' />
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                iconOnly
                pull={false}
                onClick={() => setIsOpen(false)}
                className='rounded-lg'
                aria-label='关闭'
              >
                <X className='h-4 w-4' />
              </ApexButton>
            </m.div>
          ) : (
            /* 聊天按钮（未读角标置于外层，避免 GlassSwap 动画瞬时跳位） */
            <m.div
              key='chat-window-trigger'
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: F1_SPRING.snappy }}
              exit={{ opacity: 0, y: 6, transition: F1_TRANSITIONS.modalExit }}
              className='pointer-events-auto relative inline-flex'
            >
              <ApexButton
                type='button'
                tone='primary'
                size='lg'
                iconOnly
                pull={false}
                onClick={() => setIsOpen(true)}
                className='shadow-lg'
                aria-label='打开聊天'
              >
                <MessageCircle className='h-5 w-5' />
              </ApexButton>
              {unreadCount > 0 && (
                <span className='pointer-events-none absolute -right-0.5 -top-0.5 z-10 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-apex-danger-fill px-1 text-[11px] font-bold text-white shadow'>
                  {unreadCount > 99 ? (
                    '99+'
                  ) : (
                    <AnimatedNumber value={Number.isFinite(unreadCount) ? unreadCount : 0} />
                  )}
                </span>
              )}
            </m.div>
          )}
        </AnimatePresence>
      </div>
      <ConfirmDialog
        isOpen={showLeaveConfirm}
        title={isOwner ? '解散房间？' : '退出房间？'}
        message={
          isOwner
            ? '确定要解散房间吗？所有成员将被踢出房间。'
            : '确定要退出房间吗？'
        }
        confirmText={isOwner ? '解散房间' : '退出房间'}
        cancelText='取消'
        variant='danger'
        onConfirm={handleConfirmLeaveRoom}
        onCancel={() => setShowLeaveConfirm(false)}
      />
    </>
  );
}
