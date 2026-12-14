import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import type { Song } from '@/lib/music/types';

import SongList from './SongList';

const mockPlayMusicSong = jest.fn();
const mockAddMusicSongToPlaylist = jest.fn();
const mockPlayMusicLater = jest.fn();

jest.mock('@/lib/music/actions', () => ({
  playMusicSong: (...args: unknown[]) => mockPlayMusicSong(...args),
  addMusicSongToPlaylist: (...args: unknown[]) =>
    mockAddMusicSongToPlaylist(...args),
  playMusicLater: (...args: unknown[]) => mockPlayMusicLater(...args),
}));

jest.mock('@/lib/music/now-playing', () => ({
  songKey: (song: Song) => `${song.platform}:${song.id}`,
  useNowPlaying: () => null,
}));

const sampleSongs: Song[] = [
  {
    id: 'song-1',
    name: '测试单曲一',
    artist: '测试歌手',
    platform: 'wy',
    duration: 215,
  },
];

describe('SongList 键盘与行内动作隔离', () => {
  beforeEach(() => {
    mockPlayMusicSong.mockClear();
    mockAddMusicSongToPlaylist.mockClear();
    mockPlayMusicLater.mockClear();
  });

  it('点击或按键盘操作子按钮不会触发 playMusicSong，且点击主曲目按钮可正常播放', () => {
    const onRemove = jest.fn();
    render(
      <SongList
        songs={sampleSongs}
        extraActions={(song) => (
          <button
            type='button'
            aria-label='移除歌曲'
            onClick={() => onRemove(song)}
          >
            移除
          </button>
        )}
      />
    );

    const addBtn = screen.getByRole('button', { name: /添加.*到歌单/ });
    const laterBtn = screen.getByRole('button', { name: /稍后播放/ });
    const removeBtn = screen.getByRole('button', { name: '移除歌曲' });

    // 验证不存在嵌套 button / role=button
    expect(addBtn.closest('[role="button"]')).toBeNull();
    expect(laterBtn.closest('[role="button"]')).toBeNull();
    expect(removeBtn.closest('[role="button"]')).toBeNull();

    // 键盘 Enter / Space 在子按钮上触发，不应冒泡触发 playMusicSong
    fireEvent.keyDown(addBtn, { key: 'Enter' });
    fireEvent.keyDown(addBtn, { key: ' ' });
    fireEvent.click(addBtn);
    expect(mockAddMusicSongToPlaylist).toHaveBeenCalledTimes(1);
    expect(mockPlayMusicSong).not.toHaveBeenCalled();

    fireEvent.keyDown(laterBtn, { key: 'Enter' });
    fireEvent.click(laterBtn);
    expect(mockPlayMusicLater).toHaveBeenCalledTimes(1);
    expect(mockPlayMusicSong).not.toHaveBeenCalled();

    fireEvent.keyDown(removeBtn, { key: ' ' });
    fireEvent.click(removeBtn);
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(mockPlayMusicSong).not.toHaveBeenCalled();

    // 点击歌曲主体按钮正常触发播放
    const songPlayBtn = screen.getByText('测试单曲一').closest('button');
    expect(songPlayBtn).not.toBeNull();
    fireEvent.click(songPlayBtn as HTMLButtonElement);
    expect(mockPlayMusicSong).toHaveBeenCalledTimes(1);
    expect(mockPlayMusicSong).toHaveBeenCalledWith(sampleSongs[0], 0);
  });
});
