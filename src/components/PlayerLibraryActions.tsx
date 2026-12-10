'use client';

import { formatAppError } from '@/lib/app-error';

import dynamic from 'next/dynamic';
import { Bookmark, Check, FolderPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePresence } from '@/hooks/usePresence';
import { libraryKey } from '@/lib/personal-library';
import type { LibraryVideo } from '@/lib/personal-library';
import {
  loadPersonalLibrary,
  organizeVideo,
  PERSONAL_LIBRARY_UPDATED,
  personalLibrarySnapshot,
} from '@/lib/personal-library.client';
import './PersonalLibrary.css';
const OrganizeVideoDialog = dynamic(() => import('./OrganizeVideoDialog'), {
  ssr: false,
});

export default function PlayerLibraryActions({
  video,
  inline = false,
}: {
  video: LibraryVideo;
  inline?: boolean;
}) {
  const [planned, setPlanned] = useState(false),
    [busy, setBusy] = useState(false),
    [showLists, setShowLists] = useState(false);
  const [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const [feedbackCache, setFeedbackCache] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const feedbackPresence = usePresence(Boolean(message || error), 130);

  useEffect(() => {
    if (error) {
      setFeedbackCache({ text: error, isError: true });
    } else if (message) {
      setFeedbackCache({ text: message, isError: false });
    }
  }, [message, error]);

  useEffect(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    if (message) {
      feedbackTimerRef.current = window.setTimeout(() => {
        feedbackTimerRef.current = null;
        setMessage('');
      }, 2500);
    } else if (error) {
      feedbackTimerRef.current = window.setTimeout(() => {
        feedbackTimerRef.current = null;
        setError('');
      }, 4000);
    }
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, [message, error]);

  useEffect(() => {
    let active = true;
    const update = () => {
      if (active)
        setPlanned(
          personalLibrarySnapshot().entries[libraryKey(video)]?.status ===
            'later'
        );
    };
    setPlanned(false);
    setMessage('');
    setError('');
    window.addEventListener(PERSONAL_LIBRARY_UPDATED, update);
    loadPersonalLibrary()
      .then(update)
      .catch(() => {
        if (active) setError('观看计划暂未读取成功，可点击按钮重试');
      });
    return () => {
      active = false;
      window.removeEventListener(PERSONAL_LIBRARY_UPDATED, update);
    };
  }, [video.source, video.id]);
  async function toggleLater() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const data = await loadPersonalLibrary();
      const wasPlanned = data.entries[libraryKey(video)]?.status === 'later';
      await organizeVideo(video, { status: wasPlanned ? '' : 'later' });
      setPlanned(!wasPlanned);
      setMessage(wasPlanned ? '已移出稍后观看' : '已加入稍后观看');
    } catch (error) {
      setError(formatAppError(error, "影片整理"));
    } finally {
      setBusy(false);
    }
  }
  if (inline) {
    const activeFeedback = error
      ? { text: error, isError: true }
      : message
        ? { text: message, isError: false }
        : feedbackCache;

    return (
      <>
        <span className='relative inline-flex items-center flex-shrink-0'>
          <button
            type='button'
            className={
              'f1-player-tool-btn inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer flex-shrink-0' +
              (planned ? ' my-planned' : '')
            }
            aria-pressed={planned}
            disabled={busy}
            onClick={toggleLater}
            title={planned ? '点击移出稍后观看' : '加入稍后观看'}
          >
            {planned ? <Check size={15} aria-hidden='true' /> : <Bookmark size={15} aria-hidden='true' />}
            <span className='whitespace-nowrap'>{busy ? '保存中…' : planned ? '已加入稍后' : '稍后观看'}</span>
          </button>
          {feedbackPresence.mounted && activeFeedback && (
            <span
              className={`${activeFeedback.isError ? 'f1-tool-inline-error' : 'f1-tool-inline-feedback'} ${feedbackPresence.closing ? 'ptv-pop-out' : 'ptv-pop-in'}`}
              role={activeFeedback.isError ? 'alert' : 'status'}
            >
              {activeFeedback.text}
            </span>
          )}
        </span>
        <button
          type='button'
          className='f1-player-tool-btn inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer flex-shrink-0'
          disabled={busy}
          onClick={() => setShowLists(true)}
          title='加入自建片单'
        >
          <FolderPlus size={15} aria-hidden='true' />
          <span className='whitespace-nowrap'>加入片单</span>
        </button>
        <span className='f1-tool-inline-divider' aria-hidden='true' />
        {showLists && (
          <OrganizeVideoDialog
            video={video}
            mode='lists'
            onClose={() => setShowLists(false)}
          />
        )}
      </>
    );
  }

  return (
    <div className='my-play-actions' aria-label='影片收藏与观看计划'>
      <span className='my-play-actions-label'>观看计划</span>
      <button
        type='button'
        className={'my-button' + (planned ? ' my-planned' : '')}
        aria-pressed={planned}
        disabled={busy}
        onClick={toggleLater}
        title={planned ? '点击移出稍后观看' : '加入稍后观看'}
      >
        {planned ? <Check size={16} /> : <Bookmark size={16} />}
        <span>{busy ? '正在保存…' : planned ? '已加入稍后' : '稍后观看'}</span>
      </button>
      <button
        type='button'
        className='my-button'
        disabled={busy}
        onClick={() => setShowLists(true)}
      >
        <FolderPlus size={16} />
        <span>加入片单</span>
      </button>
      {message && (
        <span className='my-play-actions-feedback' role='status'>
          {message}
        </span>
      )}
      {error && (
        <span className='my-play-actions-error' role='alert'>
          {error}
        </span>
      )}
      {showLists && (
        <OrganizeVideoDialog
          video={video}
          mode='lists'
          onClose={() => setShowLists(false)}
        />
      )}
    </div>
  );
}
