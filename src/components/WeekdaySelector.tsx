/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React, { useEffect, useState } from 'react';

import { GlassTabs } from '@/components/liquid-glass';

interface WeekdaySelectorProps {
  value?: string;
  onWeekdayChange: (weekday: string) => void;
  className?: string;
}

const weekdays = [
  { value: 'Mon', label: '周一', shortLabel: '周一' },
  { value: 'Tue', label: '周二', shortLabel: '周二' },
  { value: 'Wed', label: '周三', shortLabel: '周三' },
  { value: 'Thu', label: '周四', shortLabel: '周四' },
  { value: 'Fri', label: '周五', shortLabel: '周五' },
  { value: 'Sat', label: '周六', shortLabel: '周六' },
  { value: 'Sun', label: '周日', shortLabel: '周日' },
];

const WeekdaySelector: React.FC<WeekdaySelectorProps> = ({
  value,
  onWeekdayChange,
  className = '',
}) => {
  // 获取今天的星期数，默认选中今天
  const getTodayWeekday = (): string => {
    const today = new Date().getDay();
    // getDay() 返回 0-6，0 是周日，1-6 是周一到周六
    const weekdayMap = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return weekdayMap[today];
  };

  const [internalWeekday, setInternalWeekday] = useState<string>(
    () => value || getTodayWeekday()
  );
  const selectedWeekday = value || internalWeekday;

  // 组件初始化时仅在非受控模式下通知父组件默认选中的星期
  useEffect(() => {
    if (!value) {
      onWeekdayChange(getTodayWeekday());
    }
  }, []); // 只在组件挂载时执行一次

  return (
    <GlassTabs
      size='sm'
      aria-label='星期选择'
      value={selectedWeekday}
      onValueChange={(next) => {
        setInternalWeekday(next);
        onWeekdayChange(next);
      }}
      options={weekdays.map((weekday) => ({
        value: weekday.value,
        label: weekday.shortLabel,
        'aria-label': weekday.label,
      }))}
      className={className ? `shrink-0 ${className}` : 'shrink-0'}
    />
  );
};

export default WeekdaySelector;
