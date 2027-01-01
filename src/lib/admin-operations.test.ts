import {
  applyOperatorChanges,
  operatorConfig,
  operatorPages,
} from './admin-access';
import { adminConfigVersion } from './admin-config-version';
import { migrateLegacyUsers } from './admin-user-migration';
import type { AdminConfig } from './admin.types';
import { planSubscription } from './subscription-merge';

function fixture() {
  return {
    ConfigFile: 'private',
    ConfigSubscribtion: { URL: 'private', LastCheck: '', AutoUpdate: false },
    SiteConfig: {
      SiteName: 'A',
      TMDBApiKey: 'private',
      EnableMovieRequest: true,
    },
    UserConfig: { Users: [] },
    CustomCategories: [],
    SourceConfig: [
      {
        key: 'a',
        name: '本地',
        api: '/old',
        from: 'custom',
        disabled: true,
        weight: 65,
      },
    ],
    LiveConfig: [{ key: 'tv', name: '电视', url: '/live', from: 'custom' }],
    TelegramConfig: { botToken: 'private' },
  } as unknown as AdminConfig;
}

it('运营配置隐藏敏感项并隔离整份保存请求', () => {
  const full = fixture();
  const visible = operatorConfig(full);
  expect(JSON.stringify(visible).includes('private')).toBe(false);
  expect(operatorPages.size).toBe(10);
  expect(operatorPages.has('dataMigration')).toBe(false);
  visible.SiteConfig.EnableMovieRequest = false;
  visible.SiteConfig.MovieRequestCooldown = 0;
  expect(
    applyOperatorChanges(
      full,
      JSON.parse(JSON.stringify(visible)),
      adminConfigVersion
    )
  ).toBe(true);
  expect(full.SiteConfig.EnableMovieRequest).toBe(false);
  expect(full.SiteConfig.TMDBApiKey).toBe('private');
  visible.SiteConfig.TMDBApiKey = 'changed';
  expect(applyOperatorChanges(full, visible, adminConfigVersion)).toBe(false);
});

it('订阅保护手动源并允许按字段覆盖或恢复跟随', () => {
  const cfg = fixture();
  const text = JSON.stringify({
    api_site: { a: { name: '远程', api: '/new' } },
    lives: { tv: { name: '电视', url: '/live' } },
  });
  const preview = planSubscription(cfg, text);
  expect(preview.patch.SourceConfig[0].name).toBe('本地');
  expect(preview.patch.LiveConfig[0].from).toBe('config');
  const choice = planSubscription(cfg, text, { 'video:a': ['name'] });
  expect(choice.patch.SourceConfig[0]).toMatchObject({
    name: '本地',
    api: '/new',
    disabled: true,
    weight: 65,
  });
  Object.assign(cfg, choice.patch);
  cfg.ConfigSubscribtion.LocalRules = choice.rules;
  expect(planSubscription(cfg, text).patch.SourceConfig[0].name).toBe('本地');
  expect(
    planSubscription(cfg, text, { 'video:a': [] }).patch.SourceConfig[0].name
  ).toBe('远程');
  expect(planSubscription(cfg, '{}').patch.LiveConfig[0].from).toBe('custom');
  expect(() => planSubscription(cfg, '{"lives":{"bad":{}}}')).toThrow();
});

it('只清理核验成功的旧账号，凭据缺失、冲突和并发修改可以重试', async () => {
  const cfg = fixture();
  const names = ['ready', 'missing', 'conflict', 'changed'].map(
    (name) => 'test-' + name
  );
  cfg.UserConfig.Users = names.map((username) => ({ username, role: 'user' }));
  const latest = structuredClone(cfg);
  latest.UserConfig.Users[3].tags = ['local'];
  const accounts = new Set([names[2]]);
  const result = await migrateLegacyUsers(
    cfg,
    {
      getUserInfoV2: async (name) =>
        accounts.has(name)
          ? { role: 'user' as const, banned: false, created_at: 1 }
          : null,
      verifyUserV2: async () => false,
      checkUserExistV2: async (name) => accounts.has(name),
      createUserV2: async (name) => {
        accounts.add(name);
      },
      getUserByOidcSub: async () => null,
      updateUserInfoV2: async () => {},
      updateAdminConfig: async (update) => {
        update(latest);
        return latest;
      },
    },
    async (name) => (name === names[1] ? null : 'fixture')
  );
  expect(result.failures.length).toBe(2);
  expect(latest.UserConfig.Users.map((u) => u.username)).toEqual(
    names.slice(1)
  );
  expect(accounts.has(names[1])).toBe(false);
});
