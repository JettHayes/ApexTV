'use client';

import { ApexButton } from '@/components/ui/ApexButton';

import { AdminSwitch } from './AdminControls';

export function OrderToolbar({
  label,
  active,
  changed,
  blocked,
  busy,
  onChange,
  onSave,
}: {
  label: string;
  active: boolean;
  changed: boolean;
  blocked: boolean;
  busy: boolean;
  onChange: (next: boolean) => void;
  onSave: () => void;
}) {
  return (
    <div
      className='apex-live-sortbar'
      data-active={active}
      data-admin-dirty={changed}
    >
      <div className='apex-live-sortbar-main'>
        <AdminSwitch
          label={'调整' + label + '顺序'}
          checked={active}
          onChange={onChange}
          disabled={busy || (!active && blocked)}
        />
        <div>
          <p className='apex-live-sort-label'>调整展示顺序</p>
          <p className='apex-live-sort-help'>
            {active
              ? '拖动手柄调整顺序，也可用空格键选中、方向键移动，再按空格键放下。关闭开关将撤销未保存的排序。'
              : blocked
                ? '需要至少两项，且当前没有正在编辑的表单。'
                : '开启后可调整顺序，完成后统一保存。'}
          </p>
        </div>
      </div>
      {active && (
        <div className='apex-live-sort-actions'>
          <span role='status' className='apex-live-sort-status'>
            {changed ? '顺序未保存' : '尚未调整顺序'}
          </span>
          <ApexButton
            type='button'
            size='sm'
            tone='surface'
            pull={false}
            disabled={busy}
            onClick={() => onChange(false)}
          >
            取消
          </ApexButton>
          <ApexButton
            type='button'
            size='sm'
            tone='primary'
            pull={false}
            disabled={!changed || busy}
            onClick={onSave}
          >
            {busy ? '保存中…' : '保存排序'}
          </ApexButton>
        </div>
      )}
    </div>
  );
}
