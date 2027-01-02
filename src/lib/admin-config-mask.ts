import type {
  AdminConfig,
  EmbySourceConfig,
  OpenListExtraSource,
} from './admin.types';

export const SECRET_MASK = '******';

export function isMaskedSecret(value: unknown): boolean {
  return value === SECRET_MASK;
}

export function maskSecretValue(val: string): string;
export function maskSecretValue(val?: string): string | undefined;
export function maskSecretValue(val?: string): string | undefined {
  if (typeof val !== 'string' || val.length === 0) {
    return val;
  }
  return SECRET_MASK;
}

export function restoreSecretValue(
  incoming: string | undefined,
  existing: string | undefined
): string | undefined {
  if (incoming === SECRET_MASK) {
    return existing;
  }
  return incoming;
}

function restoreRequiredSecretValue(
  incoming: string,
  existing: string | undefined
): string {
  if (incoming === SECRET_MASK) {
    return existing ?? '';
  }
  return incoming;
}

function maskStringProp<T extends object, K extends keyof T>(
  target: T,
  key: K
): void {
  const value = target[key];
  if (typeof value === 'string' && value.length > 0) {
    target[key] = SECRET_MASK as T[K];
  }
}

const SITE_OPTIONAL_SECRET_KEYS = [
  'TMDBApiKey',
  'PansouPassword',
  'RegistrationInviteCode',
  'TurnstileSecretKey',
  'OIDCClientSecret',
] as const;

const AI_SECRET_KEYS = [
  'OpenAIApiKey',
  'ClaudeApiKey',
  'CustomApiKey',
  'DecisionOpenAIApiKey',
  'DecisionClaudeApiKey',
  'DecisionCustomApiKey',
  'TavilyApiKey',
  'SerperApiKey',
  'SerpApiKey',
] as const;

const EMBY_SECRET_KEYS = [
  'ApiKey',
  'Password',
  'AuthToken',
  'embyAuthorizationHeader',
] as const;

export function restoreSiteSecrets<
  T extends Partial<AdminConfig['SiteConfig']>,
>(patch: T, latestSite?: Partial<AdminConfig['SiteConfig']>): T {
  const next: Partial<AdminConfig['SiteConfig']> = { ...patch };
  if (next.DanmakuApiToken === SECRET_MASK) {
    next.DanmakuApiToken = restoreRequiredSecretValue(
      next.DanmakuApiToken,
      latestSite?.DanmakuApiToken
    );
  }
  for (const key of SITE_OPTIONAL_SECRET_KEYS) {
    if (next[key] === SECRET_MASK) {
      next[key] = restoreSecretValue(next[key], latestSite?.[key]);
    }
  }
  return next as T;
}

export function restoreAISecrets<T extends AdminConfig['AIConfig']>(
  incoming: T,
  latest?: AdminConfig['AIConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['AIConfig']> = { ...incoming };
  for (const key of AI_SECRET_KEYS) {
    if (next[key] === SECRET_MASK) {
      next[key] = restoreSecretValue(next[key], latest?.[key]);
    }
  }
  return next as T;
}

export function restoreEmailSecrets<T extends AdminConfig['EmailConfig']>(
  incoming: T,
  latest?: AdminConfig['EmailConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['EmailConfig']> = { ...incoming };
  if (next.smtp) {
    next.smtp = {
      ...next.smtp,
      password: restoreRequiredSecretValue(
        next.smtp.password,
        latest?.smtp?.password
      ),
    };
  }
  if (next.resend) {
    next.resend = {
      ...next.resend,
      apiKey: restoreRequiredSecretValue(
        next.resend.apiKey,
        latest?.resend?.apiKey
      ),
    };
  }
  return next as T;
}

export function restoreTelegramSecrets<
  T extends AdminConfig['TelegramConfig'],
>(incoming: T, latest?: AdminConfig['TelegramConfig']): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['TelegramConfig']> = { ...incoming };
  if (next.botToken === SECRET_MASK) {
    next.botToken = restoreSecretValue(next.botToken, latest?.botToken);
  }
  if (next.webhookSecret === SECRET_MASK) {
    next.webhookSecret = restoreSecretValue(
      next.webhookSecret,
      latest?.webhookSecret
    );
  }
  return next as T;
}

export function restoreNetDiskSecrets<T extends AdminConfig['NetDiskConfig']>(
  incoming: T,
  latest?: AdminConfig['NetDiskConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['NetDiskConfig']> = { ...incoming };
  if (next.Quark) {
    next.Quark = { ...next.Quark };
    if (next.Quark.Cookie === SECRET_MASK) {
      next.Quark.Cookie = restoreRequiredSecretValue(
        next.Quark.Cookie,
        latest?.Quark?.Cookie
      );
    }
  }
  if (next.Mobile) {
    next.Mobile = { ...next.Mobile };
    if (next.Mobile.Authorization === SECRET_MASK) {
      next.Mobile.Authorization = restoreRequiredSecretValue(
        next.Mobile.Authorization,
        latest?.Mobile?.Authorization
      );
    }
  }
  if (next.Baidu) {
    next.Baidu = { ...next.Baidu };
    if (next.Baidu.Cookie === SECRET_MASK) {
      next.Baidu.Cookie = restoreRequiredSecretValue(
        next.Baidu.Cookie,
        latest?.Baidu?.Cookie
      );
    }
  }
  if (next.Tianyi) {
    next.Tianyi = { ...next.Tianyi };
    if (next.Tianyi.Password === SECRET_MASK) {
      next.Tianyi.Password = restoreRequiredSecretValue(
        next.Tianyi.Password,
        latest?.Tianyi?.Password
      );
    }
  }
  if (next.Pan123) {
    next.Pan123 = { ...next.Pan123 };
    if (next.Pan123.Password === SECRET_MASK) {
      next.Pan123.Password = restoreRequiredSecretValue(
        next.Pan123.Password,
        latest?.Pan123?.Password
      );
    }
  }
  if (next.UC) {
    next.UC = { ...next.UC };
    if (next.UC.Cookie === SECRET_MASK) {
      next.UC.Cookie = restoreRequiredSecretValue(
        next.UC.Cookie,
        latest?.UC?.Cookie
      );
    }
    if (next.UC.Token === SECRET_MASK) {
      next.UC.Token = restoreSecretValue(next.UC.Token, latest?.UC?.Token);
    }
  }
  if (next.Pan115) {
    next.Pan115 = { ...next.Pan115 };
    if (next.Pan115.Cookie === SECRET_MASK) {
      next.Pan115.Cookie = restoreRequiredSecretValue(
        next.Pan115.Cookie,
        latest?.Pan115?.Cookie
      );
    }
  }
  return next as T;
}

export function restoreOpenListSecrets<
  T extends AdminConfig['OpenListConfig'],
>(incoming: T, latest?: AdminConfig['OpenListConfig']): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['OpenListConfig']> = { ...incoming };
  if (next.Password === SECRET_MASK) {
    next.Password = restoreRequiredSecretValue(next.Password, latest?.Password);
  }
  if (Array.isArray(next.ExtraSources)) {
    const exactMap = new Map<string, OpenListExtraSource>();
    const trimmedMap = new Map<string, OpenListExtraSource>();
    for (const item of latest?.ExtraSources ?? []) {
      exactMap.set(item.name, item);
      trimmedMap.set(item.name.trim(), item);
    }
    next.ExtraSources = next.ExtraSources.map((source) => {
      const matched =
        exactMap.get(source.name) ?? trimmedMap.get(source.name.trim());
      if (source.password === SECRET_MASK) {
        return {
          ...source,
          password: restoreRequiredSecretValue(
            source.password,
            matched?.password
          ),
        };
      }
      return { ...source };
    });
  }
  return next as T;
}

export function restoreEmbySecrets<T extends AdminConfig['EmbyConfig']>(
  incoming: T,
  latest?: AdminConfig['EmbyConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['EmbyConfig']> = { ...incoming };
  for (const key of EMBY_SECRET_KEYS) {
    if (next[key] === SECRET_MASK) {
      next[key] = restoreSecretValue(next[key], latest?.[key]);
    }
  }
  if (Array.isArray(next.Sources)) {
    const latestMap = new Map<string, EmbySourceConfig>();
    for (const item of latest?.Sources ?? []) {
      latestMap.set(item.key, item);
    }
    next.Sources = next.Sources.map((source) => {
      const matched = latestMap.get(source.key);
      const restored: EmbySourceConfig = { ...source };
      for (const key of EMBY_SECRET_KEYS) {
        if (restored[key] === SECRET_MASK) {
          restored[key] = restoreSecretValue(restored[key], matched?.[key]);
        }
      }
      return restored;
    });
  }
  return next as T;
}

export function restoreXiaoyaSecrets<T extends AdminConfig['XiaoyaConfig']>(
  incoming: T,
  latest?: AdminConfig['XiaoyaConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['XiaoyaConfig']> = { ...incoming };
  if (next.Token === SECRET_MASK) {
    next.Token = restoreSecretValue(next.Token, latest?.Token);
  }
  if (next.Password === SECRET_MASK) {
    next.Password = restoreSecretValue(next.Password, latest?.Password);
  }
  return next as T;
}

export function restoreSuwayomiSecrets<
  T extends AdminConfig['SuwayomiConfig'],
>(incoming: T, latest?: AdminConfig['SuwayomiConfig']): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['SuwayomiConfig']> = { ...incoming };
  if (next.Password === SECRET_MASK) {
    next.Password = restoreSecretValue(next.Password, latest?.Password);
  }
  return next as T;
}

export function restoreOPDSSecrets<T extends AdminConfig['OPDSConfig']>(
  incoming: T,
  latest?: AdminConfig['OPDSConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['OPDSConfig']> = { ...incoming };
  if (Array.isArray(next.Sources)) {
    const latestMap = new Map(
      (latest?.Sources ?? []).map((item) => [item.id, item] as const)
    );
    next.Sources = next.Sources.map((source) => {
      const matched = latestMap.get(source.id);
      const restored = { ...source };
      if (restored.password === SECRET_MASK) {
        restored.password = restoreSecretValue(
          restored.password,
          matched?.password
        );
      }
      if (restored.headerValue === SECRET_MASK) {
        restored.headerValue = restoreSecretValue(
          restored.headerValue,
          matched?.headerValue
        );
      }
      return restored;
    });
  }
  return next as T;
}

export function restoreMusicSecrets<T extends AdminConfig['MusicConfig']>(
  incoming: T,
  latest?: AdminConfig['MusicConfig']
): T {
  if (!incoming) return incoming;
  const next: NonNullable<AdminConfig['MusicConfig']> = { ...incoming };
  if (next.Token === SECRET_MASK) {
    next.Token = restoreSecretValue(next.Token, latest?.Token);
  }
  return next as T;
}

export function maskAdminConfig(config: AdminConfig): AdminConfig {
  const cloned = structuredClone(config);

  // 1. SiteConfig
  if (cloned.SiteConfig) {
    maskStringProp(cloned.SiteConfig, 'DanmakuApiToken');
    for (const key of SITE_OPTIONAL_SECRET_KEYS) {
      maskStringProp(cloned.SiteConfig, key);
    }
  }

  // 2. AIConfig
  if (cloned.AIConfig) {
    for (const key of AI_SECRET_KEYS) {
      maskStringProp(cloned.AIConfig, key);
    }
  }

  // 3. EmailConfig
  if (cloned.EmailConfig) {
    if (cloned.EmailConfig.smtp) {
      maskStringProp(cloned.EmailConfig.smtp, 'password');
    }
    if (cloned.EmailConfig.resend) {
      maskStringProp(cloned.EmailConfig.resend, 'apiKey');
    }
  }

  // 4. TelegramConfig
  if (cloned.TelegramConfig) {
    maskStringProp(cloned.TelegramConfig, 'botToken');
    maskStringProp(cloned.TelegramConfig, 'webhookSecret');
  }

  // 5. NetDiskConfig
  if (cloned.NetDiskConfig) {
    if (cloned.NetDiskConfig.Quark) {
      maskStringProp(cloned.NetDiskConfig.Quark, 'Cookie');
    }
    if (cloned.NetDiskConfig.Mobile) {
      maskStringProp(cloned.NetDiskConfig.Mobile, 'Authorization');
    }
    if (cloned.NetDiskConfig.Baidu) {
      maskStringProp(cloned.NetDiskConfig.Baidu, 'Cookie');
    }
    if (cloned.NetDiskConfig.Tianyi) {
      maskStringProp(cloned.NetDiskConfig.Tianyi, 'Password');
    }
    if (cloned.NetDiskConfig.Pan123) {
      maskStringProp(cloned.NetDiskConfig.Pan123, 'Password');
    }
    if (cloned.NetDiskConfig.UC) {
      maskStringProp(cloned.NetDiskConfig.UC, 'Cookie');
      maskStringProp(cloned.NetDiskConfig.UC, 'Token');
    }
    if (cloned.NetDiskConfig.Pan115) {
      maskStringProp(cloned.NetDiskConfig.Pan115, 'Cookie');
    }
  }

  // 6. OpenListConfig
  if (cloned.OpenListConfig) {
    maskStringProp(cloned.OpenListConfig, 'Password');
    if (Array.isArray(cloned.OpenListConfig.ExtraSources)) {
      for (const source of cloned.OpenListConfig.ExtraSources) {
        maskStringProp(source, 'password');
      }
    }
  }

  // 7. EmbyConfig
  if (cloned.EmbyConfig) {
    for (const key of EMBY_SECRET_KEYS) {
      maskStringProp(cloned.EmbyConfig, key);
    }
    if (Array.isArray(cloned.EmbyConfig.Sources)) {
      for (const source of cloned.EmbyConfig.Sources) {
        for (const key of EMBY_SECRET_KEYS) {
          maskStringProp(source, key);
        }
      }
    }
  }

  // 8. XiaoyaConfig
  if (cloned.XiaoyaConfig) {
    maskStringProp(cloned.XiaoyaConfig, 'Token');
    maskStringProp(cloned.XiaoyaConfig, 'Password');
  }

  // 9. SuwayomiConfig
  if (cloned.SuwayomiConfig) {
    maskStringProp(cloned.SuwayomiConfig, 'Password');
  }

  // 10. OPDSConfig
  if (cloned.OPDSConfig && Array.isArray(cloned.OPDSConfig.Sources)) {
    for (const source of cloned.OPDSConfig.Sources) {
      maskStringProp(source, 'password');
      maskStringProp(source, 'headerValue');
    }
  }

  // 11. MusicConfig
  if (cloned.MusicConfig) {
    maskStringProp(cloned.MusicConfig, 'Token');
  }

  return cloned;
}

export function restoreMaskedAdminConfig(
  incoming: AdminConfig,
  latest: AdminConfig
): AdminConfig {
  const cloned = structuredClone(incoming);

  if (cloned.SiteConfig) {
    cloned.SiteConfig = restoreSiteSecrets(cloned.SiteConfig, latest.SiteConfig);
  }
  if (cloned.AIConfig) {
    cloned.AIConfig = restoreAISecrets(cloned.AIConfig, latest.AIConfig);
  }
  if (cloned.EmailConfig) {
    cloned.EmailConfig = restoreEmailSecrets(
      cloned.EmailConfig,
      latest.EmailConfig
    );
  }
  if (cloned.TelegramConfig) {
    cloned.TelegramConfig = restoreTelegramSecrets(
      cloned.TelegramConfig,
      latest.TelegramConfig
    );
  }
  if (cloned.NetDiskConfig) {
    cloned.NetDiskConfig = restoreNetDiskSecrets(
      cloned.NetDiskConfig,
      latest.NetDiskConfig
    );
  }
  if (cloned.OpenListConfig) {
    cloned.OpenListConfig = restoreOpenListSecrets(
      cloned.OpenListConfig,
      latest.OpenListConfig
    );
  }
  if (cloned.EmbyConfig) {
    cloned.EmbyConfig = restoreEmbySecrets(
      cloned.EmbyConfig,
      latest.EmbyConfig
    );
  }
  if (cloned.XiaoyaConfig) {
    cloned.XiaoyaConfig = restoreXiaoyaSecrets(
      cloned.XiaoyaConfig,
      latest.XiaoyaConfig
    );
  }
  if (cloned.SuwayomiConfig) {
    cloned.SuwayomiConfig = restoreSuwayomiSecrets(
      cloned.SuwayomiConfig,
      latest.SuwayomiConfig
    );
  }
  if (cloned.OPDSConfig) {
    cloned.OPDSConfig = restoreOPDSSecrets(
      cloned.OPDSConfig,
      latest.OPDSConfig
    );
  }
  if (cloned.MusicConfig) {
    cloned.MusicConfig = restoreMusicSecrets(
      cloned.MusicConfig,
      latest.MusicConfig
    );
  }

  return cloned;
}
