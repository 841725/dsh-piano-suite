import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHORTCUT_CLIENT = path.join(PACKAGE_DIR, 'packages', 'shortcut', 'client.js');
export const PANEL_CLIENT = path.join(PACKAGE_DIR, 'packages', 'panel', 'client.js');
export const STORAGE_KEY = 'dsh.piano.mappings.v1';
export const COOKIE_NAME = 'dsh_piano_mappings_v1';
export const CHANGED_EVENT = 'dsh-piano:mappings-changed';
export const PRESENCE_PING = 'dsh-piano:presence-ping';
export const PRESENCE_ACK = 'dsh-piano:presence-ack';
export const CONCEPT_ENTER = 'dsh-piano:concept-enter';
export const CONCEPT_ACK = 'dsh-piano:concept-ack';
export const DEFAULT_MAPPINGS = Object.freeze([
  { id: 'default-new-session', notes: '1234', command: 'session.new' },
  { id: 'default-compact', notes: '5671', command: 'session.compact' },
  { id: 'default-stop', notes: '1351', command: 'session.stop' },
  { id: 'default-market', notes: '2462', command: 'plugins.open' },
  { id: 'default-files', notes: '3573', command: 'workspace.files' },
  { id: 'default-model', notes: '1155', command: 'model.picker' },
  { id: 'default-usage', notes: '7654', command: 'usage.open' },
]);

export function createClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout(fn, delay) {
      const id = nextId++;
      timers.set(id, { fn, at: now + Math.max(0, Number(delay) || 0), interval: null });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    setInterval(fn, delay) {
      const id = nextId++;
      const period = Math.max(1, Number(delay) || 1);
      timers.set(id, { fn, at: now + period, interval: period });
      return id;
    },
    clearInterval(id) {
      timers.delete(id);
    },
    advance(ms) {
      const target = now + ms;
      for (let guard = 0; guard < 10000; guard += 1) {
        let chosen = null;
        for (const [id, timer] of timers) {
          if (timer.at > target) continue;
          if (!chosen || timer.at < chosen.timer.at) chosen = { id, timer };
        }
        if (!chosen) break;
        now = chosen.timer.at;
        if (chosen.timer.interval !== null) chosen.timer.at = now + chosen.timer.interval;
        else timers.delete(chosen.id);
        chosen.timer.fn();
      }
      now = target;
    },
    pendingCount: () => timers.size,
  };
}

export function createCookieJar() {
  const jar = new Map();
  return {
    jar,
    read() {
      return Array.from(jar.entries()).map(([key, value]) => `${key}=${value}`).join('; ');
    },
    write(value) {
      const parts = String(value).split(';');
      const first = parts[0];
      const at = first.indexOf('=');
      if (at <= 0) return;
      const name = first.slice(0, at).trim();
      const raw = first.slice(at + 1).trim();
      const expired = parts.slice(1).some((part) => /^\s*Max-Age\s*=\s*0\s*$/i.test(part));
      if (raw.length === 0 || expired) jar.delete(name);
      else jar.set(name, raw);
    },
  };
}

export function createLocalStorage() {
  const map = new Map();
  return {
    map,
    throwOnSet: false,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      if (this.throwOnSet) throw new Error('quota');
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

export class FakeEventTarget {
  constructor() {
    this._listeners = new Map();
  }

  addEventListener(type, listener, options) {
    const capture = typeof options === 'boolean' ? options : Boolean(options && options.capture);
    const list = this._listeners.get(type) || [];
    list.push({ listener, capture });
    this._listeners.set(type, list);
  }

  removeEventListener(type, listener, options) {
    const capture = typeof options === 'boolean' ? options : Boolean(options && options.capture);
    const list = this._listeners.get(type) || [];
    this._listeners.set(type, list.filter((entry) => !(entry.listener === listener && entry.capture === capture)));
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this;
    for (const entry of [...(this._listeners.get(event.type) || [])]) {
      entry.listener.call(this, event);
      if (event._immediateStopped) break;
    }
    return !event._defaultPrevented;
  }

  listenerCount(type) {
    return (this._listeners.get(type) || []).length;
  }
}

export class FakeCustomEvent {
  constructor(type, init) {
    this.type = type;
    this.detail = init && 'detail' in init ? init.detail : null;
    this.target = null;
    this._defaultPrevented = false;
    this._immediateStopped = false;
    this.defaultPrevented = false;
  }

  preventDefault() {
    this.defaultPrevented = true;
    this._defaultPrevented = true;
  }

  stopPropagation() {}

  stopImmediatePropagation() {
    this._immediateStopped = true;
  }

  composedPath() {
    return this.target ? [this.target] : [];
  }
}

export class FakeKeyEvent extends FakeCustomEvent {
  constructor(type, init = {}) {
    super(type, {});
    this.code = init.code || '';
    this.key = init.key === undefined ? '' : init.key;
    this.repeat = Boolean(init.repeat);
    this.isComposing = Boolean(init.isComposing);
    this.ctrlKey = Boolean(init.ctrlKey);
    this.altKey = Boolean(init.altKey);
    this.metaKey = Boolean(init.metaKey);
    this.shiftKey = Boolean(init.shiftKey);
    this._path = init.path || null;
  }

  composedPath() {
    if (this._path) return this._path;
    return this.target ? [this.target] : [];
  }
}

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.events = [];
  }

  setValueAtTime(value, time) {
    this.value = value;
    this.events.push(['set', value, time]);
  }

  exponentialRampToValueAtTime(value, time) {
    this.value = value;
    this.events.push(['exp', value, time]);
  }

  linearRampToValueAtTime(value, time) {
    this.value = value;
    this.events.push(['lin', value, time]);
  }
}

class FakeGain {
  constructor() {
    this.gain = new FakeParam(1);
  }

  connect() {
    return this;
  }
}

class FakeOscillator {
  constructor(context) {
    this.context = context;
    this.type = 'sine';
    this.frequency = new FakeParam(440);
    this.detune = new FakeParam(0);
  }

  connect() {
    return this;
  }

  start(time) {
    this.startedAt = time;
    this.context.startedOscillators.push(this);
  }

  stop(time) {
    this.stoppedAt = time;
  }
}

class FakeBiquad {
  constructor() {
    this.type = 'lowpass';
    this.frequency = new FakeParam(350);
    this.Q = { value: 0 };
  }

  connect() {
    return this;
  }
}

export class FakeAudioContext {
  constructor(options) {
    this.options = options;
    this.state = 'suspended';
    this.currentTime = 10;
    this.destination = {};
    this.startedOscillators = [];
    this.resumeCalls = 0;
    this.closeCalls = 0;
    FakeAudioContext.instances.push(this);
  }

  createGain() {
    return new FakeGain();
  }

  createOscillator() {
    return new FakeOscillator(this);
  }

  createBiquadFilter() {
    return new FakeBiquad();
  }

  resume() {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  close() {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}
FakeAudioContext.instances = [];

export class FakeStyleElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.id = '';
    this.textContent = '';
    this.parentNode = null;
    this.nodeType = 1;
  }
}

export function createDocument(cookieJar) {
  const doc = new FakeEventTarget();
  const styles = [];
  const head = {
    children: styles,
    appendChild(node) {
      styles.push(node);
      node.parentNode = head;
      return node;
    },
    removeChild(node) {
      const index = styles.indexOf(node);
      if (index >= 0) styles.splice(index, 1);
      node.parentNode = null;
      return node;
    },
  };
  doc.head = head;
  doc.documentElement = {
    appendChild(node) {
      return head.appendChild(node);
    },
  };
  doc.activeElement = null;
  doc.querySelectorHandler = () => [];
  doc.querySelectorAll = (selector) => doc.querySelectorHandler(selector);
  doc.querySelector = (selector) => doc.querySelectorAll(selector)[0] || null;
  doc.getElementById = (id) => styles.find((node) => node.id === id) || null;
  doc.createElement = (tagName) => new FakeStyleElement(tagName);
  Object.defineProperty(doc, 'cookie', {
    get: () => cookieJar.read(),
    set: (value) => cookieJar.write(value),
  });
  return doc;
}

export function createEnvironment(options = {}) {
  const clock = createClock();
  const cookieJar = options.cookieJar || createCookieJar();
  const localStorage = options.localStorage || createLocalStorage();
  const document = createDocument(cookieJar);
  const window = new FakeEventTarget();
  Object.assign(window, {
    localStorage,
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
    AudioContext: FakeAudioContext,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ visibility: 'visible', display: 'block', opacity: '1' }),
  });
  FakeAudioContext.instances.length = 0;
  const sandbox = {
    window,
    document,
    localStorage,
    console,
    Crypto: globalThis.crypto,
    crypto: globalThis.crypto,
    performance: { now: () => clock.now() },
    setTimeout: (fn, delay) => clock.setTimeout(fn, delay),
    clearTimeout: (id) => clock.clearTimeout(id),
    setInterval: (fn, delay) => clock.setInterval(fn, delay),
    clearInterval: (id) => clock.clearInterval(id),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    CustomEvent: FakeCustomEvent,
    Event: FakeCustomEvent,
    Date,
    Math,
    JSON,
  };
  const context = vm.createContext(sandbox);
  return { clock, cookieJar, localStorage, document, window, sandbox, context };
}

export function createReactHarness() {
  const react = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) };
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = { current: initial };
      return hooks[index];
    },
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = { value: typeof initial === 'function' ? initial() : initial };
      const set = (value) => {
        const hook = hooks[index];
        hook.value = typeof value === 'function' ? value(hook.value) : value;
      };
      return [hooks[index].value, set];
    },
    useEffect(fn, deps) {
      const index = cursor++;
      pendingEffects.push({ index, fn, deps });
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      return getSnapshot();
    },
  };
  let hooks = [];
  let cursor = 0;
  let pendingEffects = [];
  let rendered = false;

  const sameDeps = (left, right) => {
    if (!left || !right || left.length !== right.length) return false;
    return left.every((value, index) => Object.is(value, right[index]));
  };

  return {
    react,
    render(Component, props = {}) {
      cursor = 0;
      pendingEffects = [];
      rendered = true;
      const tree = Component(props);
      return {
        tree,
        flushEffects() {
          for (const effect of pendingEffects) {
            const previous = hooks[effect.index];
            if (previous && typeof previous.cleanup === 'function') previous.cleanup();
            if (previous && previous.deps && sameDeps(previous.deps, effect.deps)) continue;
            const cleanup = effect.fn();
            hooks[effect.index] = { deps: effect.deps, cleanup };
          }
          pendingEffects = [];
        },
      };
    },
    unmount() {
      for (const hook of hooks) {
        if (hook && typeof hook.cleanup === 'function') hook.cleanup();
      }
      hooks = [];
      rendered = false;
    },
    reset() {
      hooks = [];
      cursor = 0;
      pendingEffects = [];
      rendered = false;
    },
  };
}

export function findNodes(tree, predicate) {
  const found = [];
  const visit = (node) => {
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (typeof node !== 'object') return;
    if (node.type && predicate(node)) found.push(node);
    if (Array.isArray(node.children)) for (const child of node.children) visit(child);
  };
  visit(tree);
  return found;
}

export function textOf(tree) {
  const parts = [];
  const visit = (node) => {
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (typeof node === 'string' || typeof node === 'number') {
      parts.push(String(node));
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (typeof node !== 'object') return;
    if (Array.isArray(node.children)) for (const child of node.children) visit(child);
  };
  visit(tree);
  return parts.join(' ');
}

export function buttonByText(tree, label) {
  const matches = findNodes(tree, (node) => {
    return node.type === 'button' && node.children.some((child) => child === label);
  });
  return matches[0];
}

export function inputByAria(tree, label) {
  return findNodes(tree, (node) => {
    const type = node.type;
    return (type === 'input' || type === 'select' || type === 'textarea')
      && node.props['aria-label'] === label;
  })[0];
}

export function makeButton(options) {
  const button = {
    nodeType: 1,
    tagName: 'BUTTON',
    disabled: false,
    textContent: options.text || '',
    clicks: 0,
    getAttribute(name) {
      if (name === 'aria-label') return options.label ?? null;
      if (name === 'title') return options.title ?? null;
      return options.attrs && Object.prototype.hasOwnProperty.call(options.attrs, name) ? options.attrs[name] : null;
    },
    getBoundingClientRect() {
      return options.visible === false
        ? { width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 }
        : { width: 96, height: 30, left: 0, top: 0, right: 96, bottom: 30 };
    },
    closest() {
      return null;
    },
    click() {
      button.clicks += 1;
      if (options.onClick) options.onClick();
    },
    classList: {
      add() {},
      remove() {},
    },
  };
  return button;
}

export function createFakeSlots() {
  const slots = {
    registrations: [],
    mainKeys: [],
    settingsSections: [],
    inject(_name, callback) {
      const cleanup = callback();
      return typeof cleanup === 'function' ? cleanup : () => {};
    },
    register(options, component) {
      const record = { options, component, active: true };
      slots.registrations.push(record);
      return () => {
        record.active = false;
      };
    },
    entries(name) {
      if (name === 'main') return slots.mainKeys.map((key) => ({ options: { key } }));
      if (name === 'settings.section') return slots.settingsSections.map((key) => ({ options: { id: key } }));
      return [];
    },
  };
  return slots;
}

export function createFakeCtx(slots, locale, services) {
  const effects = [];
  const ctx = {
    slots,
    get(name) {
      if (name === 'slots') return slots;
      if (name === 'locale') return locale;
      return services[name];
    },
    effect(fn, label) {
      const cleanup = fn();
      effects.push({ label, cleanup });
      return () => {
        if (typeof cleanup === 'function') cleanup();
      };
    },
  };
  return {
    ctx,
    effects,
    dispose() {
      for (const effect of [...effects].reverse()) {
        if (typeof effect.cleanup === 'function') effect.cleanup();
      }
      effects.length = 0;
    },
  };
}

export function createLocale(language = 'zh') {
  const listeners = new Set();
  return {
    getLocale: () => ({ active: language }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function loadClient(file, env, reactHarness) {
  let registration = null;
  env.sandbox.__ModuleLoader__ = {
    load(value) {
      registration = value;
    },
  };
  env.window.__ModuleLoader__ = env.sandbox.__ModuleLoader__;
  vm.runInContext(fs.readFileSync(file, 'utf8'), env.context, { filename: file });
  assert.ok(registration, `ModuleLoader registration missing for ${file}`);
  const plugin = registration.factory((id) => {
    if (id === 'react') return reactHarness.react;
    throw new Error(`Unexpected browser module request: ${id}`);
  });
  return { registration, plugin };
}

export function createMainServices(options = {}) {
  const calls = {
    newSession: 0,
    compact: [],
    remote: [],
    settings: [],
    panels: [],
    files: [],
    recording: [],
  };
  const services = {
    uiWorkspace: {
      startSession() {
        calls.newSession += 1;
      },
    },
    sessions: {
      list: {
        getSnapshot: () => ({
          byId: {
            s1: { id: 's1', retainedBy: { mainView: 1 } },
            s2: { id: 's2', retainedBy: { mainView: 0 } },
          },
        }),
      },
    },
    remote: {
      commands: {
        async execute(sessionId, line, attachments) {
          calls.remote.push({ sessionId, line, attachments });
          return { ok: true, value: { result: { kind: 'success', text: 'ok' } } };
        },
      },
    },
    settingsNavigation: {
      open(target) {
        calls.settings.push(target);
      },
    },
    sidebarRight: {
      openTab(kind) {
        calls.files.push(kind);
      },
    },
    layout: {
      selectPanel(key) {
        calls.panels.push(key);
      },
    },
    shortcuts: {
      recording(active) {
        calls.recording.push(active);
        return Promise.resolve();
      },
    },
    ...(options.services || {}),
  };
  return { services, calls };
}

export function createMainHarness(options = {}) {
  const env = createEnvironment(options.envOptions);
  const react = createReactHarness();
  const loaded = loadClient(SHORTCUT_CLIENT, env, react);
  const slots = createFakeSlots();
  slots.mainKeys = options.mainKeys || ['dsh-market', 'token-usage'];
  const locale = createLocale(options.language || 'zh');
  const mainServices = createMainServices(options);
  const fake = createFakeCtx(slots, locale, mainServices.services);
  loaded.plugin.apply(fake.ctx);
  return {
    env,
    react,
    loaded,
    slots,
    locale,
    ctx: fake.ctx,
    calls: mainServices.calls,
    dispose: fake.dispose,
    overlay() {
      assert.equal(slots.registrations.length, 1);
      return slots.registrations[0];
    },
    renderOverlay() {
      return react.render(slots.registrations[0].component, {});
    },
    press(digit, options = {}) {
      const event = new FakeKeyEvent('keydown', {
        code: options.code || `Digit${digit}`,
        key: options.key === undefined ? String(digit) : options.key,
        repeat: options.repeat,
        ctrlKey: options.ctrlKey,
        altKey: options.altKey,
        metaKey: options.metaKey,
        shiftKey: options.shiftKey,
        path: options.path,
      });
      if (options.target) event.target = options.target;
      env.window.dispatchEvent(event);
      return event;
    },
    pressSequence(notes, gapMs = 150) {
      for (const digit of notes) {
        env.clock.advance(gapMs);
        this.press(Number(digit));
      }
    },
  };
}

export function createPanelHarness(options = {}) {
  const env = createEnvironment(options.envOptions);
  const react = createReactHarness();
  const loaded = loadClient(PANEL_CLIENT, env, react);
  const slots = createFakeSlots();
  const locale = createLocale(options.language || 'zh');
  const fake = createFakeCtx(slots, locale, options.services || {});
  loaded.plugin.apply(fake.ctx);
  return {
    env,
    react,
    loaded,
    slots,
    locale,
    ctx: fake.ctx,
    dispose: fake.dispose,
    panel() {
      const record = slots.registrations.find((entry) => entry.options.name === 'main');
      assert.ok(record, 'main panel registration missing');
      return record;
    },
    sidebar() {
      const record = slots.registrations.find((entry) => entry.options.name === 'sidebar.panellist');
      assert.ok(record, 'sidebar registration missing');
      return record;
    },
    render() {
      return react.render(this.panel().component, {});
    },
  };
}

export function readStoredMappings(env) {
  const raw = env.localStorage.getItem('dsh.piano.mappings.v1');
  return raw ? JSON.parse(raw) : null;
}
