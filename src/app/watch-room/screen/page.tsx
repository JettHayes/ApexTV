'use client';

import { ChevronDown, ChevronUp, Info, LogOut, MessageCircle, Mic, Monitor, MonitorPlay, Send, Settings2, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { screenShareQualityOptions, type ScreenShareQualityPreset, useScreenShare } from '@/hooks/useScreenShare';

import { AnimatedNumber } from '@/components/motion';
import PageLayout from '@/components/PageLayout';
import Toast, { ToastProps } from '@/components/Toast';
import { ApexButton } from '@/components/ui/ApexButton';
import { useWatchRoomContext } from '@/components/WatchRoomProvider';

const NEW_TAB_KEY_PREFIX = 'watch_room_screen_home_opened_';
const WATCH_ROOM_NO_CONNECT_KEY = 'watch_room_no_connect';
const WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY = 'watch_room_no_connect_timestamp';
const WATCH_ROOM_NO_CONNECT_TTL_MS = 10 * 60 * 1000;
const SCREEN_SHARE_QUALITY_KEY = 'watch_room_screen_quality';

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

export default function WatchRoomScreenPage() {
  const router = useRouter();
  const watchRoom = useWatchRoomContext();
  const { currentRoom, members, leaveRoom } = watchRoom;
  const [toast, setToast] = useState<ToastProps | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const panel = chatEndRef.current?.parentElement;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [watchRoom.chatMessages.length, mobileChatOpen]);
  const [qualityPreset, setQualityPreset] = useState<ScreenShareQualityPreset>('smooth');
  const {
    currentRoom: screenRoom,
    isOwner,
    isSharing,
    isStarting,
    error,
    captureSettings,
    localVideoRef,
    remoteVideoRef,
    startSharing,
    stopSharing,
  } = useScreenShare(qualityPreset);

  const showToast = (message: string, type: ToastProps['type'] = 'info') => {
    setToast({
      message,
      type,
      duration: 3000,
      onClose: () => setToast(null),
    });
  };

  const openDetachedPage = useCallback(() => {
    window.open('/', '_blank', 'noopener,noreferrer');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const saved = window.localStorage.getItem(SCREEN_SHARE_QUALITY_KEY);
    if (saved === 'smooth' || saved === 'hd' || saved === 'ultra') {
      setQualityPreset(saved);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SCREEN_SHARE_QUALITY_KEY, qualityPreset);
  }, [qualityPreset]);

  useEffect(() => {
    if (!currentRoom) {
      router.replace('/watch-room');
      return;
    }

    if (currentRoom.roomType !== 'screen') {
      router.replace('/watch-room');
    }
  }, [currentRoom, router]);

  useEffect(() => {
    if (!screenRoom || screenRoom.roomType !== 'screen') return;

    const supportError = isOwner
      ? getScreenShareHostSupportError()
      : getScreenShareViewerSupportError();
    if (supportError) {
      showToast(`当前设备无法使用屏幕共享房间：${supportError}`, 'error');
      leaveRoom();
      router.replace('/watch-room');
    }
  }, [isOwner, leaveRoom, router, screenRoom?.id, screenRoom?.roomType]);

  useEffect(() => {
    if (!screenRoom || !isOwner) return;

    localStorage.setItem(WATCH_ROOM_NO_CONNECT_KEY, '1');
    localStorage.setItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY, String(Date.now()));
    const heartbeat = window.setInterval(() => {
      localStorage.setItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY, String(Date.now()));
    }, 30_000);
    const key = `${NEW_TAB_KEY_PREFIX}${screenRoom.id}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      openDetachedPage();
    }

    return () => {
      localStorage.removeItem(WATCH_ROOM_NO_CONNECT_KEY);
      localStorage.removeItem(WATCH_ROOM_NO_CONNECT_TIMESTAMP_KEY);
      window.clearInterval(heartbeat);
    };
  }, [isOwner, openDetachedPage, screenRoom?.id]);

  if (!screenRoom || screenRoom.roomType !== 'screen') {
    return null;
  }

  const handleLeave = () => {
    if (isOwner && isSharing) {
      stopSharing(true);
    }
    leaveRoom();
    router.push('/watch-room');
  };

  const captureSettingsText = captureSettings
    ? [
        captureSettings.width && captureSettings.height
          ? `${captureSettings.width}x${captureSettings.height}`
          : '分辨率未知',
        captureSettings.frameRate ? `${Math.round(captureSettings.frameRate)} fps` : '帧率未知',
      ].join(' / ')
    : '未开始';


  return (
    <PageLayout activePath='/watch-room'>
      <div className='f1-room-screen f1-screen-reference'>
        <div className='f1-screen-workspace'>
          <aside className='f1-screen-navigation' aria-label='观影室导航'>
            <Link href='/watch-room'><Users size={18} aria-hidden='true' />观影室大厅</Link>
            <a href='#screen-overview' aria-current='location'><MonitorPlay size={18} aria-hidden='true' />当前观影室</a>
            <a href='#screen-controls'><Settings2 size={18} aria-hidden='true' />共享控制</a>
            <a href='#screen-chat' onClick={() => setMobileChatOpen(true)}><MessageCircle size={18} aria-hidden='true' />房间聊天</a>
            <a href='#screen-members'><Users size={18} aria-hidden='true' />房间成员</a>
            <div><Monitor size={16} aria-hidden='true' /><strong>{screenRoom.name}</strong><span>{isSharing ? '正在屏幕共享' : '等待开始共享'}</span></div>
          </aside>
          <section className='f1-screen-main' aria-label='投屏观影室舞台'>
            <header className='f1-screen-heading' id='screen-overview'>
              <span className='f1-screen-room-icon' aria-hidden='true'><MonitorPlay size={26} /></span>
              <div className='f1-screen-room-name'>
                <h1 title={screenRoom.name}>{screenRoom.name}</h1>
                <div><span>ID：{screenRoom.id}</span><span>{screenRoom.isPublic ? '公开房间' : '私密房间'}</span><span><AnimatedNumber value={members.length} /> 人</span></div>
              </div>
              <div className='f1-screen-heading-actions'>
                {isOwner && (
                  <ApexButton
                    asChild
                    tone='surface'
                    size='sm'
                    pull={false}
                    className='rounded-lg'
                  >
                    <Link
                      href='/'
                      target='_blank'
                      rel='noreferrer'
                      onClick={(event) => {
                        event.preventDefault();
                        openDetachedPage();
                      }}
                    >
                      新开主页
                    </Link>
                  </ApexButton>
                )}
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={handleLeave}
                  className='rounded-lg'
                >
                  <LogOut size={15} aria-hidden='true' />
                  离开房间
                </ApexButton>
              </div>
            </header>

            <div className='f1-screen-status' role='status'>
              <Monitor size={21} aria-hidden='true' />
              <div>
                <strong>{isSharing ? '正在屏幕共享' : '屏幕共享尚未开始'}</strong>
                <span>房主：{screenRoom.ownerName}</span>
              </div>
              {isOwner && <span className='f1-screen-capture'>实际采集：{captureSettingsText}</span>}
              <span className='f1-screen-connection' data-connected={watchRoom.isConnected}>{watchRoom.isConnected ? '房间已连接' : '连接中断'}</span>
              {watchRoom.reconnectFailed && (
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  className='rounded-lg'
                  onClick={() => {
                    void watchRoom.manualReconnect().catch(() => showToast('重新连接失败，请稍后重试', 'error'));
                  }}
                >
                  重新连接
                </ApexButton>
              )}
            </div>

            <div className='f1-screen-stage-grid'>
              <div className='f1-screen-stage'>
                <div className='f1-screen-video-heading'>
                  <span><i />共享画面{isOwner ? '（本机预览）' : ''}</span>
                  {captureSettings && <span>{captureSettingsText}</span>}
                </div>
                <div className='f1-screen-video'>
                  {isOwner ? <video ref={localVideoRef} autoPlay muted playsInline controls /> : <video ref={remoteVideoRef} autoPlay playsInline controls />}
                  {!isSharing && (
                    <div className='f1-screen-waiting'>
                      <MonitorPlay size={42} aria-hidden='true' />
                      <h2>{isOwner ? '开始共享你的画面' : '等待房主开始共享'}</h2>
                      <p>{isOwner ? '选择浏览器标签页、窗口或整个屏幕。' : '房主开始共享后，画面会自动显示在这里。'}</p>
                      {isOwner && <small>本页不要关闭；已尝试为你新开一个主页标签页方便继续浏览。</small>}
                    </div>
                  )}
                </div>
              </div>

              <section
                className='f1-screen-chat'
                id='screen-chat'
                aria-label='房间聊天'
                data-mobile-open={mobileChatOpen ? 'true' : 'false'}
              >
                <header>
                  <h2>
                    <MessageCircle size={16} aria-hidden='true' />
                    <span>房间聊天</span>
                    <span className='f1-screen-chat-count'>
                      <AnimatedNumber value={watchRoom.chatMessages.length} />
                    </span>
                  </h2>
                  <div className='f1-screen-chat-header-actions'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      className='f1-screen-chat-voice-btn rounded-lg'
                      icon={<Mic size={14} aria-hidden='true' />}
                      iconPosition='start'
                      onClick={() => window.dispatchEvent(new Event('apex-open-room-tools'))}
                    >
                      语音工具
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      className='f1-screen-chat-toggle rounded-lg'
                      aria-expanded={mobileChatOpen}
                      aria-controls='screen-chat-body'
                      icon={
                        mobileChatOpen ? (
                          <ChevronUp size={15} aria-hidden='true' />
                        ) : (
                          <ChevronDown size={15} aria-hidden='true' />
                        )
                      }
                      iconPosition='end'
                      onClick={() => setMobileChatOpen((prev) => !prev)}
                    >
                      {mobileChatOpen ? '收起' : '展开聊天'}
                    </ApexButton>
                  </div>
                </header>
                <div className='f1-screen-chat-body' id='screen-chat-body'>
                  <div className='f1-screen-chat-messages' aria-live='polite'>
                    {watchRoom.chatMessages.length ? (
                      watchRoom.chatMessages.map((message) => (
                        <article key={message.id}>
                          <span className='f1-screen-avatar' aria-hidden='true'>{message.userName.trim().charAt(0).toUpperCase() || '用'}</span>
                          <div>
                            <header>
                              <strong>{message.userName}</strong>
                              <time>{new Date(message.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time>
                            </header>
                            <p>{message.content}</p>
                          </div>
                        </article>
                      ))
                    ) : (
                      <p className='f1-screen-chat-empty'>还没有消息，和房间成员打个招呼吧。</p>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const text = chatDraft.trim();
                      if (!text || !watchRoom.isConnected) return;
                      watchRoom.sendChatMessage(text, 'text');
                      setChatDraft('');
                    }}
                  >
                    <input
                      value={chatDraft}
                      onChange={(event) => setChatDraft(event.target.value)}
                      placeholder='发送消息…'
                      aria-label='房间聊天消息'
                      maxLength={500}
                      disabled={!watchRoom.isConnected}
                    />
                    <ApexButton
                      type='submit'
                      tone='primary'
                      size='md'
                      iconOnly
                      pull={false}
                      aria-label='发送房间消息'
                      disabled={!chatDraft.trim() || !watchRoom.isConnected}
                      className='h-11 w-11 rounded-full'
                    >
                      <Send size={17} aria-hidden='true' />
                    </ApexButton>
                  </form>
                </div>
              </section>
            </div>

            <section className='f1-screen-controls' id='screen-controls' aria-label='屏幕共享控制'>
              <div className='f1-screen-controls-row'>
                <div className='f1-screen-controls-label'>
                  <Monitor size={18} aria-hidden='true' />
                  <span>屏幕共享控制<small>{isOwner ? '仅房主可操作' : '跟随房主共享'}</small></span>
                </div>
                {isOwner ? (
                  <div className='f1-screen-controls-groups'>
                    <div className='f1-screen-share-group' role='group' aria-label='共享操作'>
                      <ApexButton
                        type='button'
                        tone='primary'
                        size='md'
                        pull={false}
                        className='f1-screen-start rounded-lg'
                        onClick={() => startSharing()}
                        disabled={isStarting || isSharing}
                      >
                        {isStarting ? '启动中…' : isSharing ? '共享中' : '开始共享'}
                      </ApexButton>
                      <ApexButton
                        type='button'
                        tone='surface'
                        size='md'
                        pull={false}
                        className='f1-screen-stop rounded-lg'
                        onClick={() => stopSharing(true)}
                        disabled={!isSharing}
                      >
                        停止屏幕共享
                      </ApexButton>
                    </div>
                    <div className='f1-screen-quality-group' role='group' aria-label='共享画质'>
                      <label htmlFor='screen-share-quality'>
                        <span>共享画质</span>
                        <select
                          id='screen-share-quality'
                          value={qualityPreset}
                          onChange={(event) => setQualityPreset(event.target.value as ScreenShareQualityPreset)}
                          disabled={isStarting || isSharing}
                        >
                          {screenShareQualityOptions.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                ) : (
                  <p className='f1-screen-viewer-hint'>房员无需操作，房主开始共享后会自动显示画面。</p>
                )}
                <div className='f1-screen-tools-group'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    className='f1-screen-room-tools rounded-lg'
                    onClick={() => window.dispatchEvent(new Event('apex-open-room-tools'))}
                  >
                    <Mic size={16} aria-hidden='true' />
                    语音与房间工具
                  </ApexButton>
                </div>
              </div>
              {error && <p className='f1-screen-error' role='alert'>{error}</p>}
              {isOwner && <p className='f1-screen-controls-help'>画质越高越清晰，但更依赖网络和设备性能。共享开始后不可切换。</p>}
            </section>

            <div className='f1-screen-bottom-grid'>
              <section className='f1-screen-members' id='screen-members'>
                <h2><Users size={17} aria-hidden='true' />成员列表 <span><AnimatedNumber value={members.length} /> 人</span></h2>
                <ul>
                  {members.map((member) => (
                    <li key={member.id}>
                      <span className='f1-screen-avatar' aria-hidden='true'>{member.name.trim().charAt(0).toUpperCase() || '用'}</span>
                      <div><strong>{member.name}</strong><small>{member.isOwner ? '房主' : '房员'}</small></div>
                      {member.isOwner && <span className='f1-screen-owner-badge'>房主</span>}
                    </li>
                  ))}
                </ul>
              </section>
              <section className='f1-screen-room-info' id='screen-room-info'>
                <h2><Info size={16} aria-hidden='true' />房间信息</h2>
                <dl>
                  <div><dt>房间类型</dt><dd>观影室 · 屏幕共享</dd></div>
                  <div><dt>房主</dt><dd>{screenRoom.ownerName}</dd></div>
                  <div><dt>创建时间</dt><dd>{new Date(screenRoom.createdAt).toLocaleString('zh-CN')}</dd></div>
                  {screenRoom.description && <div><dt>房间说明</dt><dd>{screenRoom.description}</dd></div>}
                </dl>
                <p>建议使用桌面版 Chrome / Edge，并优先共享标签页。</p>
              </section>
            </div>
          </section>
        </div>
        {toast && <Toast {...toast} />}
      </div>
    </PageLayout>
  );
}
