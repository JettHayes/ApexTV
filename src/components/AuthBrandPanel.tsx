'use client';

import { Film, Sparkles, Tv } from 'lucide-react';
import * as m from 'motion/react-m';
import Link from 'next/link';

import { F1_DUR, F1_EASE } from '@/lib/motion';

import { useSite } from './SiteProvider';

/** 登录/注册页共享环境悬浮光泡层（纯 CSS 合成器动画，无 JS 帧循环）。 */
export function AuthAmbientStage() {
  return (
    <div className='f1-auth-ambient' aria-hidden='true'>
      <span className='f1-auth-orb f1-auth-orb--1' />
      <span className='f1-auth-orb f1-auth-orb--2' />
      <span className='f1-auth-orb f1-auth-orb--3' />
      <span className='f1-auth-bubble f1-auth-bubble--1' />
      <span className='f1-auth-bubble f1-auth-bubble--2' />
      <span className='f1-auth-bubble f1-auth-bubble--3' />
      <span className='f1-auth-bubble f1-auth-bubble--4' />
      <span className='f1-auth-bubble f1-auth-bubble--5' />
      <span className='f1-auth-bubble f1-auth-bubble--6' />
      <span className='f1-auth-bubble f1-auth-bubble--7' />
    </div>
  );
}

/** 图标与站名一体化锁排：用圆角方徽章收束 logo 比例，解决桌面与移动端图标脱节。 */
export function AuthBrandLockup({
  subtitle = '私人影音空间',
}: {
  subtitle?: string;
}) {
  const { siteName } = useSite();
  return (
    <Link
      href='/'
      prefetch={false}
      aria-label={`${siteName} 首页`}
      className='f1-auth-lockup'
    >
      <span className='f1-auth-emblem' aria-hidden='true'>
        <span className='f1-auth-emblem-mark' />
      </span>
      <span className='f1-auth-wordmark'>
        <span className='f1-auth-wordmark-name'>{siteName}</span>
        <span className='f1-auth-wordmark-sub'>{subtitle}</span>
      </span>
    </Link>
  );
}

/** 只负责账户页品牌展示，认证表单与背景配置仍由原页面管理。 */
export default function AuthBrandPanel() {
  return (
    <aside className='f1-auth-brand' aria-label='Apex TV'>
      <m.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: F1_DUR.enter, delay: 0, ease: F1_EASE.enter }}
      >
        <AuthBrandLockup />
      </m.div>
      <m.div
        className='f1-auth-message'
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: F1_DUR.enter, delay: 0.08, ease: F1_EASE.enter }}
      >
        <span className='f1-auth-marker' aria-hidden='true' />
        <h2>
          每一次打开，
          <br />
          都有值得期待的内容。
        </h2>
        <p>
          从一部电影，到一首歌。
          <br />
          在这里，继续属于你的精彩。
        </p>
      </m.div>
      <ul className='f1-auth-highlights' aria-label='核心体验'>
        <m.li
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: F1_DUR.enter, delay: 0.16, ease: F1_EASE.enter }}
        >
          <Film size={15} aria-hidden='true' />
          <span>多源聚合检索</span>
        </m.li>
        <m.li
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: F1_DUR.enter, delay: 0.21, ease: F1_EASE.enter }}
        >
          <Tv size={15} aria-hidden='true' />
          <span>多端进度同步</span>
        </m.li>
        <m.li
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: F1_DUR.enter, delay: 0.26, ease: F1_EASE.enter }}
        >
          <Sparkles size={15} aria-hidden='true' />
          <span>AI 观影领航</span>
        </m.li>
      </ul>
    </aside>
  );
}
