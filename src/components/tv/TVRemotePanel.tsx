'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';


import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownLeft,
  Home,
  Keyboard,
  Loader2,
  Menu,
  Monitor,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type {
  TVRemoteDevice,
  TVRemoteKey,
  TVRemoteTextMode,
} from '@/lib/tv-remote-types';

type TVRemotePanelProps = {
  isOpen: boolean;
  mounted: boolean;
  onClose: () => void;
};

type SocketResponse<T = unknown> = {
  success: boolean;
  error?: string;
} & T;

function RemoteButton({
  label,
  onPress,
  repeatable = false,
  className = '',
  children,
}: {
  label: string;
  onPress: (repeat?: boolean) => void;
  repeatable?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const delayRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);

  const clearRepeat = () => {
    if (delayRef.current) window.clearTimeout(delayRef.current);
    if (intervalRef.current) window.clearInterval(intervalRef.current);
    delayRef.current = null;
    intervalRef.current = null;
  };

  useEffect(() => clearRepeat, []);

  return (
    <button
      type='button'
      aria-label={label}
      title={label}
      onClick={() => {
        if (!repeatable) onPress(false);
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        if (!repeatable) return;
        onPress(false);
        clearRepeat();
        delayRef.current = window.setTimeout(() => {
          intervalRef.current = window.setInterval(() => onPress(true), 130);
        }, 360);
      }}
      onPointerUp={clearRepeat}
      onPointerCancel={clearRepeat}
      onPointerLeave={clearRepeat}
      className={`flex cursor-pointer items-center justify-center rounded-2xl border border-apex-line bg-apex-surface text-apex-text shadow-sm transition hover:border-apex-accent hover:bg-apex-selected hover:text-apex-accent active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent ${className}`}
    >
      {children}
    </button>
  );
}

export default function TVRemotePanel({
  isOpen,
  mounted,
  onClose,
}: TVRemotePanelProps) {
  const [devices, setDevices] = useState<TVRemoteDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [text, setText] = useState('');

  const selectedDevice =
    devices.find((device) => device.deviceId === selectedDeviceId) || null;

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/tv-remote/devices', {
        cache: 'no-store',
      });
      const data = await readJsonResponse<any>(response, "电视端");
      if (!response.ok) {
        throw new Error(data.error || '无法获取电视端列表');
      }

      const nextDevices = Array.isArray(data.devices) ? data.devices : [];
      setDevices(nextDevices);
      setSelectedDeviceId((current) => {
        if (nextDevices.some((device: TVRemoteDevice) => device.deviceId === current)) {
          return current;
        }
        return nextDevices[0]?.deviceId || '';
      });
      setStatus(nextDevices.length ? '' : '没有在线的 Web 电视端');
    } catch (error) {
      setDevices([]);
      setSelectedDeviceId('');
      setStatus(formatAppError(reportAppError(error, "电视端"), "电视端"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    void loadDevices();

    return () => {
      setDevices([]);
      setSelectedDeviceId('');
      setStatus('');
      setLoading(false);
    };
  }, [isOpen, loadDevices]);

  const sendKey = async (key: TVRemoteKey, repeat = false, digit?: string) => {
    if (!selectedDeviceId) return;
    try {
      const response = await fetch('/api/tv-remote/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
        deviceId: selectedDeviceId,
        command: { key, repeat, digit },
        }),
      });
      const data: SocketResponse = await readJsonResponse<any>(response, "电视端");
      if (!response.ok || !data.success) {
        setStatus(formatAppError(reportAppError(data.error || '发送失败', "电视端"), "电视端"));
      }
    } catch {
      setStatus('发送失败');
    }
  };

  const sendText = async (mode: TVRemoteTextMode, value = text) => {
    if (!selectedDeviceId) return;
    try {
      const response = await fetch('/api/tv-remote/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
        deviceId: selectedDeviceId,
        command: { mode, text: value },
        }),
      });
      const data: SocketResponse = await readJsonResponse<any>(response, "电视端");
      if (!response.ok || !data.success) {
        setStatus(formatAppError(reportAppError(data.error || '文本发送失败', "电视端"), "电视端"));
      } else if (mode === 'append' || mode === 'replace') {
        setStatus('文本已发送到电视端输入框');
      }
    } catch {
      setStatus('文本发送失败');
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <>
      <div
        className='ptv-scrim-in fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm'
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
        onWheel={(e) => e.preventDefault()}
        style={{ touchAction: 'none' }}
      />
      <div
        role='dialog'
        aria-modal='true'
        aria-label='电视遥控器'
        className='ptv-dialog ptv-remote-panel ptv-modal-in fixed inset-x-3 top-1/2 z-[1001] mx-auto max-h-[min(92dvh,780px)] max-w-md -translate-y-1/2 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-black/30 dark:border-white/10 dark:bg-slate-950'
      >
        <div
          className='max-h-[min(92dvh,780px)] overflow-y-auto p-4 sm:p-5'
          data-panel-content
          onTouchMove={(e) => e.stopPropagation()}
          style={{ touchAction: 'auto' }}
        >
          <div className='mb-4 flex items-start justify-between gap-4'>
            <div className='min-w-0'>
              <div className='inline-flex items-center gap-2 rounded-full bg-apex-selected px-3 py-1 text-xs font-bold tracking-wider text-apex-accent'>
                <Power className='h-4 w-4' aria-hidden='true' />
                TV REMOTE
              </div>
              <h3 className='mt-3 text-2xl font-black text-apex-text'>
                电视遥控器
              </h3>
            </div>
            <button
              type='button'
              onClick={onClose}
              className='flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-apex-muted transition hover:bg-apex-soft hover:text-apex-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent'
              aria-label='关闭遥控器'
            >
              <X className='h-5 w-5' />
            </button>
          </div>

          <div className='mb-4 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.04]'>
            <div className='mb-2 flex items-center justify-between gap-2'>
              <div className='flex items-center gap-2 text-sm font-black text-slate-700 dark:text-slate-200'>
                <Monitor className='h-4 w-4' aria-hidden='true' />
                在线电视端
              </div>
              <button
                type='button'
                onClick={() => loadDevices()}
                className='flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent dark:hover:bg-white/10 dark:hover:text-white'
                aria-label='刷新电视端列表'
              >
                {loading ? (
                  <Loader2 className='h-4 w-4 animate-spin' />
                ) : (
                  <RefreshCw className='h-4 w-4' />
                )}
              </button>
            </div>

            {devices.length > 0 ? (
              <div className='grid gap-2'>
                {devices.map((device) => (
                  <button
                    key={device.deviceId}
                    type='button'
                    onClick={() => setSelectedDeviceId(device.deviceId)}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition ${
                      selectedDeviceId === device.deviceId
                        ? 'border-apex-accent bg-apex-selected text-apex-accent'
                        : 'border-apex-line bg-apex-surface text-apex-text hover:border-apex-accent/50'
                    }`}
                  >
                    <div className='truncate text-sm font-black'>
                      {device.deviceName}
                    </div>
                    <div className='mt-0.5 truncate text-xs opacity-70'>
                      {device.currentPath}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className='rounded-xl border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-sm font-semibold text-slate-500 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-400'>
                {loading ? '正在查找在线电视端...' : '没有在线的 Web 电视端'}
              </div>
            )}
          </div>

          <div className='grid grid-cols-3 gap-3'>
            <RemoteButton label='返回' onPress={() => sendKey('back')} className='h-14'>
              <RotateCcw className='h-6 w-6' />
            </RemoteButton>
            <RemoteButton label='主页' onPress={() => sendKey('home')} className='h-14'>
              <Home className='h-6 w-6' />
            </RemoteButton>
            <RemoteButton label='菜单' onPress={() => sendKey('menu')} className='h-14'>
              <Menu className='h-6 w-6' />
            </RemoteButton>

            <div />
            <RemoteButton label='上' onPress={(repeat) => sendKey('up', repeat)} repeatable className='h-16'>
              <ChevronUp className='h-9 w-9' />
            </RemoteButton>
            <div />

            <RemoteButton label='左' onPress={(repeat) => sendKey('left', repeat)} repeatable className='h-16'>
              <ChevronLeft className='h-9 w-9' />
            </RemoteButton>
            <RemoteButton label='确认' onPress={() => sendKey('ok')} className='h-16 rounded-full bg-slate-950 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200'>
              <CornerDownLeft className='h-8 w-8' />
            </RemoteButton>
            <RemoteButton label='右' onPress={(repeat) => sendKey('right', repeat)} repeatable className='h-16'>
              <ChevronRight className='h-9 w-9' />
            </RemoteButton>

            <div />
            <RemoteButton label='下' onPress={(repeat) => sendKey('down', repeat)} repeatable className='h-16'>
              <ChevronDown className='h-9 w-9' />
            </RemoteButton>
            <div />
          </div>

          <div className='mt-4 grid grid-cols-5 gap-2'>
            {Array.from({ length: 10 }, (_, index) => String((index + 1) % 10)).map((digit) => (
              <button
                key={digit}
                type='button'
                onClick={() => sendKey('digit', false, digit)}
                className='h-11 cursor-pointer rounded-xl border border-apex-line bg-apex-surface text-lg font-bold text-apex-text transition hover:border-apex-accent hover:bg-apex-selected hover:text-apex-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent'
              >
                {digit}
              </button>
            ))}
          </div>

          <div className='mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.04]'>
            <div className='mb-2 flex items-center gap-2 text-sm font-black text-slate-700 dark:text-slate-200'>
              <Keyboard className='h-4 w-4' />
              文本输入
            </div>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={3}
              placeholder='输入后发送到电视端当前输入框'
              className='w-full resize-none rounded-xl border border-apex-field-line bg-apex-surface px-3 py-2 text-sm text-apex-text outline-none transition focus:border-apex-accent focus:ring-2 focus:ring-apex-accent/25'
            />
            <div className='mt-2 grid grid-cols-4 gap-2'>
              <button
                type='button'
                onClick={() => sendText('replace')}
                className='col-span-2 inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-apex-action px-3 py-2 text-sm font-bold text-apex-action-ink transition hover:bg-apex-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent'
              >
                <Send className='h-4 w-4' aria-hidden='true' />
                发送
              </button>
              <button
                type='button'
                onClick={() => sendText('backspace', '')}
                className='min-h-[44px] cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent dark:border-white/10 dark:bg-slate-900 dark:text-slate-200'
              >
                退格
              </button>
              <button
                type='button'
                onClick={() => {
                  setText('');
                  sendText('clear', '');
                }}
                className='min-h-[44px] cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent dark:border-white/10 dark:bg-slate-900 dark:text-slate-200'
              >
                清空
              </button>
            </div>
          </div>

          {(status || selectedDevice) && (
            <p className='mt-3 rounded-2xl bg-slate-100 px-3 py-2 text-center text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300'>
              {status || `正在控制：${selectedDevice?.deviceName}`}
            </p>
          )}
        </div>
      </div>
    </>,
    document.body
  );
}
