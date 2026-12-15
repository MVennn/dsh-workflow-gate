window.__ModuleLoader__.load({
  id: 'dsh-workflow-gate',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'workflow-gate';
    const LOCALE = 'workflow-gate';
    const dictionaries = {
      zh: {
        title: '三段式工作流',
        toggle: 'Deep PTC 模式适配',
        hint: '开启后，deep-ptc 会话会加载 workflow-gate 技能；规则会说明如何通过 run_code 调用 todo_write 等工具，并关闭本插件自己的进度锚，让 Deep PTC 原生进度提醒接管。关闭后 deep-ptc 会话仍受基础工作流门禁约束，但不做 PTC 专用适配。',
        on: '当前已开启：仅对 deep-ptc 会话应用 PTC 专用适配。',
        off: '当前已关闭：deep-ptc 会话按普通工作流门禁运行。',
        saving: '正在保存…',
        saved: '已保存，PTC 适配立即生效。',
        failed: '保存失败，请重试。',
        unavailable: '设置表单暂不可用，请确认 workflow-gate 宿主插件已启用。',
      },
      en: {
        title: 'Three-stage workflow',
        toggle: 'Deep PTC mode adaptation',
        hint: 'When on, deep-ptc sessions can load the workflow-gate skill, guidance explains how to call todo_write and other tools through run_code, and this plugin yields its own progress anchor to Deep PTC native reminders. When off, deep-ptc sessions keep only the base workflow gates.',
        on: 'On: PTC-specific adaptation applies to deep-ptc sessions only.',
        off: 'Off: deep-ptc sessions use the ordinary workflow gates.',
        saving: 'Saving…',
        saved: 'Saved. The PTC adaptation is now in effect.',
        failed: 'Save failed. Please retry.',
        unavailable: 'The settings form is unavailable. Check that the workflow-gate host plugin is enabled.',
      },
    };
    const EMPTY_FORM = { status: 'loading', value: {}, revision: 0, writable: false };
    const noop = () => {};
    function useFormSnapshot(form) {
      const subscribe = React.useCallback(listener => form && typeof form.subscribe === 'function' ? form.subscribe(listener) : noop, [form]);
      const read = React.useCallback(() => form && typeof form.getSnapshot === 'function' ? form.getSnapshot() ?? EMPTY_FORM : EMPTY_FORM, [form]);
      return React.useSyncExternalStore(subscribe, read, read);
    }
    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        const t = ctx.locale.bind(LOCALE);
        ctx.effect(() => ctx.locale.register(LOCALE, dictionaries));
        const subscribeLocale = listener => ctx.locale.subscribe?.(listener) ?? noop;
        const readLocale = () => ctx.locale.getSnapshot?.()?.revision ?? 0;
        function useLocaleRevision() { return React.useSyncExternalStore(subscribeLocale, readLocale, readLocale); }
        const form = ctx.configForms.get(NS);
        function WorkflowGateSettings() {
          useLocaleRevision();
          const snapshot = useFormSnapshot(form);
          const [saving, setSaving] = React.useState(false);
          const [failed, setFailed] = React.useState(false);
          const [saved, setSaved] = React.useState(false);
          const writable = Boolean(form) && snapshot.writable !== false;
          const enabled = snapshot?.value?.deepPtcAdaptation !== false;
          async function setAdaptation(next) {
            if (!writable || saving) return;
            setSaving(true);
            setFailed(false);
            setSaved(false);
            try {
              const ok = await form.mutate([{ op: 'set', path: ['deepPtcAdaptation'], value: next }], form.getSnapshot().revision);
              if (!ok) setFailed(true);
              else setSaved(true);
            } catch { setFailed(true); }
            finally { setSaving(false); }
          }
          if (!form) return h('p', { role: 'status', style: { margin: 0, fontSize: 13 } }, t('unavailable'));
          return h('section', { style: { display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 680, padding: '4px 0', color: 'inherit' } },
            h('label', { style: { display: 'flex', alignItems: 'center', gap: 10, cursor: writable ? 'pointer' : 'default', fontWeight: 600 } },
              h('input', { type: 'checkbox', role: 'switch', checked: enabled, disabled: !writable || saving,
                'aria-describedby': 'workflow-gate-ptc-hint', style: { accentColor: 'currentColor', width: 16, height: 16, margin: 0 },
                onChange: event => { void setAdaptation(event.target.checked); } }),
              h('span', null, t('toggle'))),
            h('p', { id: 'workflow-gate-ptc-hint', style: { margin: 0, fontSize: 13, lineHeight: 1.6, opacity: 0.82 } }, t('hint')),
            h('p', { style: { margin: 0, fontSize: 12, lineHeight: 1.5, opacity: 0.7 } }, enabled ? t('on') : t('off')),
            saving ? h('p', { role: 'status', style: { margin: 0, fontSize: 12 } }, t('saving')) : null,
            saved ? h('p', { role: 'status', style: { margin: 0, fontSize: 12 } }, t('saved')) : null,
            failed ? h('p', { role: 'alert', style: { margin: 0, fontSize: 12, color: '#d9534f' } }, t('failed')) : null);
        }
        ctx.effect(() => ctx.configForms.whileServed([NS], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'workflow-gate', order: 61,
          label: () => t('title'), locale: LOCALE,
        }, WorkflowGateSettings))));
      },
    };
  },
});
