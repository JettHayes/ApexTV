import { createEpgParser } from './epg';

describe('直播节目单解析', () => {
  const lines = [
    '<channel id="1">',
    '<display-name lang="zh">新闻</display-name>',
    '<programme channel="1" start="18" stop="19">',
    '<title lang="zh">晚间新闻</title>',
    '<programme channel="其他" start="18" stop="19"><title>跳过</title>',
    '<programme channel="新闻" start="19" stop="20"><title>访谈</title>',
  ];

  it('整包和分块解析保留相同的频道映射、过滤结果和节目顺序', () => {
    const whole = createEpgParser(new Set(['新闻']));
    const streamed = createEpgParser(new Set(['新闻']));
    whole.parseLines(lines);
    for (const line of lines) streamed.parseLines([line]);
    expect(streamed.result).toEqual(whole.result);
    expect(whole.result).toEqual({
      新闻: [
        { start: '18', end: '19', title: '晚间新闻' },
        { start: '19', end: '20', title: '访谈' },
      ],
    });
  });

  it('不同请求不会共用频道映射或未完成的节目', () => {
    const first = createEpgParser(new Set(['新闻']));
    const second = createEpgParser(new Set(['新闻']));
    first.parseLines(lines.slice(0, 3));
    second.parseLines([lines[3], lines[2], lines[3]]);
    expect(second.result).toEqual({});
    first.parseLines([lines[3]]);
    expect(first.result.新闻).toHaveLength(1);
  });
});
