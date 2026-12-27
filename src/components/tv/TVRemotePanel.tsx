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

import { ApexButton, type ApexButtonTone } from '@/components/ui/ApexButton';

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
  tone = 'surface',
  className = '',
  children,
}: {
  label: string;
  onPress: (repeat?: boolean) => void;
  repeatable?: boolean;
  tone?: ApexButtonTone;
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

  const widthClass = /(^|\s)!?w-/.test(className) ? '' : '!w-full';
  const roundedClass = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-2xl';

  return (
    <ApexButton
      type='button'
      tone={tone}
      size='lg'
      iconOnly
      pull={false}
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
      className={`${widthClass} ${roundedClass} shadow-sm ${className}`.trim()}
    >
      {children}
    </ApexButton>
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
    <div
      className='ptv-scrim-in fixed inset-0 z-[1000] ptv-modal-scrim flex items-center justify-center p-3 sm:p-4'
      onClick={onClose}
      onTouchMove={(e) => e.preventDefault()}
      onWheel={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-label='电视遥控器'
        onClick={(e) => e.stopPropagation()}
        className='ptv-dialog ptv-remote-panel ptv-modal-in flex w-full max-w-md max-h-[min(92dvh,780px)] flex-col overflow-hidden rounded-2xl border'
      >
        <div
          className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-5'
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
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              iconOnly
              pull={false}
              onClick={onClose}
              className='!h-11 !w-11 shrink-0 rounded-full'
              aria-label='关闭遥控器'
            >
              <X className='h-5 w-5' />
            </ApexButton>
          </div>

          <div className='mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.04]'>
            <div className='mb-2 flex items-center justify-between gap-2'>
              <div className='flex items-center gap-2 text-sm font-black text-slate-700 dark:text-slate-200'>
                <Monitor className='h-4 w-4' aria-hidden='true' />
                在线电视端
              </div>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                iconOnly
                pull={false}
                onClick={() => {
                  void loadDevices();
                }}
                className='!h-11 !w-11 rounded-full'
                aria-label='刷新电视端列表'
              >
                {loading ? (
                  <Loader2 className='h-4 w-4 animate-spin' />
                ) : (
                  <RefreshCw className='h-4 w-4' />
                )}
              </ApexButton>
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
            <RemoteButton label='返回' onPress={() => { void sendKey('back'); }} className='!h-14'>
              <RotateCcw className='h-6 w-6' />
            </RemoteButton>
            <RemoteButton label='主页' onPress={() => { void sendKey('home'); }} className='!h-14'>
              <Home className='h-6 w-6' />
            </RemoteButton>
            <RemoteButton label='菜单' onPress={() => { void sendKey('menu'); }} className='!h-14'>
              <Menu className='h-6 w-6' />
            </RemoteButton>

            <div />
            <RemoteButton label='上' onPress={(repeat) => { void sendKey('up', repeat); }} repeatable className='!h-16'>
              <ChevronUp className='h-9 w-9' />
            </RemoteButton>
            <div />

            <RemoteButton label='左' onPress={(repeat) => { void sendKey('left', repeat); }} repeatable className='!h-16'>
              <ChevronLeft className='h-9 w-9' />
            </RemoteButton>
            <RemoteButton label='确认' tone='primary' onPress={() => { void sendKey('ok'); }} className='!h-16 rounded-full'>
              <CornerDownLeft className='h-8 w-8' />
            </RemoteButton>
            <RemoteButton label='右' onPress={(repeat) => { void sendKey('right', repeat); }} repeatable className='!h-16'>
              <ChevronRight className='h-9 w-9' />
            </RemoteButton>

            <div />
            <RemoteButton label='下' onPress={(repeat) => { void sendKey('down', repeat); }} repeatable className='!h-16'>
              <ChevronDown className='h-9 w-9' />
            </RemoteButton>
            <div />
          </div>

          <div className='mt-4 grid grid-cols-5 gap-2'>
            {Array.from({ length: 10 }, (_, index) => String((index + 1) % 10)).map((digit) => (
              <ApexButton
                key={digit}
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => {
                  void sendKey('digit', false, digit);
                }}
                className='!h-11 w-full rounded-xl !px-0 text-lg font-bold'
              >
                {digit}
              </ApexButton>
            ))}
          </div>

          <div className='mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.04]'>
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
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                pull={false}
                onClick={() => {
                  void sendText('replace');
                }}
                icon={<Send className='h-4 w-4' aria-hidden='true' />}
                iconPosition='start'
                className='col-span-2 !h-11 w-full rounded-xl px-3 text-sm font-bold'
              >
                发送
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => {
                  void sendText('backspace', '');
                }}
                className='!h-11 w-full rounded-xl px-3 text-sm font-bold'
              >
                退格
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => {
                  setText('');
                  void sendText('clear', '');
                }}
                className='!h-11 w-full rounded-xl px-3 text-sm font-bold'
              >
                清空
              </ApexButton>
            </div>
          </div>

          {(status || selectedDevice) && (
            <p className='mt-3 rounded-xl bg-slate-100 px-3 py-2 text-center text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300'>
              {status || `正在控制：${selectedDevice?.deviceName}`}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
