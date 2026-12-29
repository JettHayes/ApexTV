'use client';

import { ChevronDown, Info, SlidersHorizontal } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';

import { F1_TRANSITIONS } from '@/lib/motion';
import type { WebLiveVariant } from '@/lib/web-live';
import { chooseVariant, formatName, qualityDisplayName, qualityName, qualityOptions, variantFormat } from '@/lib/web-live-variants';

import { ApexButton } from '@/components/ui/ApexButton';

export default function WebLivePlaybackControls({ variants, selected, notice, expanded, onExpand, onSelect }: {
  variants: WebLiveVariant[];
  selected: WebLiveVariant;
  notice: string;
  expanded: boolean;
  onExpand: () => void;
  onSelect: (item: WebLiveVariant | undefined, notice?: string) => void;
}) {
  const qualities = qualityOptions(variants);
  const matchingQuality = variants.filter(item => qualityName(item) === qualityName(selected));
  const matchingFormat = matchingQuality.filter(item => variantFormat(item) === variantFormat(selected));
  const routes = Array.from(new Set(matchingFormat.map(item => item.cdn || '')));
  const formats = Array.from(new Set(matchingQuality.map(variantFormat)));
  const routeIndex = routes.indexOf(selected.cdn || '');
  return <section className='ptv-live-settings f1-broadcast-console ptv-bili-console' aria-label='直播画质与线路'>
    <div id='network-playback-controls' className='f1-broadcast-console-heading'>
      <h2>播放设置</h2><span>{selected.type.toUpperCase()} · {formats.length === 1 ? '当前仅此格式' : '访客播放'}</span>
    </div>
    <div className='ptv-live-controls'>
      <div className='ptv-live-field'>
        {qualities.length > 1 ? <label>
          <span>清晰度</span>
          <span className='ptv-live-select'>
            <select aria-label='清晰度' value={qualityName(selected)} onChange={event => {
              const next = chooseVariant(variants, event.target.value, selected.cdn, selected.type, selected.format);
              onSelect(next, next && (next.format !== selected.format || next.cdn !== selected.cdn) ? '已选择该画质支持的播放格式和线路。' : '');
            }}>
              {qualities.map(quality => <option key={quality} value={quality}>{qualityDisplayName(variants.find(item => qualityName(item) === quality)!)}</option>)}
            </select><ChevronDown aria-hidden='true' />
          </span>
        </label> : <><span>当前画质</span><div className='ptv-live-readonly'>{qualityDisplayName(selected)}</div></>}
      </div>
      <div className='ptv-live-field ptv-live-field--route'>
        {routes.length > 1 ? <label>
          <span>播放线路</span>
          <span className='ptv-live-select'>
            <select aria-label='播放线路' value={selected.cdn || ''} onChange={event => {
              onSelect(matchingFormat.find(item => (item.cdn || '') === event.target.value), '已按你的选择切换线路；不会自动更换画质或线路。');
            }}>
              {routes.map((route, index) => <option key={route} value={route}>线路 {index + 1}{index === 0 ? ' · 默认' : ' · 备用'}</option>)}
            </select><ChevronDown aria-hidden='true' />
          </span>
        </label> : <><span>当前线路</span><div className='ptv-live-readonly'>线路 1 · {selected.type.toUpperCase()}</div></>}
      </div>
      {formats.length > 1 && (
        <ApexButton
          tone={expanded ? 'primary' : 'surface'}
          size='sm'
          pull={false}
          className='ptv-live-advanced-toggle'
          icon={<SlidersHorizontal aria-hidden='true' />}
          iconPosition='start'
          aria-expanded={expanded}
          aria-controls='web-live-advanced'
          onClick={onExpand}
        >
          <span className='inline-flex items-center gap-1'>
            <span>高级选项</span>
            <ChevronDown aria-hidden='true' className='ptv-live-disclosure-arrow h-3.5 w-3.5' />
          </span>
        </ApexButton>
      )}
    </div>
    <AnimatePresence initial={false}>
      {expanded && formats.length > 1 && (
        <m.div
          key='web-live-advanced'
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1, transition: F1_TRANSITIONS.collapse }}
          exit={{ height: 0, opacity: 0, transition: F1_TRANSITIONS.modalExit }}
          className='overflow-hidden'
        >
          <div id='web-live-advanced' className='ptv-live-advanced'>
            <label className='ptv-live-field ptv-live-field--protocol'>
              <span>播放格式</span>
              <span className='ptv-live-select'>
                <select aria-label='播放格式' value={variantFormat(selected)} onChange={event => {
                  const format = event.target.value as WebLiveVariant['format'];
                  onSelect(chooseVariant(matchingQuality, qualityName(selected), selected.cdn, format === 'flv' ? 'flv' : 'hls', format), '已按你的选择切换播放格式，画质保持不变。');
                }}>
                  {formats.map(format => <option key={format} value={format}>{formatName(format)}</option>)}
                </select><ChevronDown aria-hidden='true' />
              </span>
            </label>
            <p>画质不变时可手动切换格式；部分移动浏览器不支持 FLV。B 站优先 fMP4，其他平台在浏览器支持时优先 FLV。</p>
          </div>
        </m.div>
      )}
    </AnimatePresence>
    {notice && <p className='ptv-live-notice' role='status'><Info aria-hidden='true' />{notice}</p>}
    <details className='ptv-live-help'>
      <summary><Info aria-hidden='true' /><span>画质与播放提示</span><ChevronDown aria-hidden='true' className='ptv-live-disclosure-arrow' /></summary>
      <dl>
        <div><dt>当前画质</dt><dd>{qualities.length === 1 ? '平台当前只返回这一档画质，无法在本站选择更低或更高档位。' : '只列出实际取得播放地址的画质，不代表登录后的全部档位。'}</dd></div>
        <div><dt>播放线路</dt><dd>{routes.length > 1 ? `平台返回了 ${routes.length} 条线路，当前为线路 ${routeIndex + 1}。` : '平台当前只返回一条线路，因此不显示切换菜单。'}本站不会自动换线。</dd></div>
        <div><dt>可用格式</dt><dd>{formats.length === 1 ? `当前画质仅取得 ${selected.type.toUpperCase()} 地址，不展示未取得或未经确认的其他格式。` : '这里只列出已取得的播放地址，可在高级选项中手动切换；格式不代表画质高低。'}</dd></div>
        <div><dt>播放失败</dt><dd>先重试当前线路；仍然失败时手动换线，必要时尝试高级选项中的其他格式。</dd></div>
      </dl>
    </details>
  </section>;
}
