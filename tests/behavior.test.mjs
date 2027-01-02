import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONCEPT_ACK,
  CONCEPT_ENTER,
  CHANGED_EVENT,
  COOKIE_NAME,
  DEFAULT_MAPPINGS,
  FakeAudioContext,
  FakeCustomEvent,
  FakeKeyEvent,
  PANEL_CLIENT,
  SHORTCUT_CLIENT,
  STORAGE_KEY,
  buttonByText,
  createCookieJar,
  createEnvironment,
  createFakeCtx,
  createFakeSlots,
  createLocale,
  createLocalStorage,
  createMainHarness,
  createMainServices,
  createPanelHarness,
  createReactHarness,
  findNodes,
  inputByAria,
  loadClient,
  makeButton,
  readStoredMappings,
  textOf,
} from './harness.mjs';

const settle = () => new Promise((resolve) => setImmediate(resolve));
function trigger(harness, notes, gap = 120) {
  for (const digit of notes) {
    harness.env.clock.advance(gap);
    harness.press(Number(digit));
  }
}

function submitForm(tree) {
  const form = findNodes(tree, (node) => node.type === 'form')[0];
  assert.ok(form, 'mapping form not found');
  form.props.onSubmit({ preventDefault() {} });
}

function rowByKey(tree, key) {
  return findNodes(tree, (node) => node.props && node.props.key === key && node.props.className === 'dsh-piano-panel-row')[0];
}

function buttonIn(node, label) {
  const found = buttonByText(node, label);
  assert.ok(found, `button ${label} not found`);
  return found;
}

function expectText(tree, expected) {
  const text = textOf(tree);
  assert.ok(text.includes(expected), `expected rendered text "${expected}" in: ${text}`);
}

test('main plugin registers one shell overlay and one keyboard listener, with no normal-mode piano', () => {
  const harness = createMainHarness();
  const overlay = harness.overlay();
  assert.equal(harness.loaded.registration.id, '@local/dsh-piano-shortcut');
  assert.deepEqual(
    Array.from(harness.loaded.plugin.inject),
    ['slots', 'locale', 'layout', 'shortcuts', 'uiSession', 'remote', 'remote:commands'],
  );
  assert.equal(overlay.options.name, 'shell.overlay');
  assert.equal(overlay.options.id, 'dsh-piano-shortcut');
  assert.equal(harness.env.window.listenerCount('keydown'), 1);
  assert.equal(harness.env.window.listenerCount(CONCEPT_ENTER), 1);
  const render = harness.renderOverlay();
  assert.equal(render.tree, null);
  assert.equal(findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-concept').length, 0);
  harness.dispose();
});

test('main overlay mounts toast content through the host document portal when supplied', () => {
  const harness = createMainHarness();
  trigger(harness, '1234');
  function TestPortal(props) {
    return { type: 'test-portal', props: {}, children: [props.children] };
  }
  const render = harness.react.render(harness.overlay().component, {
    useDocumentPortal: () => TestPortal,
  });
  assert.equal(findNodes(render.tree, (node) => node.type === TestPortal).length, 1);
  expectText(render.tree, '已触发：开启新对话');
  harness.dispose();
});

test('plays the default seven commands and synthesizes C4 through B4 with Web Audio', async () => {
  const harness = createMainHarness({ mainKeys: ['dsh-market', 'token-usage'] });
  const modelButton = makeButton({ label: '选择模型，当前 DeepSeek' });
  const stopButton = makeButton({ label: '停止生成' });
  harness.env.document.querySelectorHandler = (selector) => (
    selector.includes('aria-expanded') ? []
      : selector.includes('aria-haspopup="menu"') ? [modelButton]
        : selector.includes('button') ? [stopButton] : []
  );

  trigger(harness, '1234');
  assert.equal(harness.calls.newSession, 1);
  const audio = FakeAudioContext.instances[0];
  assert.ok(audio, 'AudioContext was not created');
  assert.equal(audio.options.latencyHint, 'interactive');
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => audio.startedOscillators[index * 5].frequency.value),
    [261.63, 293.66, 329.63, 349.23],
  );
  let render = harness.renderOverlay();
  expectText(render.tree, '已触发：开启新对话');

  trigger(harness, '5671');
  await settle();
  assert.deepEqual(harness.calls.remote.map((call) => call.line), ['/compact']);
  assert.equal(harness.calls.remote[0].sessionId, 's1');

  trigger(harness, '1351');
  await settle();
  assert.equal(stopButton.clicks, 1);
  render = harness.renderOverlay();
  expectText(render.tree, '已触发：停止输出');

  trigger(harness, '2462');
  await settle();
  assert.deepEqual(harness.calls.panels, ['dsh-market']);
  render = harness.renderOverlay();
  expectText(render.tree, '已触发：打开插件市场');
  let toast = findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-toast')[0];
  assert.equal(toast.props['data-kind'], 'info', 'opening a registered panel must not fail');

  trigger(harness, '3573');
  assert.deepEqual(harness.calls.files, ['files']);

  trigger(harness, '1155');
  assert.equal(modelButton.clicks, 1);

  trigger(harness, '7654');
  await settle();
  assert.deepEqual(harness.calls.panels, ['dsh-market', 'token-usage']);
  render = harness.renderOverlay();
  expectText(render.tree, '已触发：打开统计/用量面板');
  expectText(render.tree, '已触发：');
  toast = findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-toast')[0];
  assert.equal(toast.props['data-kind'], 'info', 'opening a registered usage panel must not fail');

  assert.equal(audio.startedOscillators.length, 7 * 4 * 5);
  assert.equal(harness.calls.recording.length, 0, 'normal mode must not mark the session as recording');
  harness.dispose();
});

test('requires the whole combination to fit inside 1.5 seconds', () => {
  const harness = createMainHarness();
  trigger(harness, '123', 100);
  harness.env.clock.advance(1700);
  harness.press(4);
  assert.equal(harness.calls.newSession, 0);
  assert.equal(FakeAudioContext.instances[0].startedOscillators.length, 4 * 5);

  trigger(harness, '1234', 100);
  assert.equal(harness.calls.newSession, 1);
  harness.dispose();
});

test('compaction targets the current Session binding, not merely the first retained Session', async () => {
  const harness = createMainHarness({
    services: {
      uiSession: {
        adapter: {
          current: {
            getSnapshot: () => ({ key: 's2' }),
          },
        },
      },
    },
  });
  trigger(harness, '5671');
  await settle();
  assert.equal(harness.calls.remote.length, 1);
  assert.equal(harness.calls.remote[0].sessionId, 's2');
  assert.equal(harness.calls.remote[0].line, '/compact');
  harness.dispose();
});

test('does not capture typing, modifier keys, key repeats, or keys while a dialog is open', () => {
  const harness = createMainHarness();
  const input = {
    nodeType: 1,
    tagName: 'INPUT',
    isContentEditable: false,
    getAttribute: () => null,
    matches: () => false,
  };
  for (const digit of [1, 2, 3, 4]) {
    harness.env.clock.advance(80);
    const event = harness.press(digit, { target: input });
    assert.equal(event.defaultPrevented, false);
  }
  assert.equal(harness.calls.newSession, 0);
  assert.equal(FakeAudioContext.instances[0] ? FakeAudioContext.instances[0].startedOscillators.length : 0, 0, 'typing in an input must not play audio');

  harness.press(1, { repeat: true });
  harness.press(1, { ctrlKey: true });
  harness.press(1, { altKey: true });
  harness.press(1, { metaKey: true });
  harness.press(1, { shiftKey: true });
  assert.equal(FakeAudioContext.instances[0] ? FakeAudioContext.instances[0].startedOscillators.length : 0, 0);

  const dialog = makeButton({ label: 'Settings', attrs: { 'aria-modal': 'true', role: 'dialog' } });
  const expandedMenu = makeButton({ label: 'Model', attrs: { 'aria-haspopup': 'menu', 'aria-expanded': 'true' } });
  harness.env.document.querySelectorHandler = (selector) => (
    selector.includes('aria-expanded') ? [expandedMenu]
      : selector.includes('aria-modal') ? [dialog] : []
  );
  trigger(harness, '1234');
  assert.equal(harness.calls.newSession, 0);
  assert.equal(FakeAudioContext.instances[0] ? FakeAudioContext.instances[0].startedOscillators.length : 0, 0);
  harness.env.document.querySelectorHandler = () => [];
  trigger(harness, '1234');
  assert.equal(harness.calls.newSession, 1);
  harness.dispose();
});

test('disabling the plugin removes listeners, closes audio, and removes the overlay', () => {
  const harness = createMainHarness();
  harness.press(1);
  const audio = FakeAudioContext.instances[0];
  assert.ok(audio);
  const oscillatorCount = audio.startedOscillators.length;
  const overlay = harness.overlay();
  harness.dispose();
  assert.equal(audio.closeCalls, 1);
  assert.equal(harness.env.window.listenerCount('keydown'), 0);
  assert.equal(harness.env.window.listenerCount('storage'), 0);
  assert.equal(harness.env.window.listenerCount(CHANGED_EVENT), 0);
  assert.equal(harness.env.window.listenerCount(CONCEPT_ENTER), 0);
  assert.equal(overlay.active, false);
  harness.press(2);
  assert.equal(audio.startedOscillators.length, oscillatorCount);
  harness.dispose();
});

test('loads stored mappings and applies live mapping updates, including custom Host slash commands', async () => {
  const localStorage = {
    map: new Map(),
    getItem(key) {
      return this.map.has(key) ? this.map.get(key) : null;
    },
    setItem(key, value) {
      this.map.set(key, String(value));
    },
    removeItem(key) {
      this.map.delete(key);
    },
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    savedAt: 10,
    mappings: [{ id: 'custom-one', notes: '1212', command: 'slash:/plan off' }],
  }));
  const harness = createMainHarness({ envOptions: { localStorage } });
  trigger(harness, '1212');
  await settle();
  assert.deepEqual(harness.calls.remote.map((call) => call.line), ['/plan off']);
  assert.equal(harness.calls.newSession, 0, 'stored mappings replace the defaults');

  harness.env.window.dispatchEvent(new FakeCustomEvent(CHANGED_EVENT, {
    detail: { mappings: [{ id: 'custom-two', notes: '7777', command: 'slash:/new-command' }] },
  }));
  trigger(harness, '7777');
  await settle();
  assert.deepEqual(harness.calls.remote.map((call) => call.line), ['/plan off', '/new-command']);
  const render = harness.renderOverlay();
  expectText(render.tree, '已触发：自定义命令 /new-command');
  harness.dispose();
});

test('shows a second toast when a matched command cannot be executed', async () => {
  const harness = createMainHarness({
    services: {
      remote: {
        commands: {
          async execute() {
            return { ok: false, error: { message: 'compaction is busy' } };
          },
        },
      },
    },
  });
  trigger(harness, '5671');
  await settle();
  const render = harness.renderOverlay();
  expectText(render.tree, '已触发：压缩上下文');
  expectText(render.tree, '未执行：compaction is busy');
  const toast = findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-toast')[0];
  assert.ok(toast);
  assert.equal(toast.props['data-kind'], 'error');
  harness.dispose();
});

test('reports a nested Host command error from result.value.result', async () => {
  const harness = createMainHarness({
    services: {
      remote: {
        commands: {
          async execute() {
            return { ok: true, value: { result: { kind: 'error', text: 'nothing to compact' } } };
          },
        },
      },
    },
  });
  trigger(harness, '5671');
  await settle();
  const render = harness.renderOverlay();
  expectText(render.tree, '已触发：压缩上下文');
  expectText(render.tree, '未执行：nothing to compact');
  const toast = findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-toast')[0];
  assert.ok(toast);
  assert.equal(toast.props['data-kind'], 'error');
  harness.dispose();
});

test('shows the Host compaction outcome text on success', async () => {
  const harness = createMainHarness({
    services: {
      remote: {
        commands: {
          async execute() {
            return {
              ok: true,
              value: { result: { kind: 'success', text: 'Compacted 3 history items (~120 tokens).' } },
            };
          },
        },
      },
    },
  });
  trigger(harness, '5671');
  await settle();
  const render = harness.renderOverlay();
  expectText(render.tree, '压缩上下文：Compacted 3 history items (~120 tokens).');
  harness.dispose();
});

test('concept mode transitions, plays rich notes with particles, suppresses commands, and exits on Escape', () => {
  const harness = createMainHarness();
  let ack = null;
  harness.env.window.addEventListener(CONCEPT_ACK, (event) => {
    ack = event.detail;
  });
  harness.env.window.dispatchEvent(new FakeCustomEvent(CONCEPT_ENTER));
  assert.equal(ack.ok, true);
  assert.equal(ack.busy, false);

  let render = harness.renderOverlay();
  const entering = findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-concept');
  assert.equal(entering.length, 1);
  assert.equal(entering[0].props['data-phase'], 'entering');
  assert.equal(entering[0].props.role, 'dialog');
  assert.equal(findNodes(render.tree, (node) => node.props && node.props['data-dsh-piano-key'] !== undefined).length, 12);
  expectText(render.tree, '1 – 7 弹奏');
  expectText(render.tree, 'ESC 退出');

  const blocked = harness.press(1);
  assert.equal(blocked.defaultPrevented, true);
  assert.equal(blocked._immediateStopped, true);
  assert.equal(harness.calls.newSession, 0);
  assert.equal(FakeAudioContext.instances[0] ? FakeAudioContext.instances[0].startedOscillators.length : 0, 0, 'keys during the wipe-in do not sound');

  harness.env.clock.advance(900);
  assert.ok(harness.calls.recording.includes(true));
  for (const digit of [1, 2, 3, 4]) {
    harness.env.clock.advance(40);
    const event = harness.press(digit);
    assert.equal(event.defaultPrevented, true);
    assert.equal(event._immediateStopped, true);
  }
  assert.equal(harness.calls.newSession, 0, 'concept notes never trigger the 1-2-3-4 command');
  const audio = FakeAudioContext.instances[0];
  assert.ok(audio, 'concept notes must use Web Audio');
  assert.equal(audio.startedOscillators.length, 4 * 5, 'rich voice uses five partials per note');
  for (const oscillator of audio.startedOscillators) {
    assert.ok(oscillator.stoppedAt - oscillator.startedAt >= 1.3, 'concept envelope rings for at least 1.3 seconds');
  }

  const escape = new FakeKeyEvent('keydown', { code: 'Escape', key: 'Escape' });
  harness.env.window.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, true);
  render = harness.renderOverlay();
  const exiting = findNodes(render.tree, (node) => node.props && node.props.className === 'dsh-piano-concept');
  assert.equal(exiting[0].props['data-phase'], 'exiting');
  harness.env.clock.advance(680);
  assert.ok(harness.calls.recording.includes(false));
  render = harness.renderOverlay();
  assert.equal(render.tree, null);

  trigger(harness, '1234');
  assert.equal(harness.calls.newSession, 1, 'normal shortcuts resume after the exit transition');
  harness.dispose();
});

test('uses the usage-billing or visible usage fallback when no usage main panel exists', async () => {
  const first = createMainHarness({ mainKeys: ['plugins', 'usage-billing'] });
  trigger(first, '7654');
  assert.deepEqual(first.calls.panels, ['usage-billing']);
  first.dispose();

  const second = createMainHarness({ mainKeys: ['plugins'] });
  const usageButton = makeButton({ label: '使用统计，本月用量' });
  second.env.document.querySelectorHandler = (selector) => (
    selector.includes('button, [role="button"], a') ? [usageButton] : []
  );
  trigger(second, '7654');
  assert.equal(usageButton.clicks, 1);
  second.dispose();
});

test('usage falls back to the built-in stats tab or installed usage settings', async () => {
  const statsTab = makeButton({ text: '统计', attrs: { role: 'tab' } });
  const visible = createMainHarness({ mainKeys: ['plugins', 'conversation'] });
  visible.env.document.querySelectorHandler = (selector) => (selector === '[role="tab"]' ? [statsTab] : []);
  trigger(visible, '7654');
  await settle();
  assert.equal(statsTab.clicks, 1);
  assert.deepEqual(visible.calls.panels, []);
  visible.dispose();

  const switched = createMainHarness({ mainKeys: ['plugins', 'conversation'] });
  const statsTabAfterSwitch = makeButton({ text: 'Stats', attrs: { role: 'tab' } });
  switched.env.document.querySelectorHandler = (selector) => (
    selector === '[role="tab"]' && switched.calls.panels.includes('conversation') ? [statsTabAfterSwitch] : []
  );
  trigger(switched, '7654');
  await settle();
  assert.deepEqual(switched.calls.panels, ['conversation']);
  switched.env.clock.advance(140);
  await settle();
  assert.equal(statsTabAfterSwitch.clicks, 1);
  switched.dispose();

  const settings = createMainHarness({ mainKeys: ['plugins'] });
  settings.slots.settingsSections = ['usage-billing'];
  settings.env.document.querySelectorHandler = () => [];
  trigger(settings, '7654');
  await settle();
  assert.equal(settings.calls.settings.length, 1);
  assert.equal(settings.calls.settings[0].section, 'usage-billing');
  settings.dispose();
});

test('panel registers the sidebar entry and main page, and initially shows seven mappings with no piano UI', () => {
  const harness = createPanelHarness();
  assert.equal(harness.loaded.registration.id, '@local/dsh-piano-panel');
  assert.equal(harness.slots.registrations.length, 2);
  const sidebar = harness.sidebar();
  assert.equal(sidebar.options.id, 'dsh-piano-panel');
  assert.equal(sidebar.options.order, 68);
  assert.equal(sidebar.options.label(), '音阶指令');
  assert.equal(harness.panel().options.key, 'dsh-piano-panel');

  const render = harness.render();
  const text = textOf(render.tree);
  assert.ok(text.includes('音阶指令面板'));
  assert.ok(text.includes('共 7 条映射'));
  assert.ok(text.includes('1 · 2 · 3 · 4'));
  assert.ok(text.includes('打开统计/用量面板'));
  const conceptEntries = findNodes(render.tree, (node) => node.props && node.props['data-dsh-piano-concept-entry'] !== undefined);
  assert.equal(conceptEntries.length, 1, 'exactly one concept-mode entry exists, at the panel footer');
  assert.equal(conceptEntries[0].props.className, 'dsh-piano-panel-concept-btn');
  assert.equal(findNodes(render.tree, (node) => {
    const className = node.props && node.props.className;
    return typeof className === 'string' && /keyboard|piano-key|particles/.test(className);
  }).length, 0, 'normal-mode panel must not draw any keyboard or concept piano');
  harness.dispose();
});

test('panel supports search, add, edit, delete, restore defaults, and validation', () => {
  const harness = createPanelHarness();
  harness.render().flushEffects();

  // Search narrows the list without saving anything.
  let render = harness.render();
  inputByAria(render.tree, '搜索映射').props.onChange({ target: { value: '5671' } });
  render = harness.render();
  let text = textOf(render.tree);
  assert.ok(text.includes('5 · 6 · 7 · 1'));
  assert.ok(!text.includes('1 · 2 · 3 · 4'));
  assert.ok(text.includes('压缩上下文'));
  inputByAria(render.tree, '搜索映射').props.onChange({ target: { value: 'nothing-matches' } });
  render = harness.render();
  expectText(render.tree, '没有匹配的映射。');
  inputByAria(render.tree, '搜索映射').props.onChange({ target: { value: '' } });
  render = harness.render();

  // Add: separators in the combination input are removed; the mapping is saved and applied.
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '4-7-4-7' } });
  render = harness.render();
  assert.equal(inputByAria(render.tree, '音阶组合').props.value, '4747');
  inputByAria(render.tree, '对应命令').props.onChange({ target: { value: 'session.stop' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  let stored = readStoredMappings(harness.env);
  assert.equal(stored.mappings.length, 8);
  const added = stored.mappings.find((mapping) => mapping.notes === '4747');
  assert.ok(added);
  assert.equal(added.command, 'session.stop');
  expectText(render.tree, '已添加并保存，立即生效。');
  expectText(render.tree, '4 · 7 · 4 · 7');

  // Edit the row we just added.
  let row = rowByKey(render.tree, added.id);
  assert.ok(row, 'added mapping row not found');
  buttonIn(row, '编辑').props.onClick();
  render = harness.render();
  assert.equal(inputByAria(render.tree, '音阶组合').props.value, '4747');
  expectText(render.tree, '编辑映射');
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '5555' } });
  render = harness.render();
  inputByAria(render.tree, '对应命令').props.onChange({ target: { value: 'usage.open' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  stored = readStoredMappings(harness.env);
  assert.equal(stored.mappings.find((mapping) => mapping.id === added.id).notes, '5555');
  assert.equal(stored.mappings.find((mapping) => mapping.id === added.id).command, 'usage.open');
  expectText(render.tree, '已保存修改，立即生效。');

  // Duplicate combination is refused with an inline error.
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '1234' } });
  render = harness.render();
  inputByAria(render.tree, '对应命令').props.onChange({ target: { value: 'session.stop' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  expectText(render.tree, '这个组合已经绑定了其他命令');
  assert.equal(readStoredMappings(harness.env).mappings.length, 8);

  // Delete requires a second click.
  row = rowByKey(render.tree, added.id);
  buttonIn(row, '删除').props.onClick();
  render = harness.render();
  row = rowByKey(render.tree, added.id);
  assert.ok(buttonIn(row, '确认删除'));
  assert.ok(buttonIn(row, '取消'));
  buttonIn(row, '确认删除').props.onClick();
  render = harness.render();
  stored = readStoredMappings(harness.env);
  assert.equal(stored.mappings.length, 7);
  assert.equal(stored.mappings.some((mapping) => mapping.id === added.id), false);
  expectText(render.tree, '已删除并保存，立即生效。');

  // Restore defaults also requires confirmation.
  inputByAria(render.tree, '搜索映射').props.onChange({ target: { value: '' } });
  render = harness.render();
  buttonIn(render.tree, '恢复默认映射').props.onClick();
  render = harness.render();
  expectText(render.tree, '将覆盖当前全部映射。');
  buttonIn(render.tree, '确认恢复').props.onClick();
  render = harness.render();
  stored = readStoredMappings(harness.env);
  assert.deepEqual(stored.mappings.map(({ notes, command }) => ({ notes, command })), Array.from(DEFAULT_MAPPINGS, ({ notes, command }) => ({ notes, command })));
  expectText(render.tree, '已恢复默认映射并保存。');
  harness.react.unmount();
  harness.dispose();
});

test('panel adds custom slash commands and rejects malformed combinations or commands', () => {
  const harness = createPanelHarness();
  let render = harness.render();
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '6' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  expectText(render.tree, '组合需要 2–8 位数字');
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '6767' } });
  render = harness.render();
  inputByAria(render.tree, '对应命令').props.onChange({ target: { value: 'custom' } });
  render = harness.render();
  const custom = inputByAria(render.tree, '自定义命令');
  assert.ok(custom, 'custom command input did not appear');
  custom.props.onChange({ target: { value: 'compact' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  expectText(render.tree, '请选择命令，或填写以 / 开头的自定义命令');
  inputByAria(render.tree, '自定义命令').props.onChange({ target: { value: '/compact' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  const stored = readStoredMappings(harness.env);
  assert.ok(stored.mappings.some((mapping) => mapping.notes === '6767' && mapping.command === 'slash:/compact'));
  expectText(render.tree, '自定义斜杠命令 /compact');
  harness.react.unmount();
  harness.dispose();
});

test('panel restores mappings from the cross-port cookie when localStorage is empty', () => {
  const saved = {
    savedAt: 1234,
    mappings: [{ id: 'cookie-one', notes: '2525', command: 'session.compact' }],
  };
  const payload = JSON.stringify(saved);
  const first = createPanelHarness();
  first.env.cookieJar.jar.set(COOKIE_NAME, encodeURIComponent(payload));
  const second = createPanelHarness({ envOptions: { cookieJar: first.env.cookieJar } });
  assert.equal(second.env.localStorage.getItem(STORAGE_KEY), null);
  const render = second.render();
  const text = textOf(render.tree);
  assert.ok(text.includes('2 · 5 · 2 · 5'));
  assert.ok(text.includes('压缩上下文'));
  assert.ok(text.includes('共 1 条映射'));
  second.dispose();
  first.dispose();
});

test('panel writes both localStorage and the cross-port cookie on save', () => {
  const harness = createPanelHarness();
  let render = harness.render();
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '6767' } });
  render = harness.render();
  inputByAria(render.tree, '对应命令').props.onChange({ target: { value: 'session.compact' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  const stored = readStoredMappings(harness.env);
  assert.ok(stored.mappings.some((mapping) => mapping.notes === '6767' && mapping.command === 'session.compact'));
  const rawCookie = harness.env.cookieJar.jar.get(COOKIE_NAME);
  assert.ok(rawCookie, 'the cross-port cookie was not written');
  const cookieData = JSON.parse(decodeURIComponent(rawCookie));
  assert.ok(cookieData.mappings.some((mapping) => mapping.notes === '6767' && mapping.command === 'session.compact'));

  const reopened = createPanelHarness({ envOptions: { cookieJar: harness.env.cookieJar } });
  assert.equal(reopened.env.localStorage.getItem(STORAGE_KEY), null);
  const reopenedRender = reopened.render();
  expectText(reopenedRender.tree, '6 · 7 · 6 · 7');
  expectText(reopenedRender.tree, '共 8 条映射');
  reopened.dispose();
  harness.react.unmount();
  harness.dispose();
});

test('panel chunks the cross-port backup cookie so a large mapping set survives a restart', () => {
  const mappings = [];
  for (let index = 0; index < 20; index += 1) {
    const notes = '1' + index.toString(7).padStart(3, '0').split('').map((digit) => String(Number(digit) + 1)).join('');
    mappings.push({ id: `large-${index}`, notes, command: `slash:/${'x'.repeat(150)}` });
  }
  const localStorage = createLocalStorage();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: 100, mappings }));
  const harness = createPanelHarness({ envOptions: { localStorage } });
  let render = harness.render();
  let row = rowByKey(render.tree, mappings[0].id);
  buttonIn(row, '编辑').props.onClick();
  render = harness.render();
  inputByAria(render.tree, '自定义命令').props.onChange({ target: { value: '/short' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  expectText(render.tree, '共 20 条映射');
  assert.equal(harness.env.cookieJar.jar.has(COOKIE_NAME), false, 'large mappings must not leave a stale single cookie');
  const chunkKeys = Array.from(harness.env.cookieJar.jar.keys()).filter((key) => key.startsWith(`${COOKIE_NAME}__chunk_`));
  assert.ok(chunkKeys.length >= 2, `expected chunked cookies, got ${chunkKeys.length}`);
  for (const key of chunkKeys) {
    assert.ok(harness.env.cookieJar.jar.get(key).length <= 3000, `chunk ${key} exceeds the per-cookie budget`);
  }

  const reopened = createPanelHarness({ envOptions: { cookieJar: harness.env.cookieJar } });
  assert.equal(reopened.env.localStorage.getItem(STORAGE_KEY), null);
  const reopenedRender = reopened.render();
  expectText(reopenedRender.tree, '共 20 条映射');
  expectText(reopenedRender.tree, '1 · 1 · 1 · 1');
  reopened.dispose();
  harness.react.unmount();
  harness.dispose();
});

test('panel warns explicitly when the local save works but the cross-port backup fails', () => {
  const cookieJar = createCookieJar();
  cookieJar.write = () => {
    throw new Error('cookies disabled');
  };
  const harness = createPanelHarness({ envOptions: { cookieJar } });
  let render = harness.render();
  inputByAria(render.tree, '音阶组合').props.onChange({ target: { value: '6767' } });
  render = harness.render();
  submitForm(render.tree);
  render = harness.render();
  expectText(render.tree, '跨端口备份失败');
  const stored = readStoredMappings(harness.env);
  assert.ok(stored.mappings.some((mapping) => mapping.notes === '6767'));
  harness.react.unmount();
  harness.dispose();
});

test('panel reports that the shortcut plugin is missing when concept mode is requested without it', async () => {
  const harness = createPanelHarness();
  let render = harness.render();
  const entry = findNodes(render.tree, (node) => node.props && node.props['data-dsh-piano-concept-entry'] !== undefined)[0];
  const pending = entry.props.onClick();
  harness.env.clock.advance(700);
  await pending;
  render = harness.render();
  expectText(render.tree, '未检测到主插件「DSH 音阶快捷指令」');
  harness.react.unmount();
  harness.dispose();
});

test('panel and main work together: connected status, concept entry, suppressed commands, and clean exit', async () => {
  const env = createEnvironment();
  const mainReact = createReactHarness();
  const panelReact = createReactHarness();
  const mainLoaded = loadClient(SHORTCUT_CLIENT, env, mainReact);
  const panelLoaded = loadClient(PANEL_CLIENT, env, panelReact);
  const mainSlots = createFakeSlots();
  mainSlots.mainKeys = ['dsh-market', 'token-usage'];
  const panelSlots = createFakeSlots();
  const services = createMainServices();
  const mainCtx = createFakeCtx(mainSlots, createLocale('zh'), services.services);
  mainLoaded.plugin.apply(mainCtx.ctx);
  const panelCtx = createFakeCtx(panelSlots, createLocale('zh'), {});
  const panelRecord = panelSlots;
  panelLoaded.plugin.apply(panelCtx.ctx);
  const panelComponent = panelRecord.registrations.find((record) => record.options.name === 'main').component;

  let render = panelReact.render(panelComponent, {});
  render.flushEffects();
  render = panelReact.render(panelComponent, {});
  expectText(render.tree, '主插件已连接');

  const entry = findNodes(render.tree, (node) => node.props && node.props['data-dsh-piano-concept-entry'] !== undefined)[0];
  await entry.props.onClick();
  assert.equal(env.window.listenerCount('keydown'), 1);
  const mainOverlay = mainSlots.registrations.find((record) => record.options.id === 'dsh-piano-shortcut').component;
  let mainRender = mainReact.render(mainOverlay, {});
  let concept = findNodes(mainRender.tree, (node) => node.props && node.props.className === 'dsh-piano-concept');
  assert.equal(concept[0].props['data-phase'], 'entering');
  env.clock.advance(900);

  for (const digit of [1, 2, 3, 4]) {
    env.clock.advance(40);
    const event = new FakeKeyEvent('keydown', { code: `Digit${digit}`, key: String(digit) });
    env.window.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  }
  assert.equal(services.calls.newSession, 0);

  const escape = new FakeKeyEvent('keydown', { code: 'Escape', key: 'Escape' });
  env.window.dispatchEvent(escape);
  env.clock.advance(680);
  mainRender = mainReact.render(mainOverlay, {});
  assert.equal(mainRender.tree, null);
  trigger({ env, press: (digit) => {
    const event = new FakeKeyEvent('keydown', { code: `Digit${digit}`, key: String(digit) });
    env.window.dispatchEvent(event);
    return event;
  } }, '1234');
  assert.equal(services.calls.newSession, 1);

  panelReact.unmount();
  mainCtx.dispose();
  panelCtx.dispose();
});
