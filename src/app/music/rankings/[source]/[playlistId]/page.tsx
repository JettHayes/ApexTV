'use client';

import MusicCollectionDetailPage from '@/components/music/MusicCollectionDetailPage';

export default function MusicRankingDetailPage() {
  return (
    <MusicCollectionDetailPage
      defaultTitle='排行榜'
      subtitlePrefix='榜单'
      endpointPath='/api/music/v2/discovery/board-songs'
      idParamName='boardId'
      errorContext='获取榜单曲目'
      emptyTitle='这个榜单是空的'
      emptyHint='当前音源无法获取此榜单的曲目，回榜单页换一个试试。'
    />
  );
}
