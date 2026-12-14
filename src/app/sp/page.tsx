import { cookies } from 'next/headers';

import { getConfig } from '@/lib/config';
import { SPECIAL_SOURCE_COOKIE } from '@/lib/special-source.client';

import SpecialSourceToggle, {
  SpecialSourceEntryAction,
} from './SpecialSourceToggle';

export const dynamic = 'force-dynamic';

/**
 * 特殊源入口说明页（/sp）。
 * 开关是本机开关（cookie），任何用户都能自己打开，只对自己这台设备生效。
 */
export default async function SpecialPage() {
  const config = await getConfig();
  const cookieStore = await cookies();
  const enabled = cookieStore.get(SPECIAL_SOURCE_COOKIE)?.value === '1';
  const specialCount = (config.SpecialSourceApis || []).length;

  return (
    <main className='f1-standalone f1-special-page min-h-[100dvh]'>
      <section className='mx-auto flex min-h-[100dvh] w-full max-w-xl items-center px-4 py-10 sm:px-5'>
        <div className='f1-surface w-full p-6 sm:p-8'>
          <h1 className='text-2xl font-semibold tracking-tight text-apex-text'>
            特殊源
          </h1>

          <div className='mt-8 flex items-center justify-between gap-4 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-inner-bg)] p-4'>
            <div className='min-w-0'>
              <div className='text-sm text-apex-muted'>
                本机状态
              </div>
              <div className='mt-1 text-lg font-medium text-apex-text'>
                {enabled ? '已开启' : '已关闭'}
              </div>
              <div className='mt-1 text-xs text-apex-muted'>
                已标记特殊源 {specialCount} 个
              </div>
            </div>

            <SpecialSourceToggle initialEnabled={enabled} />
          </div>

          <p className='mt-4 text-xs leading-5 text-apex-muted'>
            此开关对 TVBox、OrionTV、WebTV 渠道无效，这些渠道始终无法使用特殊源。
          </p>

          <div className='mt-8 flex flex-col gap-3 sm:flex-row'>
            <SpecialSourceEntryAction enabled={enabled} />
          </div>
        </div>
      </section>
    </main>
  );
}
