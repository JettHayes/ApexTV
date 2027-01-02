type EpgProgram = { start: string; end: string; title: string };
export type EpgSchedule = Record<string, EpgProgram[]>;

// 每次请求独立持有状态，允许频道和节目标签分布在不同的数据块。
export function createEpgParser(tvgs: ReadonlySet<string>) {
  const result: EpgSchedule = {};
  // 频道ID映射：数字ID -> 频道名称
  const channelIdMap: { [key: string]: string } = {};
  let currentChannelId = '';
  let currentTvgId = '';
  let currentProgram: EpgProgram | null = null;
  let shouldSkipCurrentProgram = false;

  function parseLines(lines: string[]) {
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      // 解析 <channel> 标签，建立ID映射
      if (trimmedLine.startsWith('<channel id=')) {
        const channelIdMatch = trimmedLine.match(/id="([^"]*)"/);
        currentChannelId = channelIdMatch ? channelIdMatch[1] : '';
      }
      // 解析 <display-name> 标签，获取频道名称
      if (trimmedLine.includes('<display-name') && currentChannelId) {
        const displayNameMatch = trimmedLine.match(
          /<display-name(?:\s+[^>]*)?>(.*?)<\/display-name>/
        );
        if (displayNameMatch) {
          const displayName = displayNameMatch[1];
          channelIdMap[currentChannelId] = displayName;
          currentChannelId = '';
        }
      }
      // 解析 <programme> 标签（注意：不使用 else if，因为可能和 </programme> 在同一行）
      if (trimmedLine.includes('<programme')) {
        // 提取频道ID
        const channelIdMatch = trimmedLine.match(/channel="([^"]*)"/);
        const channelId = channelIdMatch ? channelIdMatch[1] : '';

        // 通过映射获取频道名称，如果映射不存在则直接使用channelId
        // 这样可以同时支持两种格式：
        // 1. channel="1" 需要映射到 "CCTV1"
        // 2. channel="CCTV1" 直接使用
        currentTvgId = channelIdMap[channelId] || channelId;

        // 提取开始时间
        const startMatch = trimmedLine.match(/start="([^"]*)"/);
        const start = startMatch ? startMatch[1] : '';

        // 提取结束时间
        const endMatch = trimmedLine.match(/stop="([^"]*)"/);
        const end = endMatch ? endMatch[1] : '';

        if (currentTvgId && start && end) {
          currentProgram = { start, end, title: '' };
          // 优化：如果当前频道不在我们关注的列表中，标记为跳过
          shouldSkipCurrentProgram = !tvgs.has(currentTvgId);
        }
      }
      // 解析 <title> 标签 - 只有在需要解析当前节目时才处理
      if (
        trimmedLine.includes('<title') &&
        currentProgram &&
        !shouldSkipCurrentProgram
      ) {
        // 处理带有语言属性的title标签，如 <title lang="zh">远方的家2025-60</title>
        const titleMatch = trimmedLine.match(
          /<title(?:\s+[^>]*)?>(.*?)<\/title>/
        );
        if (titleMatch && currentProgram) {
          currentProgram.title = titleMatch[1];

          // 保存节目信息
          if (!result[currentTvgId]) {
            result[currentTvgId] = [];
          }
          result[currentTvgId].push({ ...currentProgram });

          currentProgram = null;
        }
      }
    }
  }

  return { result, parseLines };
}
