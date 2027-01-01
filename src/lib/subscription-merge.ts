import type { AdminConfig } from './admin.types';

export type ImportDocument = {
  api_site?: Record<string, { name?: string; api: string; detail?: string }>;
  lives?: Record<
    string,
    { name?: string; url: string; ua?: string; epg?: string }
  >;
  custom_category?: Array<{
    name?: string;
    type: 'movie' | 'tv';
    query: string;
  }>;
  special_source_apis?: string[];
  specialSourceApis?: string[];
};

export function readDocument(text: string): ImportDocument {
  const doc = JSON.parse(text);
  const object = (item: unknown) =>
    item !== null && typeof item === 'object' && !Array.isArray(item);
  if (!object(doc)) throw new Error('配置文件应为 JSON 对象');
  for (const [key, field] of [
    ['api_site', 'api'],
    ['lives', 'url'],
  ]) {
    if (doc[key] === undefined) continue;
    if (!object(doc[key])) throw new Error(key + ' 应为对象');
    for (const [id, item] of Object.entries<any>(doc[key])) {
      if (
        !id.trim() ||
        !object(item) ||
        typeof item[field] !== 'string' ||
        !item[field].trim() ||
        ['detail', 'ua', 'epg'].some(
          (prop) => item[prop] != null && typeof item[prop] !== 'string'
        ) ||
        (item.name !== undefined && typeof item.name !== 'string')
      ) {
        throw new Error(key + ' 包含无效条目，请检查 Key、名称与地址');
      }
    }
  }
  if (
    doc.custom_category !== undefined &&
    (!Array.isArray(doc.custom_category) ||
      doc.custom_category.some(
        (item: any) =>
          !object(item) ||
          !['movie', 'tv'].includes(item.type) ||
          typeof item.query !== 'string' ||
          !item.query.trim() ||
          (item.name !== undefined && typeof item.name !== 'string')
      ))
  ) {
    throw new Error('分类需要有效的类型和搜索关键词');
  }
  for (const key of ['special_source_apis', 'specialSourceApis']) {
    if (
      doc[key] !== undefined &&
      (!Array.isArray(doc[key]) ||
        doc[key].some((item: unknown) => typeof item !== 'string'))
    ) {
      throw new Error(key + ' 应为字符串数组');
    }
  }
  const ids = (doc.custom_category || []).map(
    (item: { type: string; query: string }) => item.type + ':' + item.query
  );
  if (new Set(ids).size !== ids.length)
    throw new Error('分类中有重复的类型与关键词');
  return doc;
}

export type LocalRules = Record<string, string[]>;
export const labels: Record<string, string> = {
  name: '名称',
  api: '接口地址',
  detail: '详情地址',
  url: '直播地址',
  ua: '请求标识',
  epg: '节目单',
};
export type RuleRow = {
  id: string;
  title: string;
  fields: string[];
  changed: string[];
  keep: string[];
  status: string;
};
export function validRules(input: unknown): input is LocalRules {
  return (
    !!input &&
    typeof input === 'object' &&
    !Array.isArray(input) &&
    Object.entries(input).every(
      ([id, fields]) =>
        /^(video|live|category):/.test(id) &&
        Array.isArray(fields) &&
        fields.every(
          (field) =>
            typeof field === 'string' &&
            (field === '*' ||
              Object.prototype.hasOwnProperty.call(labels, field))
        )
    )
  );
}

// 预览、手动保存和定时更新共用同一个合并过程。记录字段名即可，值只存于原条目。
export function planSubscription(
  config: AdminConfig,
  text: string,
  choices: LocalRules = {}
) {
  const draft = readDocument(text);
  const saved = config.ConfigSubscribtion?.LocalRules || {};
  const rules: LocalRules = {};
  const rows: RuleRow[] = [];
  const changes: string[] = [];
  function merge<T extends { name?: string; from: 'custom' | 'config' }>(
    prefix: string,
    title: string,
    current: T[],
    incoming: T[],
    key: (item: T) => string,
    fields: (keyof T & string)[]
  ): T[] {
    const entries = new Map(current.map((item) => [key(item), { ...item }]));
    const keys = new Set(incoming.map(key));
    for (const item of incoming) {
      const id = prefix + ':' + key(item);
      const local = entries.get(key(item));
      const label = title + ' · ' + (item.name || local?.name || '未命名');
      if (!local) {
        entries.set(key(item), item);
        changes.push('新增 ' + label);
        continue;
      }
      const equal = (field: keyof T) =>
        (local[field] ?? '') === (item[field] ?? '');
      const changed = fields.filter((field) => !equal(field));
      const fallback = local.from === 'custom' && changed.length ? ['*'] : [];
      const keep = choices[id] ?? saved[id] ?? fallback;
      const detached = keep.includes('*');
      if (keep.length) rules[id] = keep;
      const status = detached
        ? '已脱离订阅'
        : keep.length
          ? '本地覆盖'
          : '订阅管理';
      rows.push({ id, title: label, fields, changed, keep, status });
      const applied = changed.filter(
        (field) => !detached && !keep.includes(field)
      );
      if (applied.length)
        changes.push(
          '更新 ' + label + ' · ' + applied.map((f) => labels[f]).join('、')
        );
      if (
        JSON.stringify(saved[id] || []) !== JSON.stringify(keep) ||
        (!detached && local.from === 'custom')
      ) {
        changes.push(status + ' · ' + label);
      }
      local.from = detached ? 'custom' : 'config';
      for (const field of applied) local[field] = item[field];
    }
    for (const [id, local] of entries) {
      if (keys.has(id)) continue;
      if (local.from === 'config')
        changes.push(
          '转为手动维护 ' + title + ' · ' + (local.name || '未命名')
        );
      local.from = 'custom';
    }
    return Array.from(entries.values());
  }
  const SourceConfig = merge<AdminConfig['SourceConfig'][number]>(
    'video',
    '视频源',
    config.SourceConfig || [],
    Object.entries(draft.api_site || {}).map(([key, item]) => ({
      key,
      api: item.api,
      detail: item.detail,
      name: item.name || key,
      from: 'config',
      disabled: false,
    })),
    (item) => item.key,
    ['name', 'api', 'detail']
  );
  const LiveConfig = merge<NonNullable<AdminConfig['LiveConfig']>[number]>(
    'live',
    '直播源',
    config.LiveConfig || [],
    Object.entries(draft.lives || {}).map(([key, item]) => ({
      key,
      url: item.url,
      ua: item.ua,
      epg: item.epg,
      name: item.name || key,
      from: 'config',
      channelNumber: 0,
      disabled: false,
    })),
    (item) => item.key,
    ['name', 'url', 'ua', 'epg']
  );
  const CustomCategories = merge<AdminConfig['CustomCategories'][number]>(
    'category',
    '影视分类',
    config.CustomCategories || [],
    (draft.custom_category || []).map((item) => ({
      name: item.name,
      type: item.type,
      query: item.query,
      from: 'config',
      disabled: false,
    })),
    (item) => item.type + ':' + item.query,
    ['name']
  );
  const incomingSpecial = draft.special_source_apis ?? draft.specialSourceApis;
  const sourceKeys = new Set(SourceConfig.map((item) => item.key));
  const SpecialSourceApis = incomingSpecial
    ? [...new Set(incomingSpecial)].filter((key) => sourceKeys.has(key))
    : config.SpecialSourceApis;
  if (
    JSON.stringify(SpecialSourceApis) !==
    JSON.stringify(config.SpecialSourceApis)
  )
    changes.push('更新特殊源列表');
  return {
    rows,
    changes,
    rules,
    patch: { SourceConfig, LiveConfig, CustomCategories, SpecialSourceApis },
  };
}
