'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import { Check, Loader2, Palette, Plus, Trash2, Video } from 'lucide-react';

import { useEffect, useRef, useState } from 'react';

import { AdminConfig } from '@/lib/admin.types';

import { readJsonResponse } from '@/lib/app-error';

import {
  getProgressThumbPreset,
  PROGRESS_THUMB_PRESETS,
} from '@/lib/progress-thumb-presets';

import { RacingLoadingGraphic } from '@/components/RacingLoading';
import { ApexButton } from '@/components/ui/ApexButton';

import { isCustomCSSEnabled } from '@/styles/themes';

import { AdminSwitch } from './AdminControls';
import {
  adminBtnTone,
  AlertModal,
  useAlertModal,
  confirmAdminDelete,
  useLoadingState,
} from './AdminShared';

// 当前双主题关键 CSS 变量模板（默认全部注释，取消对应行注释即可按需微调）
const APEX_THEME_CSS_TEMPLATE = `/* Apex TV 主题变量模板（默认全部注释，取消需要修改的行即可生效） */

/* 浅色模式 */
html[data-apextv] {
  /* 底色与文字（RGB 数值格式：R G B） */
  /* --apex-page-rgb: 245 245 247; */
  /* --apex-panel-rgb: 255 255 255; */
  /* --apex-text-rgb: 29 29 31; */
  /* --apex-muted-rgb: 104 104 109; */

  /* 强调色与主按钮 */
  /* --apex-accent-rgb: 0 101 204; */
  /* --apex-action-rgb: 0 113 227; */
  /* --apex-action-hover-rgb: 0 97 204; */

  /* L1 浮层 / L2 容器 / L2-Quiet 高可读玻璃透明度与模糊度 */
  /* --glass-floating-bg: rgb(255 255 255 / 0.72); */
  /* --glass-surface-bg: rgb(255 255 255 / 0.66); */
  /* --glass-quiet-bg: rgb(255 255 255 / 0.78); */
  /* --glass-blur-l1: 22px; */
  /* --glass-blur-l2: 16px; */
  /* --glass-blur-quiet: 14px; */
  /* --glass-saturation: 165%; */

  /* 卡片与主按钮圆角 */
  /* --f1-card-radius: 20px; */
  /* --f1-cta-radius: 999px; */

  /* 自定义壁纸透明度与主题遮罩 */
  /* --wallpaper-home-opacity: 0.24; */
  /* --wallpaper-browse-opacity: 0.16; */
  /* --wallpaper-reading-opacity: 0.12; */
  /* --wallpaper-quiet-opacity: 0.04; */
  /* --wallpaper-overlay-opacity: 0.28; */
}

/* 深色模式 */
html[data-apextv].dark {
  /* 底色与文字（RGB 数值格式：R G B） */
  /* --apex-page-rgb: 17 17 19; */
  /* --apex-panel-rgb: 28 28 34; */
  /* --apex-text-rgb: 245 245 247; */
  /* --apex-muted-rgb: 170 170 180; */

  /* 强调色与主按钮 */
  /* --apex-accent-rgb: 255 117 117; */
  /* --apex-action-rgb: 255 99 99; */
  /* --apex-action-hover-rgb: 255 125 125; */

  /* L1 浮层 / L2 容器 / L2-Quiet 暗毛玻璃与焦点高亮行 */
  /* --glass-floating-bg: rgb(28 28 34 / 0.76); */
  /* --glass-surface-bg: rgb(28 28 34 / 0.68); */
  /* --glass-quiet-bg: rgb(28 28 34 / 0.82); */
  /* --glass-focus-row: rgb(255 255 255 / 0.1); */
  /* --glass-saturation: 155%; */

  /* 卡片与主按钮圆角 */
  /* --f1-card-radius: 16px; */
  /* --f1-cta-radius: 12px; */

  /* 深色页面壁纸微调 */
  /* --wallpaper-browse-opacity: 0.1; */
  /* --wallpaper-reading-opacity: 0.06; */
}`;

// 个性化配置组件
export const ThemeConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [themeSettings, setThemeSettings] = useState({
    enableCustomCSS: false,
    customCSS: '',
    enableCache: true,
    cacheMinutes: 1440, // 默认1天（1440分钟）
    progressThumbType: 'default' as 'default' | 'preset' | 'custom',
    progressThumbPresetId: PROGRESS_THUMB_PRESETS[0].id as string,
    progressThumbCustomUrl: '',
    loadingStyle: 'race-lights' as
      | 'classic'
      | 'grid'
      | 'talisman'
      | 'race-lights'
      | 'race-car',
    rateBadgeStyle: 'flag' as 'default' | 'flag' | 'medal',
  });
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  useEffect(() => () => clearTimeout(reloadTimer.current), []);
  const [loginBackgroundImages, setLoginBackgroundImages] = useState<string[]>([
    '',
  ]);
  const [registerBackgroundImages, setRegisterBackgroundImages] = useState<
    string[]
  >(['']);
  const [homeBackgroundImages, setHomeBackgroundImages] = useState<string[]>([
    '',
  ]);

  useEffect(() => {
    if (config?.ThemeConfig) {
      setThemeSettings({
        enableCustomCSS: isCustomCSSEnabled(config.ThemeConfig),
        customCSS: config.ThemeConfig.customCSS || '',
        enableCache: config.ThemeConfig.enableCache !== false,
        cacheMinutes: config.ThemeConfig.cacheMinutes || 1440,
        progressThumbType: config.ThemeConfig.progressThumbType || 'default',
        progressThumbPresetId: getProgressThumbPreset(
          config.ThemeConfig.progressThumbPresetId
        ).id,
        progressThumbCustomUrl: config.ThemeConfig.progressThumbCustomUrl || '',
        loadingStyle: config.ThemeConfig.loadingStyle || 'race-lights',
        rateBadgeStyle: config.ThemeConfig.rateBadgeStyle || 'flag',
      });

      // 解析页面背景图
      if (config.ThemeConfig.loginBackgroundImage) {
        const urls = config.ThemeConfig.loginBackgroundImage
          .split('\n')
          .map((url) => url.trim())
          .filter((url) => url !== '');
        setLoginBackgroundImages(urls.length > 0 ? urls : ['']);
      } else {
        setLoginBackgroundImages(['']);
      }

      if (config.ThemeConfig.registerBackgroundImage) {
        const urls = config.ThemeConfig.registerBackgroundImage
          .split('\n')
          .map((url) => url.trim())
          .filter((url) => url !== '');
        setRegisterBackgroundImages(urls.length > 0 ? urls : ['']);
      } else {
        setRegisterBackgroundImages(['']);
      }

      if (config.ThemeConfig.homeBackgroundImage) {
        const urls = config.ThemeConfig.homeBackgroundImage
          .split('\n')
          .map((url) => url.trim())
          .filter((url) => url !== '');
        setHomeBackgroundImages(urls.length > 0 ? urls : ['']);
      } else {
        setHomeBackgroundImages(['']);
      }
    }
  }, [config]);

  const handleSave = async () => {
    await withLoading('saveThemeConfig', async () => {
      try {
        // 验证登录背景图URL格式
        const validLoginUrls = loginBackgroundImages
          .map((url) => url.trim())
          .filter((url) => url !== '');

        for (const url of validLoginUrls) {
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showAlert({
              type: 'error',
              title: '格式错误',
              message: `登录界面背景图URL格式错误：${url}\n每个URL必须以http://或https://开头`,
              showConfirm: true,
            });
            return;
          }
        }

        // 验证注册背景图URL格式
        const validRegisterUrls = registerBackgroundImages
          .map((url) => url.trim())
          .filter((url) => url !== '');

        for (const url of validRegisterUrls) {
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showAlert({
              type: 'error',
              title: '格式错误',
              message: `注册界面背景图URL格式错误：${url}\n每个URL必须以http://或https://开头`,
              showConfirm: true,
            });
            return;
          }
        }

        const validHomeUrls = homeBackgroundImages
          .map((url) => url.trim())
          .filter((url) => url !== '');

        for (const url of validHomeUrls) {
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showAlert({
              type: 'error',
              title: '格式错误',
              message: `首页背景图URL格式错误：${url}\n每个URL必须以http://或https://开头`,
              showConfirm: true,
            });
            return;
          }
        }

        const response = await fetch('/api/admin/theme', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...themeSettings,
            loginBackgroundImage: validLoginUrls.join('\n'),
            registerBackgroundImage: validRegisterUrls.join('\n'),
            homeBackgroundImage: validHomeUrls.join('\n'),
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');

        if (!response.ok) {
          throw new Error(data.error || '保存失败');
        }

        await refreshConfig();
        showAlert({
          type: 'success',
          title: '保存成功',
          message: '个性化配置已更新',
          timer: 2000,
        });

        // 刷新页面以应用新主题
        reloadTimer.current = setTimeout(() => {
          if (
            document.querySelector(
              '[data-section="themeConfig"]:not(:has(.admin-pending))'
            )
          )
            window.location.reload();
        }, 1000);
      } catch (error) {
        showAlert({
          type: 'error',
          title: '保存失败',
          message: (error as Error).message,
        });
      }
    });
  };

  const handleInsertThemeCssTemplate = () => {
    const current = themeSettings.customCSS.trim();
    if (current.includes('Apex TV 主题变量模板')) {
      showAlert({
        type: 'warning',
        title: '模板已存在',
        message:
          '输入框内已包含当前主题变量模板，可直接取消对应行的注释进行微调。',
        timer: 2500,
      });
      return;
    }
    setThemeSettings((prev) => ({
      ...prev,
      customCSS: prev.customCSS.trim()
        ? `${prev.customCSS.trimEnd()}\n\n${APEX_THEME_CSS_TEMPLATE}`
        : APEX_THEME_CSS_TEMPLATE,
    }));
  };

  return (
    <div className='apex-admin-fields space-y-6'>
      <div className='rounded-lg border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800 apex-admin-config-group'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
          Apex TV 主题
        </h3>
        <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
          默认跟随系统切换浅色和深色模式，也可以在外观菜单中手动选择。
        </p>
      </div>

      {/* 页面背景图 */}
      <div className='apex-admin-config-group'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
          页面背景图
        </h3>
        <div className='space-y-6'>
          {/* 登录界面背景图 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              登录界面背景图
            </label>
            <div className='space-y-2'>
              {loginBackgroundImages.map((url, index) => (
                <div key={index} className='flex gap-2'>
                  <input
                    type='text'
                    value={url}
                    onChange={(e) => {
                      const newImages = [...loginBackgroundImages];
                      newImages[index] = e.target.value;
                      setLoginBackgroundImages(newImages);
                    }}
                    placeholder='请输入登录界面背景图URL (http:// 或 https://)'
                    className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent font-mono text-sm'
                  />
                  {loginBackgroundImages.length > 1 && (
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      iconOnly
                      pull={false}
                      onClick={() => {
                        confirmAdminDelete(showAlert, hideAlert, {
                          target: '登录页背景图',
                          description: '仅移除此背景图设置，保存配置后生效。',
                          onConfirm: () => {
                            setLoginBackgroundImages((images) =>
                              images.filter((_, i) => i !== index)
                            );
                            window.dispatchEvent(
                              new Event('apex-admin-edited')
                            );
                          },
                        });
                      }}
                      className={`self-center ${adminBtnTone.danger}`}
                      title='删除'
                      aria-label='删除'
                      icon={<Trash2 className='h-4 w-4' aria-hidden='true' />}
                    />
                  )}
                </div>
              ))}
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Plus className='h-4 w-4' aria-hidden='true' />}
                iconPosition='start'
                onClick={() =>
                  setLoginBackgroundImages([...loginBackgroundImages, ''])
                }
              >
                添加URL
              </ApexButton>
            </div>
          </div>

          {/* 注册界面背景图 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              注册界面背景图
            </label>
            <div className='space-y-2'>
              {registerBackgroundImages.map((url, index) => (
                <div key={index} className='flex gap-2'>
                  <input
                    type='text'
                    value={url}
                    onChange={(e) => {
                      const newImages = [...registerBackgroundImages];
                      newImages[index] = e.target.value;
                      setRegisterBackgroundImages(newImages);
                    }}
                    placeholder='请输入注册界面背景图URL (http:// 或 https://)'
                    className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent font-mono text-sm'
                  />
                  {registerBackgroundImages.length > 1 && (
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      iconOnly
                      pull={false}
                      onClick={() => {
                        confirmAdminDelete(showAlert, hideAlert, {
                          target: '注册页背景图',
                          description: '仅移除此背景图设置，保存配置后生效。',
                          onConfirm: () => {
                            setRegisterBackgroundImages((images) =>
                              images.filter((_, i) => i !== index)
                            );
                            window.dispatchEvent(
                              new Event('apex-admin-edited')
                            );
                          },
                        });
                      }}
                      className={`self-center ${adminBtnTone.danger}`}
                      title='删除'
                      aria-label='删除'
                      icon={<Trash2 className='h-4 w-4' aria-hidden='true' />}
                    />
                  )}
                </div>
              ))}
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Plus className='h-4 w-4' aria-hidden='true' />}
                iconPosition='start'
                onClick={() =>
                  setRegisterBackgroundImages([...registerBackgroundImages, ''])
                }
              >
                添加URL
              </ApexButton>
            </div>
          </div>

          {/* 首页背景图 */}
          <div>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              首页背景图
            </label>
            <div className='space-y-2'>
              {homeBackgroundImages.map((url, index) => (
                <div key={index} className='flex gap-2'>
                  <input
                    type='text'
                    value={url}
                    onChange={(e) => {
                      const newImages = [...homeBackgroundImages];
                      newImages[index] = e.target.value;
                      setHomeBackgroundImages(newImages);
                    }}
                    placeholder='请输入首页背景图URL (http:// 或 https://)'
                    className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent font-mono text-sm'
                  />
                  {homeBackgroundImages.length > 1 && (
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      iconOnly
                      pull={false}
                      onClick={() => {
                        confirmAdminDelete(showAlert, hideAlert, {
                          target: '首页背景图',
                          description: '仅移除此背景图设置，保存配置后生效。',
                          onConfirm: () => {
                            setHomeBackgroundImages((images) =>
                              images.filter((_, i) => i !== index)
                            );
                            window.dispatchEvent(
                              new Event('apex-admin-edited')
                            );
                          },
                        });
                      }}
                      className={`self-center ${adminBtnTone.danger}`}
                      title='删除'
                      aria-label='删除'
                      icon={<Trash2 className='h-4 w-4' aria-hidden='true' />}
                    />
                  )}
                </div>
              ))}
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Plus className='h-4 w-4' aria-hidden='true' />}
                iconPosition='start'
                onClick={() =>
                  setHomeBackgroundImages([...homeBackgroundImages, ''])
                }
              >
                添加URL
              </ApexButton>
            </div>
          </div>
        </div>
        <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
          配置登录、注册和首页的背景图链接，留空则使用默认样式。支持配置多张图片，将随机展示其中一张
        </p>
      </div>

      {/* 进度条图标配置 */}
      <div className='apex-admin-config-group'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2'>
          <Palette className='w-5 h-5' />
          进度条图标
        </h3>
        <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
          自定义视频播放器进度条的滑块图标，让播放器更具个性
        </p>

        {/* 图标类型选择 */}
        <div className='space-y-4 mb-6'>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.progressThumbType === 'default'}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbType: 'default',
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>默认圆点</span>
          </label>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.progressThumbType === 'preset'}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbType: 'preset',
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>内置图标</span>
          </label>
          <label className='flex items-center space-x-3 cursor-pointer'>
            <input
              type='radio'
              checked={themeSettings.progressThumbType === 'custom'}
              onChange={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbType: 'custom',
                }))
              }
              className='w-4 h-4 text-blue-600'
            />
            <span className='text-gray-900 dark:text-gray-100'>自定义图标</span>
          </label>
        </div>

        {/* 预制图标选择 */}
        {themeSettings.progressThumbType === 'preset' && (
          <div className='space-y-3 mb-4'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
              选择内置图标
            </label>
            <div className='grid grid-cols-2 md:grid-cols-3 gap-3'>
              {PROGRESS_THUMB_PRESETS.map((thumb) => (
                <button
                  data-admin-edit
                  key={thumb.id}
                  type='button'
                  onClick={() =>
                    setThemeSettings((prev) => ({
                      ...prev,
                      progressThumbPresetId: thumb.id,
                    }))
                  }
                  className={`relative p-4 border-2 rounded-lg transition-all ${
                    themeSettings.progressThumbPresetId === thumb.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
                  }`}
                >
                  <div className='flex flex-col items-center gap-2'>
                    <img
                      src={thumb.url}
                      alt={thumb.name}
                      className='apex-progress-thumb-icon w-12 h-12 object-contain'
                      data-monochrome={thumb.monochrome}
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="48" height="48"%3E%3Crect width="48" height="48" fill="%23ddd"/%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em" fill="%23999"%3E?%3C/text%3E%3C/svg%3E';
                      }}
                    />
                    <span className='text-sm font-medium text-gray-700 dark:text-gray-300 text-center'>
                      {thumb.name}
                    </span>
                    <div
                      className='w-8 h-2 rounded-full'
                      style={{ backgroundColor: 'var(--ptv-action)' }}
                      title='进度条颜色'
                    />
                  </div>
                  {themeSettings.progressThumbPresetId === thumb.id && (
                    <div className='absolute top-2 right-2'>
                      <Check className='w-5 h-5 text-blue-600 dark:text-blue-400' />
                    </div>
                  )}
                </button>
              ))}
            </div>
            <p className='text-xs text-gray-500 dark:text-gray-400'>
              图标来自{' '}
              <a
                href='https://icons8.com/'
                target='_blank'
                rel='noopener noreferrer'
                className='underline underline-offset-2'
              >
                Icons8
              </a>
            </p>
          </div>
        )}

        {/* 自定义图标URL输入 */}
        {themeSettings.progressThumbType === 'custom' && (
          <div className='space-y-3'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
              自定义图标URL
            </label>
            <input
              type='text'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-apex-accent focus:border-apex-accent transition-all duration-200 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400'
              placeholder='例如: https://example.com/icon.png'
              value={themeSettings.progressThumbCustomUrl}
              onChange={(e) =>
                setThemeSettings((prev) => ({
                  ...prev,
                  progressThumbCustomUrl: e.target.value,
                }))
              }
            />
            <p className='text-xs text-gray-500 dark:text-gray-400'>
              支持 PNG、JPG、GIF、WebP 格式，建议尺寸
              32x32px，图片URL必须可公开访问
            </p>
            {themeSettings.progressThumbCustomUrl && (
              <div className='mt-2 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg'>
                <p className='text-xs text-gray-600 dark:text-gray-400 mb-2'>
                  预览：
                </p>
                <img
                  src={themeSettings.progressThumbCustomUrl}
                  alt='自定义图标预览'
                  className='w-12 h-12 object-contain border border-gray-300 dark:border-gray-600 rounded'
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                    const parent = (e.target as HTMLImageElement).parentElement;
                    if (parent && !parent.querySelector('.error-msg')) {
                      const errorMsg = document.createElement('p');
                      errorMsg.className = 'text-xs text-red-500 error-msg';
                      errorMsg.textContent = '图片加载失败，请检查URL是否正确';
                      parent.appendChild(errorMsg);
                    }
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 视频加载动画配置 */}
      <div className='apex-admin-config-group'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2'>
          <Video className='w-5 h-5' />
          视频加载动画
        </h3>
        <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
          选择视频和直播加载时显示的动画。保存后刷新页面即可生效。
        </p>

        <div className='grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-5 gap-3'>
          {(
            [
              {
                id: 'race-lights',
                name: '发车灯',
                desc: '默认',
                preview: (
                  <div className='apex-race-preview'>
                    <RacingLoadingGraphic variant='lights' />
                  </div>
                ),
              },
              {
                id: 'race-car',
                name: '赛车巡航',
                desc: '',
                preview: (
                  <div className='apex-race-preview'>
                    <RacingLoadingGraphic variant='car' />
                  </div>
                ),
              },
              {
                id: 'talisman',
                name: '魔法阵',
                desc: '',
                preview: (
                  <svg
                    viewBox='0 0 100 100'
                    className='w-12 h-12 text-green-500'
                    fill='none'
                    stroke='currentColor'
                  >
                    <circle cx='50' cy='50' r='46' strokeWidth='2' />
                    <circle
                      cx='50'
                      cy='50'
                      r='34'
                      strokeWidth='1.5'
                      strokeDasharray='4 4'
                    />
                    <polygon points='50,10 85,70 15,70' strokeWidth='2' />
                    <polygon points='50,90 15,30 85,30' strokeWidth='2' />
                    <circle cx='50' cy='50' r='6' fill='currentColor' />
                  </svg>
                ),
              },
              {
                id: 'grid',
                name: '方格',
                desc: '',
                preview: (
                  <div className='grid grid-cols-2 gap-1 w-12 h-12'>
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className={`rounded-sm ${
                          i < 2
                            ? 'bg-green-500'
                            : 'bg-gray-300 dark:bg-gray-600'
                        }`}
                      />
                    ))}
                  </div>
                ),
              },
              {
                id: 'classic',
                name: '旧版',
                desc: '',
                preview: <span className='text-4xl leading-none'>📺</span>,
              },
            ] as const
          ).map((opt) => (
            <button
              data-admin-edit
              key={opt.id}
              type='button'
              aria-pressed={themeSettings.loadingStyle === opt.id}
              onClick={() =>
                setThemeSettings((prev) => ({ ...prev, loadingStyle: opt.id }))
              }
              className={`relative p-4 border-2 rounded-lg transition-all ${
                themeSettings.loadingStyle === opt.id
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
              }`}
            >
              <div className='flex flex-col items-center gap-2'>
                <div className='w-12 h-12 flex items-center justify-center'>
                  {opt.preview}
                </div>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300 text-center'>
                  {opt.name}
                  {opt.desc ? `（${opt.desc}）` : ''}
                </span>
              </div>
              {themeSettings.loadingStyle === opt.id && (
                <div className='absolute top-2 right-2'>
                  <Check className='w-5 h-5 text-blue-600 dark:text-blue-400' />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 评分徽章样式配置 */}
      <div className='apex-admin-config-group'>
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2'>
          <Video className='w-5 h-5' />
          评分徽章样式
        </h3>
        <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
          视频卡片右上角评分徽章的款式
        </p>

        <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
          {(
            [
              {
                id: 'default',
                name: '圆点',
                desc: '',
                preview: (
                  <div className='w-9 h-9 rounded-full bg-pink-500 text-white text-xs font-bold flex items-center justify-center shadow-md'>
                    8.5
                  </div>
                ),
              },
              {
                id: 'flag',
                name: '锦旗',
                desc: '默认',
                preview: (
                  <div
                    className='w-8 flex flex-col items-center pt-1 pb-2 text-[var(--ptv-rating-high-ink)] font-extrabold text-sm'
                    style={{
                      background:
                        'linear-gradient(180deg,var(--ptv-rating-high-a),var(--ptv-rating-high-b))',
                      clipPath: 'polygon(0 0,100% 0,100% 100%,50% 84%,0 100%)',
                    }}
                  >
                    <span className='flex gap-[1px] mb-[1px]'>
                      {Array.from({ length: 3 }).map((_, i) => (
                        <svg
                          key={i}
                          viewBox='0 0 24 24'
                          className='w-2 h-2'
                          fill='var(--ptv-rating-high-ink)'
                        >
                          <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                        </svg>
                      ))}
                    </span>
                    8.5
                  </div>
                ),
              },
              {
                id: 'medal',
                name: '勋章',
                desc: '',
                preview: (
                  <div className='flex flex-col items-center'>
                    <div className='relative w-6 h-4 -mb-2'>
                      <i
                        className='absolute left-0 top-0 w-2.5 h-4 -rotate-6 bg-[var(--ptv-rating-high-b)] block'
                        style={{
                          clipPath:
                            'polygon(0 0,100% 0,100% 100%,50% 72%,0 100%)',
                        }}
                      />
                      <i
                        className='absolute right-0 top-0 w-2.5 h-4 rotate-6 bg-[var(--ptv-rating-high-b)] block'
                        style={{
                          clipPath:
                            'polygon(0 0,100% 0,100% 100%,50% 72%,0 100%)',
                        }}
                      />
                    </div>
                    <div
                      className='relative z-10 w-8 h-8 rounded-full flex flex-col items-center justify-center text-[var(--ptv-rating-high-ink)] font-extrabold text-[11px] leading-none border-2 border-white/70'
                      style={{
                        background:
                          'linear-gradient(135deg,var(--ptv-rating-high-a),var(--ptv-rating-high-b))',
                      }}
                    >
                      <span className='flex flex-col items-center -mb-[1px]'>
                        <span className='flex'>
                          <svg
                            viewBox='0 0 24 24'
                            className='w-1.5 h-1.5'
                            fill='var(--ptv-rating-high-ink)'
                          >
                            <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                          </svg>
                        </span>
                        <span className='flex gap-[1px]'>
                          {Array.from({ length: 2 }).map((_, i) => (
                            <svg
                              key={i}
                              viewBox='0 0 24 24'
                              className='w-1.5 h-1.5'
                              fill='var(--ptv-rating-high-ink)'
                            >
                              <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                            </svg>
                          ))}
                        </span>
                      </span>
                      8.5
                    </div>
                  </div>
                ),
              },
            ] as const
          ).map((opt) => (
            <button
              data-admin-edit
              key={opt.id}
              type='button'
              onClick={() =>
                setThemeSettings((prev) => ({
                  ...prev,
                  rateBadgeStyle: opt.id,
                }))
              }
              className={`relative p-4 border-2 rounded-lg transition-all ${
                themeSettings.rateBadgeStyle === opt.id
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                  : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
              }`}
            >
              <div className='flex flex-col items-center gap-2'>
                <div className='w-12 h-12 flex items-center justify-center'>
                  {opt.preview}
                </div>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300 text-center'>
                  {opt.name}
                  {opt.desc ? `（${opt.desc}）` : ''}
                </span>
              </div>
              {themeSettings.rateBadgeStyle === opt.id && (
                <div className='absolute top-2 right-2'>
                  <Check className='w-5 h-5 text-blue-600 dark:text-blue-400' />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      <details className='rounded-lg border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800 apex-admin-config-group'>
        <summary className='cursor-pointer text-lg font-semibold text-gray-900 dark:text-gray-100'>
          自定义样式与缓存
          <span className='ml-3 text-sm font-normal text-gray-600 dark:text-gray-400'>
            自定义 CSS {themeSettings.enableCustomCSS ? '已开启' : '未开启'}
          </span>
        </summary>
        <div className='mt-6 space-y-6'>
          <div>
            <div className='admin-inline'>
              <span>启用自定义 CSS 覆盖</span>
              <AdminSwitch
                label='启用自定义 CSS 覆盖'
                checked={Boolean(themeSettings.enableCustomCSS)}
                onChange={(checked) =>
                  setThemeSettings((prev) => ({
                    ...prev,
                    enableCustomCSS: checked,
                  }))
                }
              />
            </div>
            <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
              在 Apex TV 主题基础上叠加样式。关闭后保留代码，但不应用覆盖。
            </p>
            <div className='mb-2 mt-4 flex flex-wrap items-center justify-between gap-2'>
              <label
                htmlFor='apex-custom-css'
                className='text-sm font-medium text-gray-900 dark:text-gray-100'
              >
                自定义 CSS
              </label>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                data-admin-edit
                onClick={handleInsertThemeCssTemplate}
              >
                插入当前主题变量模板
              </ApexButton>
            </div>
            <textarea
              id='apex-custom-css'
              value={themeSettings.customCSS}
              onChange={(e) =>
                setThemeSettings((prev) => ({
                  ...prev,
                  customCSS: e.target.value,
                }))
              }
              placeholder='在此输入自定义 CSS 代码，或点击右上角「插入当前主题变量模板」查看常用变量…'
              spellCheck={false}
              className='h-96 w-full rounded-lg border border-gray-300 bg-white px-4 py-3 font-mono text-sm text-gray-900 focus:border-transparent focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100'
            />
            <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
              默认保持为空；点击上方按钮可填入全注释变量模板，取消对应行注释即可按需微调深浅底色、强调色、毛玻璃与壁纸透明度。
            </p>
          </div>

          {/* 样式缓存 */}
          <div className='border-t border-gray-200 pt-6 dark:border-gray-700'>
            <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
              样式缓存
            </h3>
            <div className='space-y-4'>
              <div className='admin-inline'>
                <span>启用浏览器缓存</span>
                <AdminSwitch
                  label='启用浏览器缓存'
                  checked={Boolean(themeSettings.enableCache)}
                  onChange={(checked) =>
                    setThemeSettings((prev) => ({
                      ...prev,
                      enableCache: checked,
                    }))
                  }
                />
              </div>

              {themeSettings.enableCache && (
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    CSS 缓存时长（分钟）
                  </label>
                  <input
                    type='number'
                    min='1'
                    max='43200'
                    value={themeSettings.cacheMinutes}
                    onChange={(e) =>
                      setThemeSettings((prev) => ({
                        ...prev,
                        cacheMinutes: parseInt(e.target.value) || 1440,
                      }))
                    }
                    className='w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
                  />
                  <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
                    建议值：60分钟（1小时）、1440分钟（1天）、10080分钟（7天）
                  </p>
                </div>
              )}
            </div>
            <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
              启用后，浏览器会按指定时间缓存自定义 CSS
              文件；保存样式后会更新缓存版本。
            </p>
          </div>
        </div>
      </details>

      {/* 保存按钮 */}
      <div className='apex-admin-action-bar'>
        <ApexButton
          type='button'
          tone='primary'
          size='md'
          pull={false}
          icon={
            isLoading('saveThemeConfig') ? (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            ) : undefined
          }
          iconPosition='start'
          onClick={() => handleSave().catch(() => {})}
          disabled={isLoading('saveThemeConfig')}
        >
          {isLoading('saveThemeConfig') ? '保存中...' : '保存修改'}
        </ApexButton>
      </div>

      {/* 弹窗 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
      />
    </div>
  );
};

// 音乐配置组件（已停用）
// const MusicConfigComponent = (...) => { ... }
