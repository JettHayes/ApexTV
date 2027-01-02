'use client';

import MusicCollectionDetailPage from '@/components/music/MusicCollectionDetailPage';

export default function MusicSongListDetailPage() {
  return (
    <MusicCollectionDetailPage
      defaultTitle='歌单详情'
      subtitlePrefix='歌单'
      endpointPath='/api/music/v2/discovery/songlist-detail'
      idParamName='id'
      errorContext='获取歌单曲目'
      emptyTitle='这个歌单是空的'
      emptyHint='当前音源无法获取此歌单的曲目，换一个歌单试试。'
      requireSuccessFlag
    />
  );
}
