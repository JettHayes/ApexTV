import { prepareRestore } from './admin-restore';

function fixture() {
  return {
    adminConfig: {
      SiteConfig: {},
      UserConfig: { Users: [{ username: 'a', role: 'admin' }] },
    },
    userData: { a: { passwordV2: 'fixture' } },
  };
}

it('旧备份使用配置中的用户信息，同名账号优先使用新版数据', () => {
  const data = fixture();
  expect(prepareRestore({ data }).get('a')?.role).toBe('admin');
  const usersV2 = [{ username: 'a', role: 'user' }];
  expect(prepareRestore({ data: { ...data, usersV2 } }).get('a')?.role).toBe(
    'user'
  );
});

it('恢复前拒绝缺少数据、凭据或用户重复的备份', () => {
  const data = fixture();
  const user = { username: 'a' };
  expect(() => prepareRestore({ data: { ...data, userData: {} } })).toThrow();
  expect(() =>
    prepareRestore({ data: { ...data, userData: { a: {} } } })
  ).toThrow();
  expect(() =>
    prepareRestore({ data: { ...data, usersV2: [user, user] } })
  ).toThrow();
  expect(() =>
    prepareRestore({ data: { ...data, usersV2: [{ username: 'missing' }] } })
  ).toThrow();
});

it('拒绝未来主版本和畸形阅读记录', () => {
  const data = fixture();
  expect(() => prepareRestore({ data, serverVersion: '99.0.0' })).toThrow();
  const userData = { a: { ...data.userData.a, mangaData: { shelf: [1] } } };
  expect(() => prepareRestore({ data: { ...data, userData } })).toThrow();
});
