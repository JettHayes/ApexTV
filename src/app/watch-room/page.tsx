'use client';

// 观影室首页 - 选项卡式界面

import {
  AlertCircle,
  ArrowRight,
  Lock,
  Monitor,
  Music2,
  RefreshCw,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { getStoredRoomInfo } from '@/hooks/useWatchRoom';
import { formatAppError, reportAppError } from '@/lib/app-error';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import { AnimatedNumber } from '@/components/motion';
import PageLayout from '@/components/PageLayout';
import Toast, { ToastProps } from '@/components/Toast';
import { ApexButton } from '@/components/ui/ApexButton';
import { useWatchRoomContext } from '@/components/WatchRoomProvider';

import type { Room, RoomType } from '@/types/watch-room';

type TabType = 'create' | 'join' | 'list';

function getScreenShareHostSupportError() {
  if (typeof window === 'undefined') return null;

  if (!window.isSecureContext) {
    return '当前环境不是安全上下文（HTTPS/localhost），不支持屏幕共享';
  }

  if (!navigator.mediaDevices?.getDisplayMedia) {
    return '当前浏览器不支持屏幕共享';
  }

  if (typeof window.RTCPeerConnection === 'undefined') {
    return '当前浏览器不支持实时屏幕传输';
  }

  return null;
}

function getScreenShareViewerSupportError() {
  if (typeof window === 'undefined') return null;

  if (typeof window.RTCPeerConnection === 'undefined') {
    return '当前浏览器不支持实时屏幕传输';
  }

  return null;
}

export default function WatchRoomPage() {
  return (
    <Suspense fallback={null}>
      <WatchRoomPageContent />
    </Suspense>
  );
}

function WatchRoomPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkRoomId = searchParams.get('room');
  const watchRoom = useWatchRoomContext();
  const { getRoomList, isConnected, createRoom, joinRoom, currentRoom, isOwner, members, socket } = watchRoom;
  const [activeTab, setActiveTab] = useState<TabType>('list');
  const [musicEnabled, setMusicEnabled] = useState(false);

  // 获取当前登录用户（在客户端挂载后读取，避免 hydration 错误）
  const [currentUsername, setCurrentUsername] = useState<string>('游客');

  useEffect(() => {
    const authInfo = getAuthInfoFromBrowserCookie();
    setCurrentUsername(authInfo?.username || '游客');
  }, []);

  useEffect(() => {
    setMusicEnabled(Boolean((window as any).RUNTIME_CONFIG?.MUSIC_ENABLED));
  }, []);

  // 创建房间表单
  const [createForm, setCreateForm] = useState({
    roomName: '',
    description: '',
    password: '',
    isPublic: true,
    roomType: 'sync' as RoomType,
  });

  // 加入房间表单
  const [joinForm, setJoinForm] = useState({
    roomId: '',
    password: '',
  });

  // 房间列表
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [joinLoading, setJoinLoading] = useState(false);
  const [toast, setToast] = useState<ToastProps | null>(null);

  const handleReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      await watchRoom.manualReconnect();
      setListError(null);
      showToast('已重新连接观影室服务', 'success');
    } catch (error: any) {
      showToast(formatAppError(reportAppError(error?.message || '重新连接失败，请稍后重试', '观影室'), '观影室'), 'error');
    } finally {
      setReconnecting(false);
    }
  };

  const showToast = (message: string, type: ToastProps['type'] = 'info') => {
    setToast({
      message,
      type,
      duration: 3000,
      onClose: () => setToast(null),
    });
  };

  const getAvatarText = (name?: string) => (name?.trim().charAt(0).toUpperCase() || '用');

  // 加载房间列表
  const loadRooms = async (showLoading = false) => {
    if (!isConnected) return;

    if (showLoading) {
      setLoading(true);
    }
    try {
      const roomList = await getRoomList();
      setRooms(roomList);
      setListError(null);
    } catch (error: any) {
      const message = formatAppError(reportAppError(error, '观影室'), '观影室');
      setListError(message || '获取公开房间列表失败，请稍后重试');
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  };

  // 切换到房间列表 tab 时加载房间
  useEffect(() => {
    if (activeTab === 'list') {
      loadRooms(true);
      // 每5秒刷新一次
      const interval = setInterval(() => loadRooms(false), 5000);
      return () => clearInterval(interval);
    }
  }, [activeTab, isConnected]);

  // 处理创建房间
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createLoading) return;
    if (!isConnected) {
      showToast('观影室服务暂未连接，请先重连后再试', 'error');
      return;
    }
    if (!createForm.roomName.trim()) {
      showToast('请输入房间名称', 'error');
      return;
    }

    if (createForm.roomType === 'screen') {
      const supportError = getScreenShareHostSupportError();
      if (supportError) {
        showToast(`当前设备无法创建屏幕共享房间：${supportError}`, 'error');
        return;
      }
    }

    setCreateLoading(true);
    try {
      await createRoom({
        name: createForm.roomName.trim(),
        description: createForm.description.trim(),
        password: createForm.password.trim() || undefined,
        isPublic: createForm.isPublic,
        roomType: createForm.roomType,
        userName: currentUsername,
      });

      // 清空表单
      setCreateForm({
        roomName: '',
        description: '',
        password: '',
        isPublic: true,
        roomType: 'sync',
      });
    } catch (error: any) {
      showToast(formatAppError(reportAppError(error.message || '创建房间失败', "观影室"), "观影室"), 'error');
    } finally {
      setCreateLoading(false);
    }
  };

  // 处理加入房间
  const handleJoinRoom = async (e: React.FormEvent, roomId?: string) => {
    e.preventDefault();
    if (joinLoading) return;
    if (!isConnected) {
      showToast('观影室服务暂未连接，请先重连后再试', 'error');
      return;
    }
    const targetRoomId = roomId || joinForm.roomId.trim().toUpperCase();
    if (!targetRoomId) {
      showToast('请输入房间ID', 'error');
      return;
    }

    const targetRoom = rooms.find((room) => room.id === targetRoomId);
    if (targetRoom?.roomType === 'screen') {
      const supportError = getScreenShareViewerSupportError();
      if (supportError) {
        showToast(`当前设备无法加入屏幕共享房间：${supportError}`, 'error');
        return;
      }
    }

    setJoinLoading(true);
    try {
      const result = await joinRoom({
        roomId: targetRoomId,
        password: joinForm.password.trim() || undefined,
        userName: currentUsername,
      });

      // 清空表单
      setJoinForm({
        roomId: '',
        password: '',
      });

      // 注意：加入房间后，isOwner 状态会在 useWatchRoom 中更新
      // 跳转逻辑会在 useEffect 中处理
    } catch (error: any) {
      showToast(formatAppError(reportAppError(error.message || '加入房间失败', "观影室"), "观影室"), 'error');
    } finally {
      setJoinLoading(false);
    }
  };

  // 通过邀请链接进入时自动加入房间（已加入则跳过）
  const autoJoinAttemptedRef = useRef(false);
  useEffect(() => {
    if (!linkRoomId || autoJoinAttemptedRef.current) return;
    if (!watchRoom.isConnected || currentRoom) return;

    // 房主不接受邀请链接：直接拒绝加入
    if (getStoredRoomInfo()?.isOwner) {
      autoJoinAttemptedRef.current = true;
      showToast('你是房间房主，无法通过邀请链接加入', 'error');
      return;
    }

    autoJoinAttemptedRef.current = true;
    joinRoom({
      roomId: linkRoomId.trim().toUpperCase(),
      userName: currentUsername,
    }).catch((error: any) => {
      showToast(formatAppError(reportAppError(error.message || '加入房间失败', "观影室"), "观影室"), 'error');
    });
  }, [linkRoomId, watchRoom.isConnected, currentRoom, currentUsername, joinRoom]);

  // 监听房间状态，房员加入后自动跟随房主播放
  useEffect(() => {
    if (!currentRoom || isOwner) return;

    if (currentRoom.roomType === 'screen') {
      router.push('/watch-room/screen');
      return;
    }

    if (currentRoom.roomType === 'music') {
      router.push('/watch-room/music');
      return;
    }

    // 进度同步房：房主正在播放时自动跟随
    const state = currentRoom.currentState;
    if (state?.type === 'play') {
      const params = new URLSearchParams({
        id: state.videoId,
        source: state.source,
        episode: String(state.episode || 1),
      });
      if (state.videoName) params.set('title', state.videoName);
      if (state.videoYear) params.set('year', state.videoYear);
      if (state.searchTitle) params.set('stitle', state.searchTitle);
      router.push(`/play?${params.toString()}`);
    }
    // 房主暂无播放状态时停留在本页等待，房主开始播放后会收到 play:change 自动跟随
  }, [currentRoom, isOwner]);

  // 监听房主的主动操作（切换视频/频道）
  useEffect(() => {
    if (!currentRoom || isOwner) return;

    if (currentRoom.roomType === 'screen' || currentRoom.roomType === 'music') return;

    const handlePlayChange = (state: any) => {
      if (state.type === 'play') {
        const params = new URLSearchParams({
          id: state.videoId,
          source: state.source,
          episode: String(state.episode || 1),
        });

        if (state.videoName) params.set('title', state.videoName);
        if (state.videoYear) params.set('year', state.videoYear);
        if (state.searchTitle) params.set('stitle', state.searchTitle);

        router.push(`/play?${params.toString()}`);
      }
    };

    const handleLiveChange = (state: any) => {
      if (state.type === 'live') {
        // 判断是否为 weblive 格式（channelUrl 包含 platform:roomId）
        if (state.channelUrl && state.channelUrl.includes(':')) {
          // weblive 格式，导航到 web-live 页面
          // channelId 是 sourceKey，channelUrl 是 platform:roomId
          const [platform, roomId] = state.channelUrl.split(':');
          router.push(`/web-live?platform=${platform}&roomId=${roomId}`);
        } else {
          // 普通 live 格式，导航到 live 页面
          router.push(`/live?id=${state.channelId}`);
        }
      }
    };

    // 监听房主切换视频/频道的事件
    if (socket) {
      socket.on('play:change', handlePlayChange);
      socket.on('live:change', handleLiveChange);

      return () => {
        socket.off('play:change', handlePlayChange);
        socket.off('live:change', handleLiveChange);
      };
    }
  }, [currentRoom, isOwner, router, socket]);

  // 屏幕共享房间创建/加入后直接进入共享页
  useEffect(() => {
    if (currentRoom?.roomType === 'screen') {
      router.push('/watch-room/screen');
    } else if (currentRoom?.roomType === 'music' && !isOwner) {
      router.push('/watch-room/music');
    }
  }, [currentRoom?.id, currentRoom?.roomType, isOwner, router]);

  // 从房间列表加入房间
  const handleJoinFromList = (room: Room) => {
    if (room.roomType === 'screen') {
      const supportError = getScreenShareViewerSupportError();
      if (supportError) {
        showToast(`当前设备无法加入屏幕共享房间：${supportError}`, 'error');
        return;
      }
    }

    setJoinForm({
      roomId: room.id,
      password: '',
    });
    setActiveTab('join');
  };

  const formatTime = (timestamp: number) => {
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}天前`;
    if (hours > 0) return `${hours}小时前`;
    if (minutes > 0) return `${minutes}分钟前`;
    return '刚刚';
  };


  const currentRoomTypeLabel = (roomType: RoomType) =>
    roomType === 'screen' ? '屏幕共享' : roomType === 'music' ? '一起听' : '进度同步';

  const sectionHeading =
    activeTab === 'create' ? '创建观影室' : activeTab === 'join' ? '加入观影室' : '公开房间列表';

  return (
    <PageLayout activePath="/watch-room">
      <div className="apex-page apex-room-page flex flex-col gap-6">
        {/* 断线与重连提示 */}
        {!isConnected && (
          <div
            role="status"
            className="f1-room-connection-banner flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {watchRoom.reconnectFailed
                  ? '观影室连接已断开，请点击重新连接后继续操作'
                  : '正在连接观影室服务…'}
              </span>
            </div>
            {watchRoom.reconnectFailed && (
              <ApexButton
                type="button"
                tone="surface"
                size="sm"
                pull={false}
                onClick={handleReconnect}
                disabled={reconnecting}
                className="shrink-0 rounded-lg"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
                {reconnecting ? '重连中…' : '重新连接'}
              </ApexButton>
            )}
          </div>
        )}

        {/* 房员等待提示 */}
        {currentRoom && !isOwner && (
          <div className="mb-2 f1-room-feature rounded-xl p-5 sm:p-6 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4 text-white">
              <div className="flex min-w-0 items-center gap-4 flex-1">
                <div className="relative shrink-0">
                  <div className="w-12 h-12 border-4 border-white/30 border-t-white rounded-full motion-safe:animate-spin" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold mb-1">
                    {currentRoom.roomType === 'screen'
                      ? currentRoom.currentState?.type === 'screen' ? '房主正在共享屏幕' : '等待房主开始共享'
                      : currentRoom.currentState ? '房主正在播放' : '等待房主开始播放'}
                  </h3>
                  <p className="text-sm text-white/80 break-words">
                    房间: {currentRoom.name} | 房主: {currentRoom.ownerName}
                  </p>
                  {currentRoom.currentState && (
                    <p className="text-xs text-white/90 mt-1 truncate">
                      {currentRoom.currentState.type === 'play'
                        ? `${currentRoom.currentState.videoName || '未知视频'}`
                        : currentRoom.currentState.type === 'live'
                          ? `${currentRoom.currentState.channelName || '未知频道'}`
                          : '屏幕共享进行中'}
                    </p>
                  )}
                  {!currentRoom.currentState && (
                    <p className="text-xs text-white/70 mt-1">
                      {currentRoom.roomType === 'screen' ? '当房主开始共享时，您将自动进入共享页' : '当房主开始播放时，您将自动跟随'}
                    </p>
                  )}
                </div>
              </div>
              {currentRoom.currentState && (
                <ApexButton
                  type="button"
                  tone="media"
                  size="md"
                  pull={false}
                  onClick={() => {
                    const state = currentRoom.currentState!;
                    if (state.type === 'play') {
                      const params = new URLSearchParams({
                        id: state.videoId,
                        source: state.source,
                        episode: String(state.episode || 1),
                      });
                      if (state.videoName) params.set('title', state.videoName);
                      if (state.videoYear) params.set('year', state.videoYear);
                      if (state.searchTitle) params.set('stitle', state.searchTitle);
                      router.push(`/play?${params.toString()}`);
                    } else if (state.type === 'live') {
                      // 判断是否为 weblive 格式（channelUrl 包含 platform:roomId）
                      if (state.channelUrl && state.channelUrl.includes(':')) {
                        // weblive 格式，导航到 web-live 页面
                        const [platform, roomId] = state.channelUrl.split(':');
                        router.push(`/web-live?platform=${platform}&roomId=${roomId}`);
                      } else {
                        // 普通 live 格式，导航到 live 页面
                        router.push(`/live?id=${state.channelId}`);
                      }
                    } else if (state.type === 'screen') {
                      router.push('/watch-room/screen');
                    }
                  }}
                  className="shrink-0 rounded-xl whitespace-nowrap"
                >
                  立即加入
                </ApexButton>
              )}
            </div>
          </div>
        )}

        {/* 页面标题 */}
        <div className="py-1">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100 flex flex-wrap items-center gap-2">
            <Users className="w-6 h-6 shrink-0 text-blue-500" aria-hidden="true" />
            <span>观影室</span>
            {currentRoom && (
              <span className="text-sm font-normal text-gray-500 dark:text-gray-400">
                ({isOwner ? '房主' : '房员'})
              </span>
            )}
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            与好友一起看视频，支持进度同步、屏幕共享与一起听
          </p>
        </div>

        {/* 任务入口分层：创建 / 加入 */}
        <div className="f1-room-entry-grid" role="group" aria-label="观影室任务入口">
          <button
            type="button"
            className="f1-room-entry f1-room-entry-create"
            onClick={() => setActiveTab('create')}
            aria-pressed={activeTab === 'create'}
          >
            <span className="f1-room-entry-icon"><Video aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <strong className="truncate">创建观影室</strong>
              <small>创建房间，邀请好友一起观看</small>
            </span>
            <ArrowRight className="f1-room-entry-arrow" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="f1-room-entry f1-room-entry-join"
            onClick={() => setActiveTab('join')}
            aria-pressed={activeTab === 'join'}
          >
            <span className="f1-room-entry-icon"><UserPlus aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <strong className="truncate">加入观影室</strong>
              <small>输入房间号，加入已有房间</small>
            </span>
            <ArrowRight className="f1-room-entry-arrow" aria-hidden="true" />
          </button>
        </div>

        {/* 当前分层标题与切换/刷新控制 */}
        <div className="f1-room-list-heading">
          <h2>{sectionHeading}</h2>
          <div className="flex items-center gap-2 shrink-0">
            {activeTab !== 'list' ? (
              <ApexButton
                type="button"
                tone="surface"
                size="sm"
                pull={false}
                onClick={() => setActiveTab('list')}
                className="rounded-lg"
              >
                公开房间列表
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </ApexButton>
            ) : (
              <ApexButton
                type="button"
                tone="surface"
                size="sm"
                pull={false}
                onClick={() => loadRooms(true)}
                disabled={loading || !isConnected}
                className="rounded-lg"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                刷新
              </ApexButton>
            )}
          </div>
        </div>

        {/* 选项卡内容 */}
        <div className="flex-1">
          {/* 创建房间 */}
          {activeTab === 'create' && (
            <div className="ptv-content-in f1-room-form mx-auto py-4 sm:py-6">
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5 sm:p-6 shadow-lg border border-gray-200 dark:border-gray-700">
                <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-5">
                  创建新房间
                </h3>

                {/* 如果已在房间内，显示当前房间信息 */}
                {currentRoom ? (
                  <div className="space-y-4">
                    {/* 房间信息卡片 */}
                    <div className="f1-room-feature rounded-xl p-5 sm:p-6 text-white">
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xl sm:text-2xl font-bold mb-1 break-words">{currentRoom.name}</h4>
                          <p className="text-apex-media-accent text-sm break-words">{currentRoom.description || '暂无描述'}</p>
                        </div>
                        {isOwner && (
                          <span className="shrink-0 bg-yellow-400 text-yellow-900 px-3 py-1 rounded-full text-xs font-bold">
                            房主
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mt-4">
                        <div className="bg-white/10 backdrop-blur rounded-lg p-3">
                          <p className="text-apex-media-accent text-xs mb-1">房间号</p>
                          <p className="text-xl font-mono font-bold">{currentRoom.id}</p>
                        </div>
                        <div className="bg-white/10 backdrop-blur rounded-lg p-3">
                          <p className="text-apex-media-accent text-xs mb-1">成员数</p>
                          <p className="text-xl font-bold">
                            <AnimatedNumber value={members.length} /> 人
                          </p>
                        </div>
                        <div className="bg-white/10 backdrop-blur rounded-lg p-3">
                          <p className="text-apex-media-accent text-xs mb-1">房间类型</p>
                          <p className="text-base font-bold">{currentRoomTypeLabel(currentRoom.roomType)}</p>
                        </div>
                      </div>
                    </div>

                    {/* 成员列表 */}
                    <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4">
                      <h4 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">房间成员</h4>
                      <div className="space-y-2">
                        {members.map((member) => (
                          <div
                            key={member.id}
                            className="flex items-center justify-between gap-3 bg-white dark:bg-gray-800 rounded-lg p-3"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <div className="w-10 h-10 shrink-0 rounded-full bg-blue-500 flex items-center justify-center text-white font-bold">
                                {getAvatarText(member.name)}
                              </div>
                              <span className="truncate font-medium text-gray-900 dark:text-gray-100">
                                {member.name}
                              </span>
                            </div>
                            {member.isOwner && (
                              <span className="shrink-0 text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 px-2 py-1 rounded">
                                房主
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 提示信息 */}
                    <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-800">
                      <p className="text-sm text-blue-800 dark:text-blue-200">
                        💡 {currentRoom.roomType === 'screen'
                          ? '这是屏幕共享房间，创建后将进入共享页，由房主发起屏幕共享'
                          : currentRoom.roomType === 'music'
                            ? '进入音乐页面后，房间成员将同步收听您的播放列表'
                            : '前往播放页面或直播页面开始观影，房间成员将自动同步您的操作'}
                      </p>
                    </div>
                    {currentRoom.roomType === 'music' && isOwner && (
                      <ApexButton
                        type="button"
                        tone="primary"
                        size="lg"
                        pull={false}
                        onClick={() => router.push('/music?watchRoom=music')}
                        className="w-full rounded-xl"
                      >
                        进入音乐页面
                      </ApexButton>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleCreateRoom} className="space-y-4">
                    {/* 显示当前用户 */}
                    <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 border border-blue-200 dark:border-blue-800">
                      <p className="text-sm text-blue-800 dark:text-blue-200 break-words">
                        <strong>当前用户：</strong>{currentUsername}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div>
                        <label htmlFor="create-room-name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          房间名称 <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="create-room-name"
                          type="text"
                          value={createForm.roomName}
                          onChange={(e) => setCreateForm({ ...createForm, roomName: e.target.value })}
                          placeholder="请输入房间名称"
                          className="w-full min-h-[44px] px-4 py-2.5 text-base sm:text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
                          maxLength={50}
                          required
                        />
                      </div>

                      <div>
                        <label htmlFor="create-room-desc" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          房间描述
                        </label>
                        <textarea
                          id="create-room-desc"
                          value={createForm.description}
                          onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                          placeholder="请输入房间描述（可选）"
                          className="w-full min-h-[88px] px-4 py-2.5 text-base sm:text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent resize-none"
                          rows={3}
                          maxLength={200}
                        />
                      </div>

                      <div>
                        <label htmlFor="create-room-password" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          房间密码
                        </label>
                        <input
                          id="create-room-password"
                          type="password"
                          autoComplete="new-password"
                          value={createForm.password}
                          onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                          placeholder="留空表示无需密码"
                          className="w-full min-h-[44px] px-4 py-2.5 text-base sm:text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
                          maxLength={20}
                        />
                      </div>
                    </div>

                    <div className="flex min-h-[44px] items-center gap-3">
                      <input
                        type="checkbox"
                        id="isPublic"
                        checked={createForm.isPublic}
                        onChange={(e) => setCreateForm({ ...createForm, isPublic: e.target.checked })}
                        className="h-5 w-5 text-blue-600 border-gray-300 rounded focus:ring-apex-accent"
                      />
                      <label htmlFor="isPublic" className="text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
                        在房间列表中公开显示
                      </label>
                    </div>

                    <div>
                      <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        房间类型
                      </span>
                      <div className={`grid grid-cols-1 ${musicEnabled ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
                        <button
                          type="button"
                          aria-pressed={createForm.roomType === 'sync'}
                          onClick={() => setCreateForm({ ...createForm, roomType: 'sync' })}
                          className={`min-h-[44px] rounded-lg border p-4 text-left transition-colors ${
                            createForm.roomType === 'sync'
                              ? 'border-apex-accent bg-apex-selected'
                              : 'border-gray-300 dark:border-gray-600'
                          }`}
                        >
                          <div className="font-medium text-gray-900 dark:text-gray-100">进度同步</div>
                          <div className="mt-1 text-sm text-gray-600 dark:text-gray-400">统一播放进度（适合双方网络稳定的情况）</div>
                        </button>
                        <button
                          type="button"
                          aria-pressed={createForm.roomType === 'screen'}
                          onClick={() => setCreateForm({ ...createForm, roomType: 'screen' })}
                          className={`min-h-[44px] rounded-lg border p-4 text-left transition-colors ${
                            createForm.roomType === 'screen'
                              ? 'border-apex-accent bg-apex-selected'
                              : 'border-gray-300 dark:border-gray-600'
                          }`}
                        >
                          <div className="font-medium text-gray-900 dark:text-gray-100">屏幕共享</div>
                          <div className="mt-1 text-sm text-gray-600 dark:text-gray-400">房员直接观看房主共享的浏览器画面（适合完全实时同步的情况）</div>
                        </button>
                        {musicEnabled && (
                          <button
                            type="button"
                            aria-pressed={createForm.roomType === 'music'}
                            onClick={() => setCreateForm({ ...createForm, roomType: 'music' })}
                            className={`min-h-[44px] rounded-lg border p-4 text-left transition-colors ${
                              createForm.roomType === 'music'
                                ? 'border-apex-accent bg-apex-selected'
                                : 'border-gray-300 dark:border-gray-600'
                            }`}
                          >
                            <div className="font-medium text-gray-900 dark:text-gray-100">一起听</div>
                            <div className="mt-1 text-sm text-gray-600 dark:text-gray-400">房主控制音乐播放，房员同步收听播放列表</div>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="f1-room-form-actions flex flex-col-reverse gap-3 pt-2 sm:flex-row">
                      <ApexButton
                        type="button"
                        tone="surface"
                        size="lg"
                        pull={false}
                        onClick={() => setActiveTab('list')}
                        className="w-full sm:w-auto rounded-xl"
                      >
                        取消
                      </ApexButton>
                      <ApexButton
                        type="submit"
                        tone="primary"
                        size="lg"
                        pull={false}
                        disabled={createLoading || !createForm.roomName.trim() || !isConnected}
                        className="w-full sm:flex-1 rounded-xl"
                      >
                        {createLoading ? '创建中...' : '创建房间'}
                      </ApexButton>
                    </div>
                  </form>
                )}
              </div>

              {/* 使用说明 - 仅在未在房间内时显示 */}
              {!currentRoom && (
                <div className="mt-5 bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-800">
                  <p className="text-sm text-blue-800 dark:text-blue-200">
                    <strong>提示：</strong>创建房间后，您将成为房主。进度同步房会跟随播放状态，屏幕共享房会进入独立共享页。
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 加入房间 */}
          {activeTab === 'join' && (
            <div className="ptv-content-in f1-room-form mx-auto py-4 sm:py-6">
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5 sm:p-6 shadow-lg border border-gray-200 dark:border-gray-700">
                <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-5">
                  加入房间
                </h3>

                {/* 如果已在房间内，显示当前房间信息 */}
                {currentRoom ? (
                  <div className="space-y-4">
                    {/* 房间信息卡片 */}
                    <div className="f1-room-feature rounded-xl p-5 sm:p-6 text-white">
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xl sm:text-2xl font-bold mb-1 break-words">{currentRoom.name}</h4>
                          <p className="text-apex-media-accent text-sm break-words">{currentRoom.description || '暂无描述'}</p>
                        </div>
                        {isOwner && (
                          <span className="shrink-0 bg-yellow-400 text-yellow-900 px-3 py-1 rounded-full text-xs font-bold">
                            房主
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mt-4">
                        <div className="bg-white/10 backdrop-blur rounded-lg p-3">
                          <p className="text-apex-media-accent text-xs mb-1">房间号</p>
                          <p className="text-xl font-mono font-bold">{currentRoom.id}</p>
                        </div>
                        <div className="bg-white/10 backdrop-blur rounded-lg p-3">
                          <p className="text-apex-media-accent text-xs mb-1">成员数</p>
                          <p className="text-xl font-bold">
                            <AnimatedNumber value={members.length} /> 人
                          </p>
                        </div>
                        <div className="bg-white/10 backdrop-blur rounded-lg p-3">
                          <p className="text-apex-media-accent text-xs mb-1">房间类型</p>
                          <p className="text-base font-bold">{currentRoomTypeLabel(currentRoom.roomType)}</p>
                        </div>
                      </div>
                    </div>

                    {/* 成员列表 */}
                    <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4">
                      <h4 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">房间成员</h4>
                      <div className="space-y-2">
                        {members.map((member) => (
                          <div
                            key={member.id}
                            className="flex items-center justify-between gap-3 bg-white dark:bg-gray-800 rounded-lg p-3"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <div className="w-10 h-10 shrink-0 rounded-full bg-blue-500 flex items-center justify-center text-white font-bold">
                                {getAvatarText(member.name)}
                              </div>
                              <span className="truncate font-medium text-gray-900 dark:text-gray-100">
                                {member.name}
                              </span>
                            </div>
                            {member.isOwner && (
                              <span className="shrink-0 text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 px-2 py-1 rounded">
                                房主
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 提示信息 */}
                    <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-4 border border-green-200 dark:border-green-800">
                      <p className="text-sm text-green-800 dark:text-green-200">
                        💡 {currentRoom.roomType === 'screen'
                          ? '这是屏幕共享房间，进入后即可观看房主共享画面'
                          : isOwner ? '前往播放页面或直播页面开始观影，房间成员将自动同步您的操作' : '等待房主开始播放，您的播放进度将自动跟随房主'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleJoinRoom} className="space-y-4">
                    {/* 显示当前用户 */}
                    <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-3 border border-green-200 dark:border-green-800">
                      <p className="text-sm text-green-800 dark:text-green-200 break-words">
                        <strong>当前用户：</strong>{currentUsername}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div>
                        <label htmlFor="join-room-id" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          房间号 <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="join-room-id"
                          type="text"
                          value={joinForm.roomId}
                          onChange={(e) => setJoinForm({ ...joinForm, roomId: e.target.value.toUpperCase() })}
                          placeholder="请输入6位房间号"
                          className="w-full min-h-[44px] px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-base sm:text-lg tracking-wider focus:outline-none focus:ring-2 focus:ring-apex-accent"
                          maxLength={6}
                          required
                        />
                      </div>

                      <div>
                        <label htmlFor="join-room-password" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          房间密码
                        </label>
                        <input
                          id="join-room-password"
                          type="password"
                          autoComplete="off"
                          value={joinForm.password}
                          onChange={(e) => setJoinForm({ ...joinForm, password: e.target.value })}
                          placeholder="如果房间有密码，请输入"
                          className="w-full min-h-[44px] px-4 py-2.5 text-base sm:text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
                          maxLength={20}
                        />
                      </div>
                    </div>

                    <div className="f1-room-form-actions flex flex-col-reverse gap-3 pt-2 sm:flex-row">
                      <ApexButton
                        type="button"
                        tone="surface"
                        size="lg"
                        pull={false}
                        onClick={() => setActiveTab('list')}
                        className="w-full sm:w-auto rounded-xl"
                      >
                        取消
                      </ApexButton>
                      <ApexButton
                        type="submit"
                        tone="primary"
                        size="lg"
                        pull={false}
                        disabled={joinLoading || !joinForm.roomId.trim() || !isConnected}
                        className="w-full sm:flex-1 rounded-xl"
                      >
                        {joinLoading ? '加入中...' : '加入房间'}
                      </ApexButton>
                    </div>
                  </form>
                )}
              </div>

              {/* 使用说明 - 仅在未在房间内时显示 */}
              {!currentRoom && (
                <div className="mt-5 bg-green-50 dark:bg-green-900/20 rounded-lg p-4 border border-green-200 dark:border-green-800">
                  <p className="text-sm text-green-800 dark:text-green-200">
                    <strong>提示：</strong>加入进度同步房后将跟随播放，加入屏幕共享房后会进入共享页面。
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 房间列表 */}
          {activeTab === 'list' && (
            <div className="ptv-content-in py-2">
              {/* 顶部摘要栏 */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  找到{' '}
                  <span className="font-medium text-gray-900 dark:text-gray-100">
                    <AnimatedNumber value={rooms.length} />
                  </span>{' '}
                  个公开房间
                </p>
              </div>

              {/* 列表加载失败 */}
              {listError && rooms.length === 0 && (
                <div className="f1-room-state-card flex flex-col items-center justify-center rounded-xl border border-gray-200 dark:border-gray-700 px-6 py-14 text-center">
                  <AlertCircle className="mb-3 h-10 w-10 text-amber-500" aria-hidden="true" />
                  <p className="mb-1 text-base font-semibold text-gray-900 dark:text-gray-100">房间列表加载失败</p>
                  <p className="mb-5 max-w-md text-sm text-gray-500 dark:text-gray-400 break-words">{listError}</p>
                  <ApexButton
                    type="button"
                    tone="surface"
                    size="md"
                    pull={false}
                    onClick={() => (isConnected ? loadRooms(true) : handleReconnect())}
                    disabled={loading || reconnecting}
                    className="rounded-xl"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading || reconnecting ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {isConnected ? '重试加载' : '重新连接'}
                  </ApexButton>
                </div>
              )}

              {/* 加载中 */}
              {loading && rooms.length === 0 && !listError && (
                <div className="f1-room-state-card flex items-center justify-center py-16">
                  <div className="text-center">
                    <RefreshCw className="mx-auto mb-3 h-10 w-10 animate-spin text-gray-400" aria-hidden="true" />
                    <p className="text-sm text-gray-500 dark:text-gray-400">加载公开房间中...</p>
                  </div>
                </div>
              )}

              {/* 空状态 */}
              {!loading && !listError && rooms.length === 0 && (
                <div className="f1-room-state-card flex flex-col items-center justify-center rounded-xl border border-gray-200 dark:border-gray-700 px-6 py-14 text-center">
                  <Users className="mb-3 h-12 w-12 text-gray-400" aria-hidden="true" />
                  <p className="mb-1.5 text-lg font-semibold text-gray-700 dark:text-gray-200">暂无公开房间</p>
                  <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
                    创建一个新房间，或通过房间号加入好友的私密房间
                  </p>
                  <div className="flex w-full max-w-xs flex-col gap-2.5 sm:w-auto sm:max-w-none sm:flex-row">
                    <ApexButton
                      type="button"
                      tone="surface"
                      size="md"
                      pull={false}
                      onClick={() => setActiveTab('create')}
                      className="w-full sm:w-auto rounded-xl"
                    >
                      <Video className="h-4 w-4" aria-hidden="true" />
                      创建房间
                    </ApexButton>
                    <ApexButton
                      type="button"
                      tone="surface"
                      size="md"
                      pull={false}
                      onClick={() => setActiveTab('join')}
                      className="w-full sm:w-auto rounded-xl"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      输入房间号加入
                    </ApexButton>
                  </div>
                </div>
              )}

              {/* 房间卡片列表 */}
              {rooms.length > 0 && (
                <div className="f1-room-directory">
                  {rooms.map((room) => (
                    <article key={room.id} className="f1-room-card">
                      <div className="f1-room-card-heading">
                        <div className="f1-room-type-art" aria-hidden="true">
                          {room.currentState?.type === 'music' && room.currentState.song.pic
                            ? <img src={room.currentState.song.pic} alt="" />
                            : room.roomType === 'music' ? <Music2 /> : room.roomType === 'screen' ? <Monitor /> : <Video />}
                        </div>
                        <div className="f1-room-card-identity">
                          <span className="f1-room-type-label">{currentRoomTypeLabel(room.roomType)}</span>
                          <h3 title={room.name}>{room.name}</h3>
                          {room.description && <p>{room.description}</p>}
                        </div>
                        {room.password && <Lock className="f1-room-lock" aria-label="需要房间密码" />}
                      </div>
                      <dl className="f1-room-card-facts">
                        <div><dt>房主</dt><dd title={room.ownerName}>{room.ownerName}</dd></div>
                        <div>
                          <dt>在线</dt>
                          <dd>
                            <Users size={14} aria-hidden="true" />
                            <AnimatedNumber value={Number.isFinite(room.memberCount) ? room.memberCount : 0} /> 人
                          </dd>
                        </div>
                        <div><dt>创建时间</dt><dd>{formatTime(room.createdAt)}</dd></div>
                      </dl>
                      {room.currentState && (
                        <p className="f1-room-now-playing">
                          {room.currentState.type === 'play'
                            ? `正在播放: ${room.currentState.videoName}`
                            : room.currentState.type === 'live'
                              ? `正在观看: ${room.currentState.channelName}`
                              : room.currentState.type === 'music'
                                ? `正在听: ${room.currentState.song.name} - ${room.currentState.song.artist}`
                                : '正在共享屏幕'}
                        </p>
                      )}
                      <footer className="f1-room-card-footer">
                        <span>房间号 <strong>{room.id}</strong></span>
                        <ApexButton
                          type="button"
                          tone="surface"
                          size="sm"
                          pull={false}
                          onClick={() => handleJoinFromList(room)}
                          className="rounded-xl"
                        >
                          加入房间
                        </ApexButton>
                      </footer>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {toast && <Toast {...toast} />}
    </PageLayout>
  );
}
