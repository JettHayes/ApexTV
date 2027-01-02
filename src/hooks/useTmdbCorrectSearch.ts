'use client';

import { useCallback, useState } from 'react';

import { readJsonResponse, reportAppError } from '@/lib/app-error';

export interface TMDBResult {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  release_date?: string;
  first_air_date?: string;
  overview: string;
  vote_average: number;
  media_type: 'movie' | 'tv';
}

export interface TMDBSeason {
  id: number;
  name: string;
  season_number: number;
  episode_count: number;
  air_date: string | null;
  poster_path: string | null;
  overview: string;
}

export interface UseTmdbCorrectSearchOptions {
  tvOnly?: boolean;
  emptyMessage?: string;
  useReadJson?: boolean;
  searchErrorLabel?: string;
}

export function useTmdbCorrectSearch({
  tvOnly = false,
  emptyMessage = '未找到匹配的结果',
  useReadJson = false,
  searchErrorLabel = '搜索失败',
}: UseTmdbCorrectSearchOptions = {}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TMDBResult[]>([]);
  const [error, setError] = useState('');
  const [selectedResult, setSelectedResult] = useState<TMDBResult | null>(null);
  const [seasons, setSeasons] = useState<TMDBSeason[]>([]);
  const [loadingSeasons, setLoadingSeasons] = useState(false);
  const [showSeasonSelection, setShowSeasonSelection] = useState(false);

  const resetSearch = useCallback((initialQuery = '') => {
    setSearchQuery(initialQuery);
    setResults([]);
    setError('');
    setSelectedResult(null);
    setSeasons([]);
    setShowSeasonSelection(false);
  }, []);

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) {
      setError('请输入搜索关键词');
      return;
    }

    setSearching(true);
    setError('');
    setResults([]);
    setShowSeasonSelection(false);
    setSelectedResult(null);

    try {
      const response = await fetch(
        `/api/tmdb/search?query=${encodeURIComponent(searchQuery)}`
      );
      if (!response.ok) {
        throw new Error('搜索失败');
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = useReadJson
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? await readJsonResponse<any>(response, '内容操作')
        : await response.json();

      if (data.success && data.results) {
        const list = tvOnly
          ? (data.results as TMDBResult[]).filter((r) => r.media_type === 'tv')
          : (data.results as TMDBResult[]);
        setResults(list);
        if (list.length === 0) {
          setError(emptyMessage);
        }
      } else {
        setError('搜索失败');
      }
    } catch (err) {
      reportAppError(err, searchErrorLabel);
      setError('搜索失败，请重试');
    } finally {
      setSearching(false);
    }
  }, [searchQuery, tvOnly, emptyMessage, useReadJson, searchErrorLabel]);

  const fetchSeasons = useCallback(
    async (tvId: number): Promise<TMDBSeason[]> => {
      setLoadingSeasons(true);
      setError('');
      try {
        const response = await fetch(`/api/tmdb/seasons?tvId=${tvId}`);
        if (!response.ok) {
          throw new Error('获取季度列表失败');
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = useReadJson
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? await readJsonResponse<any>(response, '内容操作')
          : await response.json();

        if (data.success && data.seasons) {
          return data.seasons as TMDBSeason[];
        }
        setError('获取季度列表失败');
        return [];
      } catch (err) {
        reportAppError(err, '获取季度列表失败');
        setError('获取季度列表失败，请重试');
        return [];
      } finally {
        setLoadingSeasons(false);
      }
    },
    [useReadJson]
  );

  return {
    searchQuery,
    setSearchQuery,
    searching,
    results,
    setResults,
    error,
    setError,
    selectedResult,
    setSelectedResult,
    seasons,
    setSeasons,
    loadingSeasons,
    showSeasonSelection,
    setShowSeasonSelection,
    handleSearch,
    fetchSeasons,
    resetSearch,
  };
}
