import { parsePlaybackLines, toSourceVideo } from './cms-video';

describe('CMS 播放线路', () => {
  it('按有效分集数选线，标题和地址保持对应', () => {
    const url = '甲$a.m3u8#损坏#乙$b.mp4$$$一$1.m3u8#二$2.m3u8';
    expect(parsePlaybackLines(url)).toEqual({
      episodes: ['1.m3u8', '2.m3u8'],
      titles: ['一', '二'],
    });
  });

  it('同长保留首条线路，忽略多余分隔符', () => {
    expect(parsePlaybackLines('甲$a.m3u8$$$乙$b.m3u8#丙$x$c.m3u8')).toEqual({
      episodes: ['a.m3u8'],
      titles: ['甲'],
    });
    expect(parsePlaybackLines()).toEqual({ episodes: [], titles: [] });
  });

  it('单源列表仅在提供播放来源时解析，并保留非 m3u8 地址', () => {
    const site = { key: 'cms', name: '视频源' };
    const item = {
      vod_id: '9007199254740993',
      vod_name: '影片',
      vod_pic: '',
      vod_play_url: ' 预告 $ clip.mp4 #损坏#正片$film.m3u8',
    };
    expect(toSourceVideo(item, site).episodes).toEqual([]);
    expect(toSourceVideo({ ...item, vod_play_from: '线路' }, site)).toEqual({
      id: item.vod_id,
      title: '影片',
      poster: '',
      year: 'unknown',
      episodes: ['clip.mp4', 'film.m3u8'],
      episodes_titles: ['预告', '正片'],
      source: 'cms',
      source_name: '视频源',
    });
  });
});
