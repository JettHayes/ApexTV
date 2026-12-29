'use client';

import { FolderPlus } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

import './PersonalLibrary.css';

import { usePresence } from '@/hooks/usePresence';
import { formatAppError } from '@/lib/app-error';
import type { LibraryVideo } from '@/lib/personal-library';
import { libraryKey } from '@/lib/personal-library';
import {
  loadPersonalLibrary,
  organizeVideo,
  PERSONAL_LIBRARY_UPDATED,
  personalLibrarySnapshot,
} from '@/lib/personal-library.client';

import { toast } from '@/components/liquid-glass/glass-toast';
import { AnimatedBookmarkCheckIcon } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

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
  const [errorCache, setErrorCache] = useState('');
  const feedbackTimerRef = useRef<number | null>(null);
  const errorPresence = usePresence(Boolean(error), 130);

  useEffect(() => {
    if (error) {
      setErrorCache(error);
    }
  }, [error]);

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
      const nextMessage = wasPlanned ? '已移出稍后观看' : '已加入稍后观看';
      setPlanned(!wasPlanned);
      setMessage(nextMessage);
      toast.success(nextMessage);
    } catch (err) {
      const errMsg = formatAppError(err, '影片整理');
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setBusy(false);
    }
  }

  if (inline) {
    const activeError = error || errorCache;

    return (
      <>
        <span className='relative inline-flex items-center gap-2 flex-shrink-0'>
          <ApexButton
            tone={planned ? 'primary' : 'surface'}
            size='sm'
            pull={false}
            touchExpand
            icon={<AnimatedBookmarkCheckIcon active={planned} size={16} />}
            iconPosition='start'
            aria-pressed={planned}
            disabled={busy}
            onClick={toggleLater}
            title={planned ? '点击移出稍后观看' : '加入稍后观看'}
          >
            {busy ? '保存中…' : planned ? '已加入稍后' : '稍后观看'}
          </ApexButton>
          <ApexButton
            tone='surface'
            size='sm'
            pull={false}
            touchExpand
            icon={<FolderPlus aria-hidden='true' />}
            iconPosition='start'
            disabled={busy}
            onClick={() => setShowLists(true)}
            title='加入自建片单'
          >
            加入片单
          </ApexButton>
          {errorPresence.mounted && activeError && (
            <span
              className={`f1-tool-inline-error ${errorPresence.closing ? 'ptv-pop-out' : 'ptv-pop-in'}`}
              role='alert'
            >
              {activeError}
            </span>
          )}
        </span>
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
      <div className='inline-flex flex-wrap items-center gap-2'>
        <ApexButton
          tone={planned ? 'primary' : 'surface'}
          size='md'
          pull={false}
          touchExpand
          icon={<AnimatedBookmarkCheckIcon active={planned} size={16} />}
          iconPosition='start'
          aria-pressed={planned}
          disabled={busy}
          onClick={toggleLater}
          title={planned ? '点击移出稍后观看' : '加入稍后观看'}
        >
          {busy ? '正在保存…' : planned ? '已加入稍后' : '稍后观看'}
        </ApexButton>
        <ApexButton
          tone='surface'
          size='md'
          pull={false}
          touchExpand
          icon={<FolderPlus aria-hidden='true' />}
          iconPosition='start'
          disabled={busy}
          onClick={() => setShowLists(true)}
          title='加入自建片单'
        >
          加入片单
        </ApexButton>
      </div>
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
