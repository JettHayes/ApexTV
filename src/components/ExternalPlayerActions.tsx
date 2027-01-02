'use client';

import { ChevronDown } from 'lucide-react';

import {
  EXTERNAL_PLAYERS,
  type ExternalPlayerId,
  launchExternalPlayer,
} from '@/lib/external-player';

import { toast as glassToast } from '@/components/liquid-glass/glass-toast';
import { ApexButton } from '@/components/ui/ApexButton';

interface ExternalPlayerActionsProps {
  url: string;
  title: string;
}

export function ExternalPlayerActions({ url, title }: ExternalPlayerActionsProps) {
  function launch(playerId: ExternalPlayerId) {
    const result = launchExternalPlayer(playerId, url, { title });
    const notify = glassToast[result.status];
    notify(result.title, {
      description: result.description,
      duration: result.status === 'error' ? 4200 : result.status === 'info' ? 2600 : 2200,
    });
  }

  return (
    <>
      <span className='f1-ext-player-divider hidden md:inline-block' aria-hidden='true' />

      {/* 手机端(<768px)紧凑外部播放器选择器 */}
      <div className='f1-ext-player-select-wrap md:hidden'>
        <select
          aria-label='选择外部播放器'
          value=''
          onChange={(e) => {
            const playerId = e.target.value as ExternalPlayerId;
            if (!playerId) return;
            launch(playerId);
          }}
        >
          <option value='' disabled>
            外部播放器...
          </option>
          {EXTERNAL_PLAYERS.map((player) => (
            <option key={player.id} value={player.id}>
              {player.name}
            </option>
          ))}
        </select>
        <ChevronDown className='f1-ext-player-select-icon' aria-hidden='true' />
      </div>

      {/* 桌面端与平板平铺播放器按钮 */}
      <div className='hidden md:contents'>
        {EXTERNAL_PLAYERS.map((player) => (
          <ApexButton
            key={player.id}
            tone='surface'
            size='sm'
            pull={false}
            onClick={(e) => {
              e.preventDefault();
              launch(player.id);
            }}
            icon={
              <img
                src={player.icon}
                alt=''
                className='h-3.5 w-3.5 flex-shrink-0'
              />
            }
            iconPosition='start'
            title={`使用 ${player.name} 打开（${player.platformHint}）`}
            aria-label={`使用 ${player.name} 打开`}
          >
            <span className='whitespace-nowrap'>{player.name}</span>
          </ApexButton>
        ))}
      </div>
    </>
  );
}
