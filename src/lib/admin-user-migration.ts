import type { AdminConfig } from './admin.types';
import type { DbManager } from './db';

type LegacyUser = AdminConfig['UserConfig']['Users'][number] & {
  oidcSub?: string;
};
type Store = Pick<
  DbManager,
  | 'getUserInfoV2'
  | 'getUserByOidcSub'
  | 'checkUserExistV2'
  | 'verifyUserV2'
  | 'createUserV2'
  | 'updateUserInfoV2'
  | 'updateAdminConfig'
>;

export function pendingUsers(config: AdminConfig | null) {
  const users: LegacyUser[] = config?.UserConfig?.Users ?? [];
  return users.filter((user) => user.username !== process.env.USERNAME);
}

export async function migrateLegacyUsers(
  config: AdminConfig,
  store: Store,
  readPassword: (username: string) => Promise<string | null>
) {
  const users = pendingUsers(config);
  const confirmed = new Map<string, string>();
  const failures: { username: string; reason: string }[] = [];
  let created = 0;
  const count = new Map<string, number>();
  for (const { username } of users)
    count.set(username, (count.get(username) ?? 0) + 1);
  for (const user of users) {
    const { username, oidcSub } = user;
    const fail = (reason: string) => failures.push({ username, reason });
    if (
      !username?.trim() ||
      count.get(username) !== 1 ||
      !['admin', 'user'].includes(user.role)
    ) {
      fail('账号重复或角色异常，请核对旧记录');
      continue;
    }
    try {
      let info = await store.getUserInfoV2(username);
      if (info && !oidcSub) {
        const previous = await readPassword(username);
        if (!previous || !(await store.verifyUserV2(username, previous))) {
          fail('同名账号无法核对登录凭据，未覆盖新版账号');
          continue;
        }
      }
      if (!info) {
        if (
          (await store.checkUserExistV2(username)) ||
          (oidcSub && (await store.getUserByOidcSub(oidcSub)))
        ) {
          fail('已有同名账号或登录绑定，请人工核对');
          continue;
        }
        const password = oidcSub
          ? crypto.randomUUID()
          : await readPassword(username);
        if (!password) {
          fail('无法验证旧登录凭据，请检查原存储后重试');
          continue;
        }
        await store.createUserV2(
          username,
          password,
          user.role,
          user.tags,
          oidcSub,
          user.enabledApis
        );
        created++;
        if (user.banned)
          await store.updateUserInfoV2(username, { banned: true });
        info = await store.getUserInfoV2(username);
      }
      const same = (a?: string[], b?: string[]) =>
        JSON.stringify([...(a || [])].sort()) ===
        JSON.stringify([...(b || [])].sort());
      if (
        !info ||
        info.role !== user.role ||
        Boolean(info.banned) !== Boolean(user.banned) ||
        (info.oidcSub || '') !== (oidcSub || '') ||
        !same(info.tags, user.tags) ||
        !same(info.enabledApis, user.enabledApis) ||
        (oidcSub && (await store.getUserByOidcSub(oidcSub)) !== username)
      ) {
        fail('新版账号状态或权限不一致，已保留旧记录');
        continue;
      }
      confirmed.set(username, JSON.stringify(user));
    } catch {
      fail('读取或写入未完成，请检查存储后重试');
    }
  }
  if (confirmed.size) {
    await store.updateAdminConfig((latest) => {
      latest.UserConfig.Users = latest.UserConfig.Users.filter(
        (user) => confirmed.get(user.username) !== JSON.stringify(user)
      );
    });
  }
  return { total: users.length, created, verified: confirmed.size, failures };
}
