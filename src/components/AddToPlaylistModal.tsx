/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { MUSIC_TYPE_SCALE } from '@/components/music/tokens';
import { ApexButton } from '@/components/ui/ApexButton';

interface Song {
  id: string;
  name: string;
  artist: string;
  album?: string;
  pic?: string;
  platform: 'wy' | 'tx' | 'kw' | 'kg' | 'mg';
  duration?: number;
}

interface MusicPlaylist {
  id: string;
  username: string;
  name: string;
  description?: string;
  cover?: string;
  created_at: number;
  updated_at: number;
}

interface AddToPlaylistModalProps {
  song: Song | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onError?: (message: string) => void;
}

function getApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

function MusicLoadingIndicator({
  text,
  size = 'md',
  className = '',
}: {
  text?: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const textSize = size === 'sm' ? 'text-xs' : 'text-sm';
  const hasCustomText = /\btext-/.test(className);

  return (
    <>
      <style jsx>{`
        @keyframes music-note-bounce {
          0%,
          100% {
            transform: translateY(0);
            opacity: 0.55;
          }
          50% {
            transform: translateY(-8px);
            opacity: 1;
          }
        }
      `}</style>
      <div className={`flex items-center justify-center gap-3 ${hasCustomText ? '' : 'text-zinc-400'} ${className}`}>
        <div className="flex items-end gap-1.5">
          {[0, 1, 2].map((index) => (
            <svg
              key={index}
              className={`${iconSize} ${hasCustomText ? 'text-current' : 'text-green-400'}`}
              fill="currentColor"
              viewBox="0 0 24 24"
              style={{ animation: `music-note-bounce 0.9s ease-in-out ${index * 0.14}s infinite` }}
            >
              <path d="M12 3v11.55A3.98 3.98 0 0010 14c-2.21 0-4 1.34-4 3s1.79 3 4 3 4-1.34 4-3V8h4V3h-6z" />
            </svg>
          ))}
        </div>
        {text ? <span className={`${textSize} font-medium tracking-wide`}>{text}</span> : null}
      </div>
    </>
  );
}

export default function AddToPlaylistModal({
  song,
  isOpen,
  onClose,
  onSuccess,
  onError,
}: AddToPlaylistModalProps) {
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDescription, setNewPlaylistDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [addingToPlaylistId, setAddingToPlaylistId] = useState<string | null>(null); // 正在添加的歌单ID

  // 加载用户的歌单列表
  useEffect(() => {
    if (isOpen) {
      loadPlaylists();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const loadPlaylists = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/music/v2/playlists');
      if (response.ok) {
        const data = await response.json();
        setPlaylists(data.data?.playlists || []);
      }
    } catch (error) {
      console.error('加载歌单失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) {
      onError?.('请输入歌单名称');
      return;
    }

    try {
      setCreating(true);
      const response = await fetch('/api/music/v2/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPlaylistName.trim(),
          description: newPlaylistDescription.trim(),
        }),
      });

      if (response.ok) {
        setNewPlaylistName('');
        setNewPlaylistDescription('');
        setShowCreateForm(false);
        await loadPlaylists();
      } else {
        const data = await response.json();
        onError?.(getApiErrorMessage(data.error, '创建歌单失败'));
      }
    } catch (error) {
      console.error('创建歌单失败:', error);
      onError?.('创建歌单失败');
    } finally {
      setCreating(false);
    }
  };

  const handleAddToPlaylist = async (playlistId: string) => {
    if (!song) return;

    try {
      setAddingToPlaylistId(playlistId);
      const response = await fetch(`/api/music/v2/playlists/${playlistId}/songs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          song: {
            source: song.platform,
            songId: song.id,
            name: song.name,
            artist: song.artist,
            album: song.album,
            cover: song.pic,
            durationSec: song.duration || 0,
          },
        }),
      });

      if (response.ok) {
        onSuccess?.();
        onClose();
      } else {
        const data = await response.json();
        onError?.(getApiErrorMessage(data.error, '添加失败'));
      }
    } catch (error) {
      console.error('添加到歌单失败:', error);
      onError?.('添加到歌单失败');
    } finally {
      setAddingToPlaylistId(null);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="music-theme-portal f1-music-module ptv-modal-scrim ptv-scrim-in fixed inset-0 z-[300] flex items-center justify-center pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))]"
      style={MUSIC_TYPE_SCALE}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="添加到歌单"
        className="ptv-modal-surface ptv-modal-in flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 p-4 border-b border-white/10">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-white">添加到歌单</h3>
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--ptv-muted)] hover:text-[var(--ptv-text)] transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {song && (
            <div className="mt-2 text-sm text-zinc-400">
              {song.name} - {song.artist}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {/* Create New Playlist Button */}
          {!showCreateForm && (
            <ApexButton
              tone="primary"
              size="md"
              pull={false}
              onClick={() => setShowCreateForm(true)}
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              }
              iconPosition="start"
              className="w-full mb-4"
            >
              创建新歌单
            </ApexButton>
          )}

          {/* Create Form */}
          {showCreateForm && (
            <div className="ptv-content-in mb-4 p-4 bg-white/5 rounded-lg border border-white/10">
              <input
                type="text"
                placeholder="歌单名称"
                aria-label="歌单名称"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-800 text-white rounded-lg border border-white/10 focus:border-apex-accent focus:outline-none mb-2"
              />
              <textarea
                placeholder="歌单描述（可选）"
                aria-label="歌单描述"
                value={newPlaylistDescription}
                onChange={(e) => setNewPlaylistDescription(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-800 text-white rounded-lg border border-white/10 focus:border-apex-accent focus:outline-none resize-none"
                rows={2}
              />
              <div className="flex gap-2 mt-2">
                <ApexButton
                  tone="primary"
                  size="md"
                  pull={false}
                  onClick={handleCreatePlaylist}
                  disabled={creating}
                  className="flex-1"
                >
                  {creating ? <MusicLoadingIndicator size="sm" className="gap-2 text-apex-action-ink" /> : '创建歌单'}
                </ApexButton>
                <ApexButton
                  tone="surface"
                  size="md"
                  pull={false}
                  onClick={() => {
                    setShowCreateForm(false);
                    setNewPlaylistName('');
                    setNewPlaylistDescription('');
                  }}
                  className="flex-1"
                >
                  取消
                </ApexButton>
              </div>
            </div>
          )}

          {/* Playlists List */}
          {loading ? (
            <MusicLoadingIndicator className="py-8" />
          ) : playlists.length === 0 ? (
            <div className="text-center py-8 text-zinc-400">
              还没有歌单，创建一个吧
            </div>
          ) : (
            <div className="space-y-2">
              {playlists.map((playlist) => (
                <button
                  key={playlist.id}
                  onClick={() => handleAddToPlaylist(playlist.id)}
                  disabled={addingToPlaylistId !== null}
                  className="w-full px-4 py-3 bg-white/5 hover:bg-white/10 disabled:bg-white/5 disabled:cursor-not-allowed rounded-lg transition-colors text-left flex items-center gap-3"
                >
                  {playlist.cover ? (
                    <img
                      src={playlist.cover}
                      alt={playlist.name}
                      className="w-12 h-12 rounded object-cover"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded bg-zinc-800 flex items-center justify-center">
                      <svg className="w-6 h-6 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                      </svg>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-medium truncate">{playlist.name}</div>
                    {playlist.description && (
                      <div className="text-xs text-zinc-500 truncate">{playlist.description}</div>
                    )}
                  </div>
                  {addingToPlaylistId === playlist.id ? (
                    <MusicLoadingIndicator size="sm" className="gap-1" />
                  ) : (
                    <svg className="w-5 h-5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
