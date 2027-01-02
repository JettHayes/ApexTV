'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import {
  KeyboardSensor,
  MouseSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import type { MutableRefObject } from 'react';

import { showError } from './AdminShared';

export type AdminSortableSensorPreset = 'pointer' | 'mouse-touch';

export function useAdminSortableSensors(
  preset: AdminSortableSensorPreset = 'pointer'
) {
  const keyboardSensor = useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
  });
  const pointerSensor = useSensor(PointerSensor, {
    activationConstraint: {
      distance: 5, // 轻微位移即可触发
    },
  });
  const pointerTouchSensor = useSensor(TouchSensor, {
    activationConstraint: {
      delay: 150, // 长按 150ms 后触发，避免与滚动冲突
      tolerance: 5,
    },
  });
  const mouseSensor = useSensor(MouseSensor, {
    activationConstraint: {
      distance: 6,
    },
  });
  const longPressTouchSensor = useSensor(TouchSensor, {
    activationConstraint: {
      delay: 250,
      tolerance: 8,
    },
  });

  const pointerSensors = useSensors(
    keyboardSensor,
    pointerSensor,
    pointerTouchSensor
  );
  const mouseTouchSensors = useSensors(
    mouseSensor,
    longPressTouchSensor,
    keyboardSensor
  );

  return preset === 'mouse-touch' ? mouseTouchSensors : pointerSensors;
}

export interface CallAdminActionApiOptions {
  endpoint: string;
  body: Record<string, any>;
  refreshConfig: () => Promise<void>;
  showAlert?: (config: any) => void;
  parseResponse?: boolean;
  inFlightRef?: MutableRefObject<boolean>;
  busyMessage?: string;
}

export async function callAdminActionApi<T = any>({
  endpoint,
  body,
  refreshConfig,
  showAlert,
  parseResponse = false,
  inFlightRef,
  busyMessage = '正在保存，请稍后再试',
}: CallAdminActionApiOptions): Promise<T | undefined> {
  if (inFlightRef) {
    if (inFlightRef.current) {
      showError(busyMessage, showAlert);
      throw new Error(busyMessage);
    }
    inFlightRef.current = true;
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body }),
    });

    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error || `操作失败: ${resp.status}`);
    }

    const data = parseResponse ? ((await resp.json()) as T) : undefined;
    await refreshConfig();
    return data;
  } catch (err) {
    showError(err instanceof Error ? err.message : '操作失败', showAlert);
    throw err;
  } finally {
    if (inFlightRef) {
      inFlightRef.current = false;
    }
  }
}

export function reorderItemsById<T>(
  items: T[],
  activeId: string | number,
  overId: string | number,
  getId: (item: T) => string
): T[] | null {
  if (activeId === overId) return null;
  const oldIndex = items.findIndex((item) => getId(item) === activeId);
  const newIndex = items.findIndex((item) => getId(item) === overId);
  if (oldIndex < 0 || newIndex < 0) return null;
  return arrayMove(items, oldIndex, newIndex);
}
