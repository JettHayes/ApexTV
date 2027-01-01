import { CURRENT_VERSION } from './version';

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireValid(test: unknown, message: string): asserts test {
  if (!test) throw new Error(message);
}

function rows(value: unknown): Row[] {
  requireValid(Array.isArray(value) && value.every(isRow), '备份列表格式错误');
  return value;
}

function records(value: unknown): Row {
  requireValid(
    isRow(value) && Object.values(value).every(isRow),
    '备份记录格式错误'
  );
  return value;
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validatePersonalData(user: Row) {
  requireValid(
    text(user.passwordV2),
    '备份缺少用户凭据，请在原站完成迁移后重新导出'
  );
  for (const key of ['playRecords', 'favorites', 'skipConfigs']) {
    if (user[key] === undefined) continue;
    const values = records(user[key]);
    if (key === 'skipConfigs') {
      requireValid(
        Object.keys(values).every(
          (id) => id.indexOf('+') > 0 && !id.endsWith('+')
        ),
        '片头片尾记录格式错误'
      );
    }
  }
  if (user.searchHistory !== undefined) {
    requireValid(
      Array.isArray(user.searchHistory) &&
        user.searchHistory.every((item) => typeof item === 'string'),
      '搜索历史格式错误'
    );
  }
  if (user.musicV2History !== undefined) rows(user.musicV2History);
  if (user.musicV2Playlists !== undefined) {
    for (const list of rows(user.musicV2Playlists)) {
      requireValid(text(list.id) && text(list.name), '歌单缺少标识或名称');
      if (list.songs !== undefined) rows(list.songs);
    }
  }
  for (const key of ['mangaData', 'bookData']) {
    const library = user[key];
    if (library === undefined) continue;
    requireValid(isRow(library), '阅读备份格式错误');
    for (const field of ['shelf', 'readRecords']) {
      if (library[field] !== undefined) records(library[field]);
    }
  }
}

// 旧版备份允许缺少版本或 usersV2，但不能因导出遗漏用户而静默清空账号。
export function prepareRestore(backup: unknown) {
  requireValid(isRow(backup) && isRow(backup.data), '备份文件格式无效');
  const { serverVersion, timestamp, data } = backup;
  if (serverVersion !== undefined) {
    requireValid(text(serverVersion), '备份版本格式错误');
    const version = /^v?(\d+)\.\d+\.\d+(?:[-+].*)?$/.exec(serverVersion);
    if (version && version[1].length < 4) {
      requireValid(
        Number(version[1]) <= Number(CURRENT_VERSION.split('.')[0]),
        '备份来自更高主版本，请升级站点后再恢复'
      );
    }
  }
  if (timestamp !== undefined) {
    requireValid(
      text(timestamp) && Number.isFinite(Date.parse(timestamp)),
      '备份时间无效'
    );
  }
  const config = data.adminConfig;
  requireValid(
    isRow(config) && isRow(config.SiteConfig) && isRow(config.UserConfig),
    '备份缺少站点或用户配置'
  );
  for (const field of [
    'SourceConfig',
    'LiveConfig',
    'WebLiveConfig',
    'CustomCategories',
  ]) {
    if (config[field] !== undefined) rows(config[field]);
  }
  const userData = records(data.userData);
  const names = Object.keys(userData);
  requireValid(names.length && names.every(text), '备份缺少可恢复的用户数据');
  for (const name of names) validatePersonalData(userData[name] as Row);

  const users = new Map<string, Row>();
  for (const source of [config.UserConfig.Users, data.usersV2]) {
    if (source === undefined) continue;
    const seen = new Set<string>();
    for (const user of rows(source)) {
      const name = user.username;
      requireValid(text(name) && !seen.has(name), '用户列表存在重复或无效账号');
      requireValid(
        Object.prototype.hasOwnProperty.call(userData, name),
        '备份中部分账号缺少对应数据，请重新完整导出'
      );
      requireValid(
        user.role === undefined ||
          (text(user.role) && ['owner', 'admin', 'user'].includes(user.role)),
        '用户角色无效'
      );
      requireValid(
        user.banned === undefined || typeof user.banned === 'boolean',
        '用户状态无效'
      );
      for (const key of ['enabledApis', 'tags']) {
        const list = user[key];
        requireValid(
          list == null || (Array.isArray(list) && list.every(text)),
          '用户分组或权限格式错误'
        );
      }
      if (user.created_at != null) {
        requireValid(
          Number.isSafeInteger(Number(user.created_at)) &&
            Number(user.created_at) >= 0,
          '用户创建时间无效'
        );
      }
      seen.add(name);
      users.set(name, user);
    }
  }
  const subjects = new Set<string>();
  for (const user of users.values()) {
    if (!user.oidcSub) continue;
    requireValid(
      text(user.oidcSub) && !subjects.has(user.oidcSub),
      '第三方登录账号重复或无效'
    );
    subjects.add(user.oidcSub);
  }
  return users;
}
