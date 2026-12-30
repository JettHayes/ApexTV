import type { AdminConfig } from './admin.types';

export interface UpdateStoredAdminConfigOptions {
  parse?: (raw: string) => AdminConfig;
  serialize?: (config: AdminConfig) => string;
}

// Retry a conflicting read/modify/write without overwriting another request's changes.
export async function updateStoredAdminConfig(
  read: () => Promise<string | null>,
  compareAndSet: (expected: string, value: string) => Promise<boolean>,
  update: (config: AdminConfig) => void,
  options?: UpdateStoredAdminConfigOptions
): Promise<AdminConfig> {
  const parse = options?.parse ?? ((raw: string) => JSON.parse(raw) as AdminConfig);
  const serialize = options?.serialize ?? ((config: AdminConfig) => JSON.stringify(config));

  for (let attempt = 0; attempt < 4; attempt++) {
    const original = await read();
    if (!original) throw new Error('配置不存在，请刷新页面');
    const config = parse(original);
    update(config);
    if (await compareAndSet(original, serialize(config))) return config;
  }
  throw new Error('配置正在被其他请求更新，请刷新后重试');
}
