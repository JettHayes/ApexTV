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
  subtitle = '个人媒体中心',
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
        <img src='/logo.svg' alt='' width={46} height={46} decoding='async' className='f1-auth-emblem-img' />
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
          想看的，收进片单。
          <br />
          没看完的，接着看。
        </h2>
        <p>
          除了电影和剧集，
          <br />
          这里也能听歌、读书、看直播。
        </p>
      </m.div>
      <ul className='f1-auth-highlights' aria-label='核心体验'>
        <m.li
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: F1_DUR.enter, delay: 0.16, ease: F1_EASE.enter }}
        >
          <Film size={15} aria-hidden='true' />
          <span>多源搜索</span>
        </m.li>
        <m.li
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: F1_DUR.enter, delay: 0.21, ease: F1_EASE.enter }}
        >
          <Tv size={15} aria-hidden='true' />
          <span>继续观看</span>
        </m.li>
        <m.li
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: F1_DUR.enter, delay: 0.26, ease: F1_EASE.enter }}
        >
          <Sparkles size={15} aria-hidden='true' />
          <span>AI 问片</span>
        </m.li>
      </ul>
    </aside>
  );
}
