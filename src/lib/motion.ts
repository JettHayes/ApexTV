/** 检测用户系统是否开启了「减少动态效果」 */
export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 根据系统减动效偏好返回实际动画时长（开启减动效时归零） */
export const motionDuration = (ms: number): number =>
  prefersReducedMotion() ? 0 : Math.max(0, ms);

/** JS 发起的平滑滚动不受 CSS scroll-behavior 约束，需按系统「减少动态效果」自行降级 */
export const smoothScrollBehavior = (): 'auto' | 'smooth' =>
  prefersReducedMotion() ? 'auto' : 'smooth';
