'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';

import { smoothScrollBehavior } from '@/lib/motion';
import { ApexButton } from '@/components/ui/ApexButton';

import { adminFieldIds } from './admin-search-index';

// Search by stable field name first. Some older editors expose only a label.
export function locateAdminField(
  root: HTMLElement,
  label: string,
  hint: (message: string) => void
) {
  let frame = 0;
  const locate = (retry: number) => {
    const id = adminFieldIds[label];
    const normalize = (s: string) =>
      s.toLowerCase().replace(/[\s*：:（）()]/g, '');
    const target = normalize(label);
    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>(
        'label,summary,h2,h3,h4,h5,legend,[aria-label],button,span,[placeholder]'
      )
    );
    const matches = (node: HTMLElement, exact: boolean) =>
      [
        node.getAttribute('aria-label'),
        node.getAttribute('placeholder'),
        node.textContent,
      ].some((text) => {
        if (!text || text.length > 100) return false;
        const value = normalize(text);
        return exact ? value === target : value.includes(target);
      });
    const match =
      (id &&
        root.querySelector<HTMLElement>(
          '[data-admin-field="' + id + '"],[id="' + id + '"]'
        )) ||
      candidates.find((node) => matches(node, true)) ||
      candidates.find((node) => matches(node, false));
    if (match) {
      const tab = match.closest<HTMLElement>('[data-admin-tab][hidden]');
      if (tab && retry < 2) {
        root
          .querySelector<HTMLElement>(
            '[data-admin-tab-trigger="' + tab.dataset.adminTab + '"]'
          )
          ?.click();
        frame = requestAnimationFrame(() => locate(retry + 1));
        return;
      }
      for (
        let node: HTMLElement | null = match;
        node && node !== root;
        node = node.parentElement
      ) {
        if (node instanceof HTMLDetailsElement) node.open = true;
      }
      const row =
        match.closest<HTMLElement>(
          '[data-admin-field],.apex-admin-field-row,.admin-field,summary,h2,h3,h4,label'
        ) || match;
      if (!row.closest('[hidden]') && row.getClientRects().length) {
        row.classList.add('apex-admin-find');
        row.scrollIntoView({
          block: 'center',
          behavior: smoothScrollBehavior(),
        });
        return;
      }
    }
    if (retry < 2) {
      frame = requestAnimationFrame(() => locate(retry + 1));
      return;
    }
    root.scrollIntoView({ block: 'start', behavior: smoothScrollBehavior() });
    hint(
      '已打开对应页面。「' +
        label +
        '」需启用相关服务、选择对应模式或进入编辑后才能查看。'
    );
  };
  frame = requestAnimationFrame(() => locate(0));
  return () => cancelAnimationFrame(frame);
}

const manual = new Set([
  'siteConfig',
  'brandingConfig',
  'themeConfig',
  'searchConfig',
  'metadataConfig',
  'playbackConfig',
  'pansouConfig',
  'magnetConfig',
  'analyticsConfig',
  'cacheConfig',
  'registrationConfig',
  'customAdFilter',
  'configFile',
  'openListConfig',
  'suwayomiConfig',
  'opdsConfig',
  'xiaoyaConfig',
  'emailConfig',
  'telegramConfig',
  'musicConfig',
  'aiConfig',
  'movieRequests',
]);

export function useAdminDraft(
  activeKey: string,
  container: RefObject<HTMLElement | null>,
  ready: boolean
) {
  const [changed, setChanged] = useState(false);
  const [local, setLocal] = useState(false);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [canSave, setCanSave] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const afterSave = useRef<(() => void) | null>(null);
  const dirty = changed || local;

  useLayoutEffect(() => {
    const root = container.current;
    if (!ready || !root) return;
    const sync = () =>
      setLocal(
        Boolean(
          root.querySelector(
            '[data-admin-dirty="true"],[data-admin-editor="changed"]'
          )
        )
      );
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-admin-dirty', 'data-admin-editor'],
    });
    const edit = (e: Event) => {
      if (!(e.target instanceof Element)) return;
      const el = e.target;
      if (
        el.closest(
          '[data-admin-ignore],[data-admin-transient],[data-admin-tab-trigger],[data-admin-tab="requests"],[data-admin-tab="videos"],[data-admin-dirty],.apex-admin-toolbar,[role="dialog"]'
        )
      )
        return;
      if (
        e.type === 'click' &&
        !el.closest('[role="switch"],[data-admin-edit],button.w-11.h-6')
      )
        return;
      if (
        e.type !== 'click' &&
        el.matches(
          '[type="search"],[readonly],[placeholder*="搜索视频"],[placeholder*="测试"]'
        )
      )
        return;
      const editor = el.closest<HTMLElement>('[data-admin-editor]');
      if (editor) {
        editor.dataset.adminEditor = 'changed';
        return;
      }
      if (!manual.has(activeKey)) return;
      afterSave.current = null;
      setChanged(true);
    };
    root.addEventListener('change', edit, true);
    root.addEventListener('input', edit, true);
    root.addEventListener('click', edit, true);
    return () => {
      observer.disconnect();
      root.removeEventListener('change', edit, true);
      root.removeEventListener('input', edit, true);
      root.removeEventListener('click', edit, true);
    };
  }, [ready, activeKey, container, revision]);

  useEffect(() => {
    const cancelNext = () => {
      afterSave.current = null;
    };
    const saved = () => {
      setChanged(false);
      const next = afterSave.current;
      afterSave.current = null;
      if (
        next &&
        !container.current?.querySelector('[data-admin-dirty="true"]')
      )
        next();
    };
    const edited = () => {
      afterSave.current = null;
      setChanged(true);
    };
    window.addEventListener('apex-admin-edited', edited);
    document.addEventListener('pointerdown', cancelNext, true);
    document.addEventListener('keydown', cancelNext, true);
    window.addEventListener('apex-admin-saved', saved);
    return () => {
      window.removeEventListener('apex-admin-edited', edited);
      document.removeEventListener('pointerdown', cancelNext, true);
      document.removeEventListener('keydown', cancelNext, true);
      window.removeEventListener('apex-admin-saved', saved);
    };
  }, [container]);
  const saveButton = useCallback(() => {
    const buttons = container.current?.querySelectorAll<HTMLButtonElement>(
      'button[data-admin-save],[data-admin-save] button,.apex-admin-action-bar button'
    );
    const saves = Array.from(buttons || []).filter(
      (btn) =>
        !btn.disabled &&
        !btn.closest('[hidden],[role="dialog"]') &&
        (btn.hasAttribute('data-admin-save') ||
          /^保存/.test(btn.textContent?.trim() || ''))
    );
    return saves.length === 1 ? saves[0] : null;
  }, [container]);
  const guard = useCallback(
    (next: () => void) => {
      if (!dirty) return false;
      afterSave.current = null;
      setCanSave(!local && Boolean(saveButton()));
      setPending(() => next);
      return true;
    },
    [dirty, local, saveButton]
  );
  useEffect(() => {
    if (!dirty) return;
    const before = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const link = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.button !== 0
      )
        return;
      const a =
        event.target instanceof Element ? event.target.closest('a') : null;
      if (
        !a ||
        !a.href ||
        a.target ||
        a.hasAttribute('download') ||
        a.origin !== location.origin ||
        a.pathname === location.pathname
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      guard(() => {
        window.removeEventListener('beforeunload', before);
        location.assign(a.href);
      });
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('click', link, true);
    return () => {
      window.removeEventListener('beforeunload', before);
      document.removeEventListener('click', link, true);
    };
  }, [dirty, guard]);
  useEffect(() => {
    if (pending && !dialog.current?.open) dialog.current?.showModal();
  }, [pending]);

  const discard = () => {
    afterSave.current = null;
    setChanged(false);
    setLocal(false);
    setPending(null);
    pending?.();
  };
  const requestDiscard = () => {
    setCanSave(false);
    setPending(() => () => setRevision((value) => value + 1));
  };
  const prompt = pending && (
    <dialog
      ref={dialog}
      className='admin-leave'
      aria-labelledby='draft-heading'
      onCancel={() => setPending(null)}
    >
      <h3 id='draft-heading'>有未保存的修改</h3>
      <p>
        放弃后将恢复上次保存的内容。
        {!canSave && '如果要保留修改，请返回相应设置保存。'}
      </p>
      <div className='apex-admin-action-bar'>
        <ApexButton
          type='button'
          tone='surface'
          onClick={() => setPending(null)}
        >
          继续编辑
        </ApexButton>
        <ApexButton
          type='button'
          tone='surface'
          className='text-red-600'
          onClick={discard}
        >
          放弃修改
        </ApexButton>
        {canSave && (
          <ApexButton
            type='button'
            tone='primary'
            onClick={() => {
              const button = saveButton();
              setPending(null);
              if (!button) return;
              const form = button.form;
              if (form && !form.reportValidity()) return;
              afterSave.current = pending;
              button.click();
            }}
          >
            保存并离开
          </ApexButton>
        )}
      </div>
    </dialog>
  );
  return { dirty, revision, guard, prompt, requestDiscard };
}
