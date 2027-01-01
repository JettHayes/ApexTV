import {
  isAnnouncementActive,
  normalizeBranding,
  readBranding,
} from './admin-branding';
import {
  pickSiteFields,
  SITE_FIELDS,
  validateAnalytics,
} from './admin-site-settings';
import { isSearchBlocked, scheduleVideoSources } from './video-search-policy';

it('站点分区互不覆盖，保留求片及关闭状态', () => {
  const before = {
    EnableMovieRequest: false,
    MovieRequestCooldown: 300,
    FluidSearch: false,
  };
  const merged = {
    ...before,
    ...pickSiteFields('siteConfig', {
      SiteName: 'A',
      EnableMovieRequest: true,
    }),
    ...pickSiteFields('registrationConfig', {
      EnableRegistration: true,
      MovieRequestCooldown: 0,
    }),
    ...pickSiteFields('customAdFilter', {
      CustomAdFilterCode: '',
      FluidSearch: true,
    }),
  };
  expect(merged).toMatchObject(before);
  expect(pickSiteFields('searchConfig', { FluidSearch: false })).toEqual({
    FluidSearch: false,
  });
  const fields = Object.values(SITE_FIELDS).flat();
  expect(new Set(fields).size).toBe(fields.length);
});

it('保留主页顺序并校验公告生效时间和图片地址', () => {
  const brand = normalizeBranding({
    order: ['ai', 'ranking', 'ai'],
    startsAt: '2026-01-01T00:00:00Z',
    endsAt: '2026-01-02T00:00:00Z',
  });
  expect(readBranding({ logo: '//example.invalid' })).toEqual(
    normalizeBranding()
  );
  expect(readBranding({ banner: false }).hidden).toEqual([]);
  expect(brand.order).toEqual([
    'ai',
    'ranking',
    'history',
    'editorial',
    'gallery',
  ]);
  expect(isAnnouncementActive(brand, Date.parse(brand.startsAt))).toBe(true);
  expect(isAnnouncementActive(brand, Date.parse(brand.endsAt))).toBe(false);
  expect(() => normalizeBranding({ logo: '//example.invalid' })).toThrow();
  expect(() =>
    normalizeBranding({ startsAt: brand.endsAt, endsAt: brand.startsAt })
  ).toThrow();
});

it('拒绝无效参数和嵌套统计脚本', () => {
  expect(() =>
    pickSiteFields('searchConfig', { SearchConcurrency: -1 })
  ).toThrow();
  expect(() =>
    pickSiteFields('playbackConfig', { DefaultPlaybackRate: 8 })
  ).toThrow();
  expect(() =>
    validateAnalytics({
      AnalyticsEnabled: true,
      AnalyticsProvider: 'custom',
      AnalyticsCustomScript: '<script>test</script>',
    })
  ).toThrow();
});

it('屏蔽词和并发限制生效，单个源失败后继续排队', async () => {
  expect(isSearchBlocked('mock Movie', 'movie')).toBe(true);
  let active = 0;
  let peak = 0;
  const results = await Promise.allSettled(
    scheduleVideoSources([1, 2, 3, 4], 2, async (id) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      if (id === 2) throw new Error('fixture');
      return id;
    })
  );
  expect(peak).toBe(2);
  expect(results[1].status).toBe('rejected');
  expect(results[3]).toEqual({ status: 'fulfilled', value: 4 });
});
