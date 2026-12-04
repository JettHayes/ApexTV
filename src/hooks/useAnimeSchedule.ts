'use client';

import { useEffect, useState } from 'react';

import { type BangumiTitleIndex, indexBangumiTitles } from '@/lib/anilist-schedule.client';
import { type AnimeScheduleResult, getAnimeScheduleSetting, loadAnimeSchedule } from '@/lib/anime-schedule.client';
import { GetBangumiCalendarData } from '@/lib/bangumi.client';
import { reportAppError } from '@/lib/app-error';

export function useAnimeSchedule() {
  const [schedule, setSchedule] = useState<AnimeScheduleResult | null>(null);
  const [titles, setTitles] = useState<BangumiTitleIndex>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [request, setRequest] = useState(0);
  const setting = getAnimeScheduleSetting();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoading(true);
    setError(null);
    setTitles(undefined);
    void loadAnimeSchedule(setting, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setSchedule(result);
      if (result.expiresAt !== undefined) {
        timer = setTimeout(() => setRequest((value) => value + 1), Math.max(1000, result.expiresAt - Date.now()));
      }
      if (result.source !== 'bangumi') {
        void GetBangumiCalendarData().then((calendar) => {
          if (!controller.signal.aborted) setTitles(indexBangumiTitles(calendar));
        }).catch((cause) => reportAppError(cause, '补充番剧中文名称', { level: 'warn' }));
      }
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { controller.abort(); clearTimeout(timer); };
  }, [request, setting]);

  return { schedule, titles, loading, error, reload: () => setRequest((value) => value + 1) };
}
