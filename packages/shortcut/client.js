/**
 * DSH Piano Shortcut — browser half.
 *
 * Normal mode is deliberately invisible: one capturing key listener owns the
 * 1–7 note input only outside editable controls, one Web Audio graph synthesizes
 * the scale, and one shell.overlay entry owns the transient toast. The same
 * overlay also owns the full-screen concept stage. Concept mode is entered from
 * the companion panel, never from a floating button.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-piano-shortcut',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useSyncExternalStore } = React;

    /* ================================================================== *
     * 1. Protocol and copy
     * ================================================================== */

    const STORAGE_KEY = 'dsh.piano.mappings.v1';
    const COOKIE_NAME = 'dsh_piano_mappings_v1';
    const CHANGED_EVENT = 'dsh-piano:mappings-changed';
    const PRESENCE_PING = 'dsh-piano:presence-ping';
    const PRESENCE_ACK = 'dsh-piano:presence-ack';
    const CONCEPT_ENTER = 'dsh-piano:concept-enter';
    const CONCEPT_ACK = 'dsh-piano:concept-ack';
    const NINJA_ENTER = 'dsh-piano:ninja-enter';
    const NINJA_ACK = 'dsh-piano:ninja-ack';
    const NINJA_DURATION_MS = 30000;
    const TIMBRES = Object.freeze({
      piano: {
        filterFreq: 2800,
        filterQ: 0.45,
        attack: 0.006,
        decay: 0.22,
        sustain: 0.42,
        release: 0.55,
        sustainHold: 1.45,
        peak: 0.24,
        partials: [
          { type: 'triangle', ratio: 1, gain: 0.72, detune: -1.5 },
          { type: 'sine', ratio: 1, gain: 0.35, detune: 1.5 },
          { type: 'sine', ratio: 2, gain: 0.2, detune: 0 },
          { type: 'sine', ratio: 3, gain: 0.075, detune: 2 },
          { type: 'sine', ratio: 4, gain: 0.025, detune: -1 },
        ],
      },
      musicbox: {
        filterFreq: 5200,
        filterQ: 0.8,
        attack: 0.003,
        decay: 0.35,
        sustain: 0.18,
        release: 1.1,
        sustainHold: 1.8,
        peak: 0.22,
        partials: [
          { type: 'sine', ratio: 1, gain: 0.65, detune: 0 },
          { type: 'sine', ratio: 2, gain: 0.3, detune: 2 },
          { type: 'sine', ratio: 4, gain: 0.14, detune: -2 },
          { type: 'sine', ratio: 5.5, gain: 0.05, detune: 0 },
        ],
      },
      synth: {
        filterFreq: 2200,
        filterQ: 1.4,
        attack: 0.025,
        decay: 0.18,
        sustain: 0.62,
        release: 0.42,
        sustainHold: 1.15,
        peak: 0.16,
        partials: [
          { type: 'sawtooth', ratio: 1, gain: 0.32, detune: -5 },
          { type: 'triangle', ratio: 1, gain: 0.45, detune: 5 },
          { type: 'sine', ratio: 0.5, gain: 0.22, detune: 0 },
        ],
      },
    });
    const TIMBRE_IDS = ['piano', 'musicbox', 'synth'];
    const NINJA_FRUITS = Object.freeze([
      { name: '🍎', note: 0, label: 'Do', color: '#ff5252' },
      { name: '🍊', note: 2, label: 'Re', color: '#ff9800' },
      { name: '🍋', note: 4, label: 'Mi', color: '#ffeb3b' },
      { name: '🥝', note: 5, label: 'Fa', color: '#69f0ae' },
      { name: '🫐', note: 7, label: 'Sol', color: '#40c4ff' },
      { name: '🍇', note: 9, label: 'La', color: '#ab47bc' },
      { name: '🍓', note: 11, label: 'Si', color: '#ff4081' },
    ]);
    const TRIGGER_WINDOW_MS = 1500;
    const MAX_NOTE_GAP_MS = 400;
    const ENTER_MS = 900;
    const EXIT_MS = 680;
    const MAX_MAPPINGS = 64;
    const MAX_NOTES = 8;
    const COMMAND_IDS = [
      'session.new',
      'session.compact',
      'session.stop',
      'plugins.open',
      'workspace.files',
      'model.picker',
      'usage.open',
    ];

    const DEFAULT_MAPPINGS = Object.freeze([
      { id: 'default-new-session', notes: '1234', command: 'session.new' },
      { id: 'default-compact', notes: '5671', command: 'session.compact' },
      { id: 'default-stop', notes: '1351', command: 'session.stop' },
      { id: 'default-market', notes: '2462', command: 'plugins.open' },
      { id: 'default-files', notes: '3573', command: 'workspace.files' },
      { id: 'default-model', notes: '1155', command: 'model.picker' },
      { id: 'default-usage', notes: '7654', command: 'usage.open' },
    ]);

    /** White-key semitone index inside one C4–B4 octave: Do Re Mi Fa Sol La Si. */
    const WHITE_NOTES = [0, 2, 4, 5, 7, 9, 11];
    const NOTE_FREQUENCIES = [
      261.63, 277.18, 293.66, 311.13, 329.63, 349.23,
      369.99, 392.0, 415.3, 440.0, 466.16, 493.88,
    ];
    const CONCEPT_WHITE = [
      { note: 0, digit: '1', label: 'Do' },
      { note: 2, digit: '2', label: 'Re' },
      { note: 4, digit: '3', label: 'Mi' },
      { note: 5, digit: '4', label: 'Fa' },
      { note: 7, digit: '5', label: 'Sol' },
      { note: 9, digit: '6', label: 'La' },
      { note: 11, digit: '7', label: 'Si' },
    ];
    const BLACK_WIDTH = (100 / 7) * 0.62;
    const CONCEPT_BLACK = [
      { note: 1, letter: 'Q', left: (100 / 7) * 1 - BLACK_WIDTH / 2 },
      { note: 3, letter: 'W', left: (100 / 7) * 2 - BLACK_WIDTH / 2 },
      { note: 6, letter: 'E', left: (100 / 7) * 4 - BLACK_WIDTH / 2 },
      { note: 8, letter: 'R', left: (100 / 7) * 5 - BLACK_WIDTH / 2 },
      { note: 10, letter: 'T', left: (100 / 7) * 6 - BLACK_WIDTH / 2 },
    ];
    const CONCEPT_BLACK_KEYS = Object.freeze({ KeyQ: 1, KeyW: 3, KeyE: 6, KeyR: 8, KeyT: 10 });

    const COPY = {
      zh: {
        title: 'DSH 音阶快捷指令',
        commands: {
          'session.new': '开启新对话',
          'session.compact': '压缩上下文',
          'session.stop': '停止输出',
          'plugins.open': '打开插件市场',
          'workspace.files': '打开工作区/文件列表',
          'model.picker': '打开模型选择器',
          'usage.open': '打开统计/用量面板',
        },
        triggered: (label) => `已触发：${label}`,
        notExecuted: (label, reason) => `已触发：${label} · 未执行：${reason}`,
        compactResult: (text) => `压缩上下文：${text}`,
        customLabel: (line) => `自定义命令 ${line}`,
        errors: {
          noSession: '请先打开一个对话',
          noCommandApi: '当前环境没有可用的 DSH 命令接口',
          commandFailed: 'DSH 命令执行失败',
          unknownCommand: '当前会话不支持该命令',
          noStop: '当前没有正在生成的回复，或未找到停止生成按钮',
          noPlugins: '未找到插件市场或插件管理页面',
          noFiles: '请先打开一个对话，或先打开工作区文件入口',
          noModel: '请先打开一个对话，再打开模型选择器',
          noUsage: '未找到可用的统计/用量面板',
        },
        conceptTitle: '概念演奏模式',
        conceptHintPlay: '1 – 7 弹奏  ·  点按琴键',
        conceptHintExit: 'ESC 退出',
        ninjaTitle: '水果忍者音阶模式',
        ninjaHint: (sec, score) => `划开水果演奏音阶  ·  剩余 ${sec}s  ·  切开 ${score}`,
        keyAriaWhite: (name, digit) => `${name}，数字键 ${digit}`,
        keyAriaBlack: (name, letter) => `${name}，${letter} 键`,
        blackNames: { 1: '升 Do', 3: '升 Re', 6: '升 Fa', 8: '升 Sol', 10: '升 La' },
      },
      en: {
        title: 'DSH Piano Shortcut',
        commands: {
          'session.new': 'Start a new chat',
          'session.compact': 'Compact the context',
          'session.stop': 'Stop generating',
          'plugins.open': 'Open Plugin Market',
          'workspace.files': 'Open Workspace / Files',
          'model.picker': 'Open model selector',
          'usage.open': 'Open Usage / Stats panel',
        },
        triggered: (label) => `Triggered: ${label}`,
        notExecuted: (label, reason) => `Triggered: ${label} · not executed: ${reason}`,
        compactResult: (text) => `Compact context: ${text}`,
        customLabel: (line) => `custom command ${line}`,
        errors: {
          noSession: 'Open a conversation first',
          noCommandApi: 'The DSH command interface is not available',
          commandFailed: 'The DSH command failed',
          unknownCommand: 'This conversation does not support that command',
          noStop: 'No active response to stop, or the Stop button was not found',
          noPlugins: 'No Plugin Market or Plugins page was found',
          noFiles: 'Open a conversation or a workspace-files entry first',
          noModel: 'Open a conversation before opening the model selector',
          noUsage: 'No usage or stats panel was found',
        },
        conceptTitle: 'Concept performance mode',
        conceptHintPlay: '1 – 7 to play  ·  tap the keys',
        conceptHintExit: 'ESC to exit',
        ninjaTitle: 'Fruit Ninja scale mode',
        ninjaHint: (sec, score) => `Slice fruits to play  ·  ${sec}s left  ·  sliced ${score}`,
        keyAriaWhite: (name, digit) => `${name}, number key ${digit}`,
        keyAriaBlack: (name, letter) => `${name}, ${letter} key`,
        blackNames: { 1: 'C sharp', 3: 'D sharp', 6: 'F sharp', 8: 'G sharp', 10: 'A sharp' },
      },
    };

    function localeId(locale) {
      try {
        const snapshot = locale && typeof locale.getLocale === 'function' ? locale.getLocale() : null;
        if (typeof snapshot === 'string') return snapshot;
        if (snapshot && typeof snapshot === 'object') {
          return String(snapshot.active || snapshot.locale || snapshot.id || snapshot.localeId || '');
        }
      } catch {
        /* a missing or loading locale falls back to Chinese */
      }
      return '';
    }

    function pickCopy(locale) {
      return /^en/i.test(localeId(locale)) ? COPY.en : COPY.zh;
    }

    function hueForNote(noteIndex) {
      return (185 + noteIndex * 31) % 360;
    }

    /* ================================================================== *
     * 2. Local mapping storage
     * ================================================================== */

    function makeId() {
      try {
        if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
          return `m-${globalThis.crypto.randomUUID()}`;
        }
      } catch {
        /* fall through */
      }
      return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    function cloneDefaults() {
      return DEFAULT_MAPPINGS.map((entry) => ({ ...entry }));
    }

    function normalizeNotes(value) {
      if (Array.isArray(value)) value = value.join('');
      if (typeof value !== 'string') return '';
      return value.replace(/[^1-7]/g, '').slice(0, MAX_NOTES);
    }

    function notesAreValid(notes) {
      return typeof notes === 'string' && notes.length >= 2 && notes.length <= MAX_NOTES && /^[1-7]+$/.test(notes);
    }

    function normalizeCommand(value) {
      if (typeof value !== 'string') return '';
      const trimmed = value.trim();
      if (COMMAND_IDS.includes(trimmed)) return trimmed;
      if (!trimmed.startsWith('slash:')) return '';
      const line = trimmed.slice(6).trim();
      if (line.length < 2 || line.length > 160 || !line.startsWith('/') || /[\r\n]/.test(line)) return '';
      return `slash:${line}`;
    }

    function sanitizeMappings(raw) {
      if (!Array.isArray(raw)) return cloneDefaults();
      const out = [];
      const notesSeen = new Set();
      const ids = new Set();
      for (const item of raw) {
        if (out.length >= MAX_MAPPINGS) break;
        if (!item || typeof item !== 'object') continue;
        const notes = normalizeNotes(item.notes);
        if (!notesAreValid(notes) || notesSeen.has(notes)) continue;
        const command = normalizeCommand(item.command);
        if (!command) continue;
        let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 100) : makeId();
        while (ids.has(id)) id = makeId();
        ids.add(id);
        notesSeen.add(notes);
        out.push({ id, notes, command });
      }
      return out;
    }

    const COOKIE_CHUNK_PREFIX = `${COOKIE_NAME}__chunk_`;

    function readAllCookiePairs() {
      const pairs = [];
      try {
        for (const part of String(document.cookie || '').split(';')) {
          const at = part.indexOf('=');
          if (at < 0) continue;
          const name = part.slice(0, at).trim();
          const value = part.slice(at + 1).trim();
          if (name && value) pairs.push({ name, value });
        }
      } catch {
        /* cookie access can be refused; localStorage remains available */
      }
      return pairs;
    }

    function readCookie(name) {
      const pairs = readAllCookiePairs();
      const pair = pairs.find((candidate) => candidate.name === name);
      if (!pair) return null;
      try {
        return decodeURIComponent(pair.value);
      } catch {
        return null;
      }
    }

    function readCookiePayloads() {
      const payloads = [];
      const chunks = [];
      for (const pair of readAllCookiePairs()) {
        if (!pair.name.startsWith(COOKIE_CHUNK_PREFIX)) continue;
        const suffix = pair.name.slice(COOKIE_CHUNK_PREFIX.length);
        if (!/^\d+$/.test(suffix)) continue;
        const index = Number(suffix);
        if (Number.isInteger(index) && index >= 0) chunks[index] = pair.value;
      }
      if (chunks.length > 0) {
        let contiguous = true;
        for (let index = 0; index < chunks.length; index += 1) {
          if (typeof chunks[index] !== 'string' || chunks[index].length === 0) {
            contiguous = false;
            break;
          }
        }
        if (contiguous) {
          try {
            payloads.push(decodeURIComponent(chunks.join('')));
          } catch {
            /* a broken chunk falls back to the single-cookie copy */
          }
        }
      }
      const single = readCookie(COOKIE_NAME);
      if (single !== null) payloads.push(single);
      return payloads;
    }

    function parseEnvelope(text) {
      if (typeof text !== 'string' || text.length === 0) return null;
      try {
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || !Array.isArray(data.mappings)) return null;
        const savedAt = typeof data.savedAt === 'number' && Number.isFinite(data.savedAt) ? data.savedAt : 0;
        return { savedAt, mappings: sanitizeMappings(data.mappings) };
      } catch {
        return null;
      }
    }

    function loadMappings() {
      const candidates = [];
      try {
        const local = parseEnvelope(window.localStorage.getItem(STORAGE_KEY));
        if (local) candidates.push(local);
      } catch {
        /* storage can be disabled */
      }
      try {
        for (const payload of readCookiePayloads()) {
          const cookie = parseEnvelope(payload);
          if (cookie) candidates.push(cookie);
        }
      } catch {
        /* ignore */
      }
      if (candidates.length === 0) return cloneDefaults();
      candidates.sort((a, b) => b.savedAt - a.savedAt);
      return candidates[0].mappings;
    }

    function sameMappings(left, right) {
      if (left === right) return true;
      if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
      for (let index = 0; index < left.length; index += 1) {
        const a = left[index];
        const b = right[index];
        if (a.id !== b.id || a.notes !== b.notes || a.command !== b.command) return false;
      }
      return true;
    }

    function labelForMapping(mapping, copy) {
      if (mapping.command.startsWith('slash:')) return copy.customLabel(mapping.command.slice(6));
      return copy.commands[mapping.command] || mapping.command;
    }

    /* ================================================================== *
     * 3. Web Audio scale synthesis
     * ================================================================== */

    function createAudioEngine() {
      let context = null;
      let master = null;
      let compressor = null;
      const LOOKAHEAD_SEC = 0.002;
      let settings = { volume: 0.8, timbre: 'piano', sustain: false };

      function tryResume(audio) {
        if (!audio) return;
        const state = audio.state;
        if (state !== 'suspended' && state !== 'interrupted') return;
        if (typeof audio.resume !== 'function') return;
        try {
          const resumed = audio.resume();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
        } catch {
          /* next key gesture retries silently */
        }
      }

      function ensureContext() {
        if (context && context.state !== 'closed') return context;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        try {
          context = new Ctor({ latencyHint: 'interactive' });
          master = context.createGain();
          master.gain.value = settings.volume;
          if (typeof context.createDynamicsCompressor === 'function') {
            compressor = context.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.knee.value = 18;
            compressor.ratio.value = 4;
            compressor.attack.value = 0.003;
            compressor.release.value = 0.12;
            master.connect(compressor);
            compressor.connect(context.destination);
          } else {
            compressor = null;
            master.connect(context.destination);
          }
          return context;
        } catch {
          context = null;
          master = null;
          compressor = null;
          return null;
        }
      }

      function warmup() {
        const audio = ensureContext();
        if (!audio) return false;
        tryResume(audio);
        return true;
      }

      function configure(next) {
        if (!next || typeof next !== 'object') return;
        if (typeof next.volume === 'number' && Number.isFinite(next.volume)) {
          settings.volume = Math.max(0, Math.min(1, next.volume));
          if (master && master.gain) {
            try {
              master.gain.setValueAtTime(settings.volume, context ? context.currentTime : 0);
            } catch {
              master.gain.value = settings.volume;
            }
          }
        }
        if (typeof next.timbre === 'string' && TIMBRE_IDS.includes(next.timbre)) {
          settings.timbre = next.timbre;
        }
        if (typeof next.sustain === 'boolean') {
          settings.sustain = next.sustain;
        }
      }

      function scheduleNote(audio, destination, noteIndex, startAt, rich, opts) {
        const timbreName = (opts && opts.timbre) || settings.timbre;
        const spec = TIMBRES[timbreName] || TIMBRES.piano;
        const useSustain = opts && typeof opts.sustain === 'boolean' ? opts.sustain : settings.sustain;
        const frequency = NOTE_FREQUENCIES[Math.max(0, Math.min(NOTE_FREQUENCIES.length - 1, noteIndex))];
        const attack = spec.attack;
        const decay = spec.decay;
        const sustainLevel = Math.max(0.0001, spec.peak * spec.sustain);
        const hold = useSustain ? spec.sustainHold : (rich ? 0.55 : 0.25);
        const release = useSustain ? spec.release * 1.45 : spec.release;
        const total = attack + decay + hold + release;
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(rich ? spec.filterFreq : Math.max(1400, spec.filterFreq * 0.8), startAt);
        filter.Q.value = spec.filterQ;
        const envelope = audio.createGain();
        envelope.gain.setValueAtTime(0.0001, startAt);
        envelope.gain.linearRampToValueAtTime(rich ? spec.peak : spec.peak * 0.72, startAt + attack);
        envelope.gain.exponentialRampToValueAtTime(sustainLevel, startAt + attack + decay);
        envelope.gain.setValueAtTime(sustainLevel, startAt + attack + decay + hold);
        envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + total);
        filter.connect(envelope);
        envelope.connect(destination);
        for (const partial of spec.partials) {
          const oscillator = audio.createOscillator();
          oscillator.type = partial.type;
          oscillator.frequency.setValueAtTime(frequency * partial.ratio, startAt);
          if (oscillator.detune) oscillator.detune.setValueAtTime(partial.detune, startAt);
          const gain = audio.createGain();
          gain.gain.setValueAtTime(partial.gain, startAt);
          oscillator.connect(gain);
          gain.connect(filter);
          oscillator.start(startAt);
          oscillator.stop(startAt + total + 0.05);
        }
        return total;
      }

      function play(noteIndex, rich, opts) {
        try {
          const audio = ensureContext();
          if (!audio || !master) return false;
          tryResume(audio);
          const now = audio.currentTime + LOOKAHEAD_SEC;
          scheduleNote(audio, master, noteIndex, now, rich, opts);
          return true;
        } catch {
          return false;
        }
      }

      function click() {
        try {
          const audio = ensureContext();
          if (!audio || !master) return;
          tryResume(audio);
          const now = audio.currentTime + LOOKAHEAD_SEC;
          const osc = audio.createOscillator();
          const env = audio.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(1040, now);
          osc.frequency.exponentialRampToValueAtTime(520, now + 0.03);
          env.gain.setValueAtTime(0.0001, now);
          env.gain.linearRampToValueAtTime(0.18, now + 0.004);
          env.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
          osc.connect(env);
          env.connect(master);
          osc.start(now);
          osc.stop(now + 0.05);
        } catch {
          /* ignore metronome errors */
        }
      }

      async function renderWav(events, opts) {
        const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OfflineCtor || !Array.isArray(events) || events.length === 0) return null;
        const sampleRate = 44100;
        const lastMs = events.reduce((max, ev) => Math.max(max, Number(ev.atMs) || 0), 0);
        const durationSec = Math.max(1.5, lastMs / 1000 + 2.4);
        const offline = new OfflineCtor(1, Math.ceil(durationSec * sampleRate), sampleRate);
        const outGain = offline.createGain();
        outGain.gain.value = settings.volume;
        outGain.connect(offline.destination);
        for (const ev of events) {
          const startAt = Math.max(0, (Number(ev.atMs) || 0) / 1000);
          scheduleNote(offline, outGain, ev.noteIndex, startAt, true, opts);
        }
        const buffer = await offline.startRendering();
        const samples = buffer.getChannelData(0);
        const wav = new ArrayBuffer(44 + samples.length * 2);
        const view = new DataView(wav);
        const writeStr = (offset, str) => {
          for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
        };
        writeStr(0, 'RIFF');
        view.setUint32(4, 36 + samples.length * 2, true);
        writeStr(8, 'WAVE');
        writeStr(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeStr(36, 'data');
        view.setUint32(40, samples.length * 2, true);
        for (let i = 0; i < samples.length; i += 1) {
          const s = Math.max(-1, Math.min(1, samples[i]));
          view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        }
        return new Blob([wav], { type: 'audio/wav' });
      }

      function dispose() {
        const old = context;
        context = null;
        master = null;
        compressor = null;
        if (!old) return;
        try {
          const closed = old.close();
          if (closed && typeof closed.catch === 'function') closed.catch(() => {});
        } catch {
          /* already closed */
        }
      }

      return { warmup, configure, play, click, renderWav, dispose };
    }

    /* ================================================================== *
     * 4. Rainbow particle field for the concept stage
     * ================================================================== */

    function createParticleField(canvas) {
      const g = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      let width = 0;
      let height = 0;
      let dpr = 1;
      let running = false;
      let raf = 0;
      let last = 0;
      const particles = [];
      const rings = [];
      let reduced = false;
      try {
        reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        reduced = false;
      }

      function resize() {
        width = window.innerWidth || 1280;
        height = window.innerHeight || 800;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        if (g) g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      function burst(x, y, noteIndex) {
        if (!g) return;
        const baseHue = hueForNote(noteIndex);
        const count = reduced ? 14 : 46;
        for (let index = 0; index < count; index += 1) {
          const angle = -Math.PI * (0.06 + Math.random() * 0.88);
          const speed = (reduced ? 70 : 140) + Math.random() * (reduced ? 120 : 430);
          const hue = (baseHue + (Math.random() - 0.5) * 175 + 360) % 360;
          const life = 0.72 + Math.random() * (reduced ? 0.3 : 0.92);
          particles.push({
            x,
            y,
            px: x,
            py: y,
            vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 70,
            vy: Math.sin(angle) * speed,
            size: 1.2 + Math.random() * 3.4,
            hue,
            life,
            ttl: life,
            gravity: 400 + Math.random() * 170,
            drag: 0.985,
          });
        }
        const ringCount = reduced ? 1 : 2;
        for (let index = 0; index < ringCount; index += 1) {
          rings.push({
            x,
            y,
            r: 8 + index * 5,
            maxR: 155 + index * 55,
            life: 0,
            ttl: reduced ? 0.45 : 0.72,
            hue: baseHue,
          });
        }
        while (particles.length > 600) particles.shift();
      }

      function tick(timestamp) {
        if (!running) return;
        const dt = Math.min(0.033, last ? (timestamp - last) / 1000 : 0.016);
        last = timestamp;
        if (g) {
          g.clearRect(0, 0, width, height);
          g.globalCompositeOperation = 'lighter';
          for (let index = rings.length - 1; index >= 0; index -= 1) {
            const ring = rings[index];
            ring.life += dt;
            const progress = ring.life / ring.ttl;
            if (progress >= 1) {
              rings.splice(index, 1);
              continue;
            }
            const radius = ring.r + (ring.maxR - ring.r) * (1 - Math.pow(1 - progress, 3));
            g.beginPath();
            g.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
            g.strokeStyle = `hsla(${ring.hue}, 100%, 68%, ${(1 - progress) * 0.55})`;
            g.lineWidth = 2.2 * (1 - progress) + 0.5;
            g.stroke();
          }
          for (let index = particles.length - 1; index >= 0; index -= 1) {
            const particle = particles[index];
            particle.life -= dt;
            if (particle.life <= 0) {
              particles.splice(index, 1);
              continue;
            }
            particle.px = particle.x;
            particle.py = particle.y;
            particle.vy += particle.gravity * dt;
            particle.vx *= particle.drag;
            particle.vy *= particle.drag;
            particle.x += particle.vx * dt;
            particle.y += particle.vy * dt;
            const alpha = Math.max(0, particle.life / particle.ttl);
            const flicker = 0.82 + 0.18 * Math.sin(particle.life * 35 + particle.hue);
            g.lineCap = 'round';
            g.strokeStyle = `hsla(${particle.hue}, 100%, 68%, ${alpha * 0.34})`;
            g.lineWidth = Math.max(0.6, particle.size * 0.9);
            g.beginPath();
            g.moveTo(particle.px - particle.vx * 0.026, particle.py - particle.vy * 0.026);
            g.lineTo(particle.x, particle.y);
            g.stroke();
            g.fillStyle = `hsla(${particle.hue}, 100%, 62%, ${alpha * 0.16 * flicker})`;
            g.beginPath();
            g.arc(particle.x, particle.y, particle.size * 3.1, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = `hsla(${particle.hue}, 100%, 84%, ${alpha * 0.95 * flicker})`;
            g.beginPath();
            g.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
            g.fill();
          }
          g.globalCompositeOperation = 'source-over';
        }
        raf = requestAnimationFrame(tick);
      }

      function start() {
        if (running) return;
        resize();
        running = true;
        last = 0;
        raf = requestAnimationFrame(tick);
      }

      function stop() {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        particles.length = 0;
        rings.length = 0;
        if (g) g.clearRect(0, 0, width, height);
      }

      return { start, stop, burst, resize };
    }

    /* ================================================================== *
     * 5. Command execution: public interfaces first, visible UI click second
     * ================================================================== */

    function service(ctx, name) {
      try {
        return ctx && typeof ctx.get === 'function' ? ctx.get(name) : undefined;
      } catch {
        return undefined;
      }
    }

    function errorMessage(error, fallback) {
      if (error && typeof error.message === 'string' && error.message.trim()) return error.message.trim();
      if (typeof error === 'string' && error.trim()) return error.trim();
      return fallback;
    }

    function activeMainSessionId(ctx) {
      try {
        // The Session Controller keeps the main view's current binding here.
        // A shared list can retain an older mainView Session beside the new
        // one, so the retainedBy scan below is only the fallback.
        const uiSession = (ctx && ctx.uiSession) || service(ctx, 'uiSession');
        const current = uiSession && uiSession.adapter && uiSession.adapter.current;
        const binding = current && typeof current.getSnapshot === 'function' ? current.getSnapshot() : null;
        const key = binding && (binding.key || binding.id);
        if (typeof key === 'string' && key) return key;
      } catch {
        /* the renderer adapter is unavailable in a minimal profile */
      }
      try {
        const sessions = service(ctx, 'sessions');
        const snapshot = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : null;
        const byId = snapshot && snapshot.byId ? snapshot.byId : null;
        if (!byId) return undefined;
        for (const candidate of Object.values(byId)) {
          if (candidate && candidate.id && candidate.retainedBy && (candidate.retainedBy.mainView ?? 0) > 0) {
            return candidate.id;
          }
        }
      } catch {
        /* no session list available */
      }
      return undefined;
    }

    function registeredKeys(ctx, slotName) {
      const keys = new Set();
      try {
        const slots = (ctx && ctx.slots) || service(ctx, 'slots');
        const entries = slots && typeof slots.entries === 'function' ? slots.entries(slotName) : [];
        for (const entry of entries) {
          const options = entry && entry.options;
          const key = options && options.key !== undefined ? options.key : options && options.id;
          if (typeof key === 'string') keys.add(key);
        }
      } catch {
        /* slot ledger unavailable */
      }
      return keys;
    }

    function selectRegisteredPanel(ctx, keys) {
      const available = registeredKeys(ctx, 'main');
      const key = keys.find((candidate) => available.has(candidate));
      if (!key) return { ok: false, missing: true };
      const layout = service(ctx, 'layout') || (ctx && ctx.layout);
      if (!layout || typeof layout.selectPanel !== 'function') {
        return { ok: false, missing: false, message: '布局接口不可用' };
      }
      try {
        layout.selectPanel(key);
        return { ok: true };
      } catch (error) {
        return { ok: false, missing: false, message: errorMessage(error, '无法切换面板') };
      }
    }

    function isOwnElement(element) {
      return Boolean(element && element.closest && element.closest('[data-dsh-piano-root], [data-dsh-piano-panel], [data-dsh-piano-concept]'));
    }

    function isVisibleElement(element) {
      if (!element || typeof element.getBoundingClientRect !== 'function') return false;
      if (element.disabled) return false;
      if (element.getAttribute && element.getAttribute('aria-disabled') === 'true') return false;
      const rect = element.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      try {
        const style = window.getComputedStyle(element);
        if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false;
      } catch {
        /* keep the candidate when computed style is unavailable */
      }
      return true;
    }

    function elementLabels(element) {
      const labels = [];
      if (element.getAttribute) {
        for (const name of ['aria-label', 'title', 'data-tooltip']) {
          const value = element.getAttribute(name);
          if (typeof value === 'string' && value.trim()) labels.push(value.replace(/\s+/g, ' ').trim());
        }
      }
      const text = typeof element.textContent === 'string' ? element.textContent.replace(/\s+/g, ' ').trim() : '';
      if (text && text.length <= 180) labels.push(text);
      return labels;
    }

    function clickMatching(selector, predicate) {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return false;
      let candidates = [];
      try {
        candidates = Array.from(document.querySelectorAll(selector));
      } catch {
        return false;
      }
      for (const element of candidates) {
        if (isOwnElement(element) || !isVisibleElement(element)) continue;
        const labels = elementLabels(element);
        if (!labels.some(predicate)) continue;
        try {
          element.click();
          return true;
        } catch {
          /* try the next matching control */
        }
      }
      return false;
    }

    function clickBest(selector, score) {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return false;
      let candidates = [];
      try {
        candidates = Array.from(document.querySelectorAll(selector));
      } catch {
        return false;
      }
      let best = null;
      let bestScore = 0;
      for (const element of candidates) {
        if (isOwnElement(element) || !isVisibleElement(element)) continue;
        let candidateScore = 0;
        for (const label of elementLabels(element)) {
          candidateScore = Math.max(candidateScore, score(label, element));
        }
        if (candidateScore > bestScore) {
          bestScore = candidateScore;
          best = element;
        }
      }
      if (!best) return false;
      try {
        best.click();
        return true;
      } catch {
        return false;
      }
    }

    const RE_STOP = /^(停止生成|停止输出|停止|Stop generating|Stop output|Stop)$/i;
    const RE_NEW_SESSION = /^(新建会话|新会话|开启新对话|New session|New chat|新規セッション|Neue Sitzung|Nueva sesión|Nouvelle séance|Новая сессия|Nova sessão)$/i;
    const RE_MODEL = /(选择模型|请选择模型|Select model|モデルを選択|Modell auswählen|Seleccionar modelo|Sélectionnez le modèle|Выберите модель|Selecione o modelo)/i;
    const RE_FILES = /(工作区文件|工作区\/文件|文件列表|^文件$|Workspace files|^Files$|^Workspace$|ファイル|Dateien|Archivos|Fichiers|Файлы|Arquivos)/i;

    function clickStrongUsageEntry() {
      return clickBest('button, [role="button"], a', (label) => {
        if (/(使用统计|用量与费用|用量计费|计费仪表盘|用量仪表盘|用量统计)/.test(label)) return 4;
        if (/(usage\s*(?:&|and)?\s*billing|billing\s*dashboard|usage\s*(?:stats|dashboard|panel)|open\s+usage\s+billing|token\s*usage)/i.test(label)) return 4;
        return 0;
      });
    }

    function clickGenericUsageEntry() {
      return clickBest('button, [role="button"], a', (label) => {
        if (/(用量|统计)/.test(label)) return 1;
        if (/(usage|billing)/i.test(label) && label.length < 80) return 1;
        return 0;
      });
    }

    function clickStatsTab() {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return false;
      let tabs = [];
      try {
        tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      } catch {
        return false;
      }
      for (const tab of tabs) {
        if (isOwnElement(tab) || !isVisibleElement(tab)) continue;
        const isStats = elementLabels(tab).some((label) => /^(统计|Stats|Statistik|Estadísticas|Statistiques|Статистика|Estatísticas)$/i.test(label));
        if (!isStats) continue;
        try {
          tab.click();
          return true;
        } catch {
          /* try another matching tab */
        }
      }
      return false;
    }

    async function clickConversationStats(ctx) {
      if (clickStatsTab()) return true;
      const layout = service(ctx, 'layout');
      const mainKeys = registeredKeys(ctx, 'main');
      if (!layout || typeof layout.selectPanel !== 'function' || !mainKeys.has('conversation')) return false;
      if (!activeMainSessionId(ctx)) return false;
      let active = '';
      try {
        const info = layout.panelInfo && typeof layout.panelInfo.getSnapshot === 'function'
          ? layout.panelInfo.getSnapshot()
          : null;
        active = info && typeof info.activePanelId === 'string' ? info.activePanelId : '';
      } catch {
        active = '';
      }
      if (active === 'conversation') return false;
      try {
        layout.selectPanel('conversation');
      } catch {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 140));
      return clickStatsTab();
    }

    function openUsageSettings(ctx) {
      const navigation = service(ctx, 'settingsNavigation');
      if (!navigation || typeof navigation.open !== 'function') return false;
      const sections = registeredKeys(ctx, 'settings.section');
      const section = sections.has('usage-billing')
        ? 'usage-billing'
        : sections.has('token-usage') ? 'token-usage' : null;
      if (!section) return false;
      try {
        navigation.open({ section });
        return true;
      } catch {
        return false;
      }
    }

    async function runHostCommand(ctx, commandLine, copy) {
      const sessionId = activeMainSessionId(ctx);
      if (!sessionId) return { ok: false, message: copy.errors.noSession };
      const remote = service(ctx, 'remote');
      if (!remote || !remote.commands || typeof remote.commands.execute !== 'function') {
        return { ok: false, message: copy.errors.noCommandApi };
      }
      try {
        const result = await remote.commands.execute(sessionId, commandLine, []);
        if (!result || result.ok !== true) {
          return { ok: false, message: errorMessage(result && result.error, copy.errors.commandFailed) };
        }
        if (result.value === undefined) {
          return { ok: false, message: copy.errors.unknownCommand };
        }
        const outcome = result.value && typeof result.value === 'object' ? result.value.result : null;
        if (outcome && outcome.kind === 'error') {
          return {
            ok: false,
            message: typeof outcome.text === 'string' && outcome.text.trim()
              ? outcome.text.trim()
              : copy.errors.commandFailed,
          };
        }
        return {
          ok: true,
          text: outcome && typeof outcome.text === 'string' ? outcome.text.trim() : '',
        };
      } catch (error) {
        return { ok: false, message: errorMessage(error, copy.errors.commandFailed) };
      }
    }

    async function executeCommand(ctx, mapping, copy, settingsNavigationRef) {
      const command = mapping.command;
      if (command.startsWith('slash:')) {
        return runHostCommand(ctx, command.slice(6), copy);
      }
      switch (command) {
        case 'session.new': {
          const workspace = service(ctx, 'uiWorkspace');
          if (workspace && typeof workspace.startSession === 'function') {
            try {
              workspace.startSession();
              return { ok: true };
            } catch (error) {
              /* fall through to the visible new-session control */
            }
          }
          if (clickMatching('button, [role="button"]', (label) => RE_NEW_SESSION.test(label))) return { ok: true };
          return { ok: false, message: copy.errors.noSession };
        }
        case 'session.compact':
          return runHostCommand(ctx, '/compact', copy);
        case 'session.stop': {
          if (clickMatching('button, [role="button"]', (label) => RE_STOP.test(label))) return { ok: true };
          return { ok: false, message: copy.errors.noStop };
        }
        case 'plugins.open': {
          const selected = selectRegisteredPanel(ctx, ['dsh-market', 'plugins']);
          if (selected.ok) return selected;
          if (clickBest('button, [role="button"], a', (label) => {
            if (/(插件市场|Plugin Market)/i.test(label)) return 3;
            if (/(插件|Plugins|Market)/i.test(label) && label.length < 80) return 1;
            return 0;
          })) return { ok: true };
          return { ok: false, message: selected.message || copy.errors.noPlugins };
        }
        case 'workspace.files': {
          const sidebarRight = service(ctx, 'sidebarRight');
          if (sidebarRight && typeof sidebarRight.openTab === 'function') {
            try {
              sidebarRight.openTab('files');
              return { ok: true };
            } catch {
              /* fall through to the visible files control */
            }
          }
          if (clickMatching('button, [role="button"], a, [role="tab"]', (label) => RE_FILES.test(label))) return { ok: true };
          return { ok: false, message: copy.errors.noFiles };
        }
        case 'model.picker': {
          if (clickMatching('button[aria-haspopup="menu"], [aria-haspopup="menu"][role="button"]', (label) => RE_MODEL.test(label))) {
            return { ok: true };
          }
          return { ok: false, message: copy.errors.noModel };
        }
        case 'usage.open': {
          const selected = selectRegisteredPanel(ctx, ['token-usage', 'usage-billing', 'usage']);
          if (selected.ok) return selected;
          if (clickStrongUsageEntry()) return { ok: true };
          if (await clickConversationStats(ctx)) return { ok: true };
          if (openUsageSettings(ctx)) return { ok: true };
          if (clickGenericUsageEntry()) return { ok: true };
          return { ok: false, message: selected.message || copy.errors.noUsage };
        }
        default:
          return { ok: false, message: copy.errors.unknownCommand };
      }
    }

    /* ================================================================== *
     * 6. Keyboard helpers
     * ================================================================== */

    function digitFromEvent(event) {
      const code = typeof event.code === 'string' ? event.code : '';
      const match = /^(?:Digit|Numpad)([1-7])$/.exec(code);
      if (match) {
        if (code.startsWith('Numpad') && !/^[1-7]$/.test(String(event.key || ''))) return 0;
        return Number(match[1]);
      }
      if (!code && /^[1-7]$/.test(String(event.key || ''))) return Number(event.key);
      return 0;
    }

    function conceptNoteFromEvent(event) {
      const code = typeof event.code === 'string' ? event.code : '';
      const match = /^(?:Digit|Numpad)([1-7])$/.exec(code);
      if (match) {
        if (code.startsWith('Numpad') && !/^[1-7]$/.test(String(event.key || ''))) return null;
        return WHITE_NOTES[Number(match[1]) - 1];
      }
      if (Object.prototype.hasOwnProperty.call(CONCEPT_BLACK_KEYS, code)) return CONCEPT_BLACK_KEYS[code];
      return null;
    }

    function isEditableOrOverlay(event) {
      const path = typeof event.composedPath === 'function'
        ? event.composedPath()
        : (event.target ? [event.target] : []);
      for (const node of path) {
        if (!node || node.nodeType !== 1) continue;
        const tag = String(node.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (node.isContentEditable) return true;
        if (node.getAttribute) {
          const editable = node.getAttribute('contenteditable');
          if (editable !== null && editable !== 'false') return true;
          const role = node.getAttribute('role');
          if (role === 'textbox' || role === 'combobox' || role === 'searchbox'
            || role === 'menu' || role === 'listbox' || role === 'dialog') return true;
          if (node.matches && node.matches('[data-dsh-piano-concept], [data-dsh-piano-panel]')) return true;
        }
      }
      return false;
    }

    function hasBlockingSurface(event) {
      if (isEditableOrOverlay(event)) return true;
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return false;
      let nodes = [];
      try {
        nodes = Array.from(document.querySelectorAll(
          '[aria-modal="true"], [role="dialog"], [aria-haspopup="menu"][aria-expanded="true"], [aria-haspopup="listbox"][aria-expanded="true"]',
        ));
      } catch {
        return false;
      }
      for (const element of nodes) {
        if (element.closest && element.closest('[data-dsh-piano-root], [data-dsh-piano-panel], [data-dsh-piano-concept]')) continue;
        if (isVisibleElement(element)) return true;
      }
      return false;
    }

    /* ================================================================== *
     * 7. Visuals — only the toast and the concept stage; no normal-mode piano
     * ================================================================== */

    const STYLE = `
.dsh-piano-toast-wrap {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10050;
  width: min(92vw, 620px);
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.dsh-piano-toast {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 9px 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font: 500 13px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  overflow-wrap: anywhere;
}
.dsh-piano-toast[data-kind="error"] {
  border-color: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary);
}

.dsh-piano-concept {
  position: fixed;
  inset: 0;
  z-index: 10040;
  overflow: hidden;
  isolation: isolate;
  background: #000;
  pointer-events: auto;
  user-select: none;
  -webkit-user-select: none;
}
.dsh-piano-concept[data-phase="entering"] {
  animation: dsh-piano-wipe-in .9s cubic-bezier(.65, 0, .35, 1) both;
}
.dsh-piano-concept[data-phase="exiting"] {
  animation: dsh-piano-wipe-out .68s cubic-bezier(.55, 0, .3, 1) both;
  pointer-events: none;
}
@keyframes dsh-piano-wipe-in {
  from { clip-path: circle(0% at 100% 100%); }
  to { clip-path: circle(150% at 50% 50%); }
}
@keyframes dsh-piano-wipe-out {
  from { clip-path: circle(150% at 50% 50%); }
  to { clip-path: circle(0% at 100% 100%); }
}
.dsh-piano-particles {
  position: absolute;
  inset: 0;
  z-index: 3;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}
.dsh-piano-stage {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(16px, 3vh, 30px);
  padding: clamp(16px, 4vw, 40px);
  outline: none;
  user-select: none;
  -webkit-user-select: none;
}
.dsh-piano-concept[data-phase="entering"] .dsh-piano-stage {
  animation: dsh-piano-stage-in .9s cubic-bezier(.2, .75, .25, 1) both;
}
.dsh-piano-concept[data-phase="exiting"] .dsh-piano-stage {
  animation: dsh-piano-stage-out .5s ease both;
}
@keyframes dsh-piano-stage-in {
  0% { opacity: 0; transform: scale(.92) translateY(22px); filter: blur(6px); }
  48% { opacity: 1; }
  100% { opacity: 1; transform: none; filter: blur(0); }
}
@keyframes dsh-piano-stage-out {
  0% { opacity: 1; transform: none; filter: blur(0); }
  100% { opacity: 0; transform: scale(.965) translateY(10px); filter: blur(8px); }
}
.dsh-piano-hint {
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  color: rgba(255, 255, 255, .56);
  font: 500 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: .16em;
  text-align: center;
  pointer-events: none;
}
.dsh-piano-hint-play { animation: dsh-piano-hint-play 5.5s ease forwards; }
@keyframes dsh-piano-hint-play {
  0% { opacity: 0; }
  12% { opacity: 1; }
  70% { opacity: 1; }
  100% { opacity: 0; }
}
.dsh-piano-esc {
  padding: 3px 8px;
  border: 1px solid rgba(255, 255, 255, .22);
  border-radius: 6px;
  background: rgba(255, 255, 255, .03);
  color: rgba(255, 255, 255, .76);
  font-size: 10px;
  letter-spacing: .12em;
  white-space: nowrap;
}
.dsh-piano-concept[data-phase="exiting"] .dsh-piano-hint { opacity: 0; }
.dsh-piano-instrument {
  width: min(88vw, 1020px);
  padding: clamp(10px, 1.6vw, 16px);
  padding-bottom: clamp(16px, 2vw, 22px);
  border: 1px solid rgba(255, 255, 255, .10);
  border-radius: 20px 20px 30px 30px;
  background: linear-gradient(180deg, #19191d 0, #08080a 10%, #020203 100%);
  box-shadow: 0 36px 90px rgba(0, 0, 0, .85), inset 0 3px 0 rgba(255, 255, 255, .06), inset 0 -12px 30px rgba(0, 0, 0, .8);
}
.dsh-piano-keyboard {
  position: relative;
  width: 100%;
  height: clamp(210px, 31vh, 310px);
}
.dsh-piano-white-row {
  position: absolute;
  inset: 0;
  display: flex;
  gap: 4px;
}
.dsh-piano-white-key {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  padding: 0 0 16px;
  border: none;
  border-radius: 4px 4px 12px 12px;
  background: linear-gradient(180deg, #fbfaf5 0%, #f1ede2 70%, #c8c2b4 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .95), inset 0 -9px 0 rgba(115, 106, 88, .18), 0 10px 18px rgba(0, 0, 0, .65);
  color: #1a1a1f;
  cursor: pointer;
  touch-action: none;
  transition: transform .07s ease, box-shadow .1s ease, background .1s ease;
}
.dsh-piano-white-key:hover {
  background: linear-gradient(180deg, #fffefb 0%, #f4f0e6 70%, #d0cabd 100%);
}
.dsh-piano-white-key.is-down {
  transform: translateY(3px);
  background: linear-gradient(180deg, #ffffff 0%, #fff8ff 55%, #e9e3ff 100%);
  box-shadow: inset 0 1px 0 #fff, 0 0 28px hsla(var(--key-hue), 95%, 68%, .62), 0 0 70px hsla(var(--key-hue), 95%, 60%, .30), 0 4px 10px rgba(0, 0, 0, .55);
}
.dsh-piano-key-name {
  color: rgba(22, 22, 28, .6);
  font: 600 11px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: .08em;
  text-transform: uppercase;
  pointer-events: none;
}
.dsh-piano-key-digit {
  width: 25px;
  height: 25px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  background: rgba(20, 20, 26, .92);
  color: #f3f0ff;
  font: 700 12px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  pointer-events: none;
  transition: background .1s ease;
}
.dsh-piano-white-key.is-down .dsh-piano-key-digit {
  background: hsl(var(--key-hue) 85% 55%);
  color: #fff;
}
.dsh-piano-black-key {
  position: absolute;
  top: 0;
  height: 61%;
  z-index: 2;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0 0 10px;
  border: 1px solid rgba(255, 255, 255, .16);
  border-top: none;
  border-radius: 0 0 9px 9px;
  background: linear-gradient(180deg, #3a3a45 0%, #17171d 22%, #050507 78%, #000 100%);
  box-shadow: 0 9px 14px rgba(0, 0, 0, .8), inset 0 1px 0 rgba(255, 255, 255, .18), inset 0 -6px 8px rgba(0, 0, 0, .7);
  color: rgba(255, 255, 255, .58);
  font: 600 10px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  cursor: pointer;
  touch-action: none;
  transition: transform .07s ease, box-shadow .1s ease, background .1s ease;
}
.dsh-piano-black-key.is-down {
  transform: translateY(2px);
  background: linear-gradient(180deg, #272731 0%, #0d0d12 40%, #1a1320 100%);
  box-shadow: 0 0 26px hsla(var(--key-hue), 95%, 62%, .7), 0 0 60px hsla(var(--key-hue), 95%, 55%, .35), inset 0 1px 0 rgba(255, 255, 255, .28);
  color: #fff;
}
.dsh-piano-white-key:focus-visible,
.dsh-piano-black-key:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .dsh-piano-concept[data-phase="entering"],
  .dsh-piano-concept[data-phase="exiting"],
  .dsh-piano-concept[data-phase="entering"] .dsh-piano-stage,
  .dsh-piano-concept[data-phase="exiting"] .dsh-piano-stage { animation-duration: .25s !important; }
  .dsh-piano-hint-play { animation: none; opacity: .75; }
}
`;

    function installStyles() {
      const id = 'dsh-piano-shortcut-styles';
      const existing = document.getElementById(id);
      if (existing) return () => {};
      const node = document.createElement('style');
      node.id = id;
      node.textContent = STYLE;
      (document.head || document.documentElement).appendChild(node);
      return () => {
        if (node.parentNode) node.parentNode.removeChild(node);
      };
    }

    /* ================================================================== *
     * 8. Plugin
     * ================================================================== */

    const plugin = {
      // `remote:commands` is a Cordis sub-service: accessing
      // ctx.remote.commands.execute requires both names in this inject list.
      inject: ['slots', 'locale', 'layout', 'shortcuts', 'uiSession', 'remote', 'remote:commands'],
      apply(ctx) {
        const getCopy = () => pickCopy(service(ctx, 'locale'));
        const settingsNavigationRef = { current: service(ctx, 'settingsNavigation') || null };
        if (ctx && typeof ctx.inject === 'function') {
          ctx.inject(['settingsNavigation'], (subCtx) => {
            settingsNavigationRef.current = subCtx.settingsNavigation;
            return () => {
              if (settingsNavigationRef.current === subCtx.settingsNavigation) {
                settingsNavigationRef.current = null;
              }
            };
          });
        }
        const store = createStore(loadMappings());
        const audio = createAudioEngine();
        audio.warmup();
        const burstRef = { current: null };
        const keyGeometryCache = new Map();
        let pendingPointerNote = null;
        let pointerMoveRaf = 0;
        let buffer = [];
        let sequence = 0;
        let toastSequence = 0;
        let toastTimer = null;
        let conceptTimer = null;
        let ninjaTimer = null;
        let ninjaTickTimer = null;
        let ninjaSpawnTimer = null;
        let metronomeTimer = null;
        let replayTimers = [];
        let recordingEvents = [];
        let recordingStartedAt = 0;
        let priorFocus = null;
        let captureActive = false;
        let disposed = false;

        function clearToastTimer() {
          if (toastTimer !== null) {
            clearTimeout(toastTimer);
            toastTimer = null;
          }
        }

        function clearToast() {
          clearToastTimer();
          store.setToast(null);
        }

        function showToast(text, kind, ttl) {
          if (disposed || store.getSnapshot().concept !== 'idle') return;
          clearToastTimer();
          const id = (toastSequence += 1);
          store.setToast({ id, text, kind: kind || 'info' });
          toastTimer = setTimeout(() => {
            toastTimer = null;
            const current = store.getSnapshot().toast;
            if (current && current.id === id) store.setToast(null);
          }, typeof ttl === 'number' ? ttl : 2400);
        }

        function setShortcutCapture(active) {
          if (active === captureActive) return;
          captureActive = active;
          const shortcuts = service(ctx, 'shortcuts');
          if (!shortcuts || typeof shortcuts.recording !== 'function') return;
          try {
            const result = shortcuts.recording(active);
            if (result && typeof result.catch === 'function') result.catch(() => {});
          } catch {
            /* Web profiles and missing bridges simply keep their local handling */
          }
        }

        function restoreFocus() {
          const element = priorFocus;
          priorFocus = null;
          if (!element || !element.isConnected || typeof element.focus !== 'function') return;
          try {
            element.focus({ preventScroll: true });
          } catch {
            try {
              element.focus();
            } catch {
              /* the original target is no longer focusable */
            }
          }
        }

        function clearConceptTimer() {
          if (conceptTimer !== null) {
            clearTimeout(conceptTimer);
            conceptTimer = null;
          }
        }

        function clearMetronome() {
          if (metronomeTimer !== null) {
            clearInterval(metronomeTimer);
            metronomeTimer = null;
          }
        }

        function clearReplayTimers() {
          for (const t of replayTimers) clearTimeout(t);
          replayTimers = [];
        }

        function clearNinjaTimers() {
          if (ninjaTimer !== null) {
            clearTimeout(ninjaTimer);
            ninjaTimer = null;
          }
          if (ninjaTickTimer !== null) {
            clearInterval(ninjaTickTimer);
            ninjaTickTimer = null;
          }
          if (ninjaSpawnTimer !== null) {
            clearInterval(ninjaSpawnTimer);
            ninjaSpawnTimer = null;
          }
        }

        function openConcept() {
          const phase = store.getSnapshot().concept;
          if (phase === 'active' || phase === 'entering') return true;
          if (phase === 'exiting') return false;
          priorFocus = document.activeElement;
          buffer = [];
          clearToast();
          store.setConcept('entering');
          clearConceptTimer();
          conceptTimer = setTimeout(() => {
            conceptTimer = null;
            if (disposed || store.getSnapshot().concept !== 'entering') return;
            store.setConcept('active');
            setShortcutCapture(true);
          }, ENTER_MS);
          return true;
        }

        function openNinja() {
          const phase = store.getSnapshot().concept;
          if (phase === 'active' || phase === 'entering' || phase === 'ninja') return true;
          if (phase === 'exiting') return false;
          priorFocus = document.activeElement;
          buffer = [];
          clearToast();
          clearConceptTimer();
          clearNinjaTimers();
          store.setNinja({ active: true, remainingSec: 30, score: 0 });
          store.setConcept('ninja');
          setShortcutCapture(true);
          const deadline = Date.now() + NINJA_DURATION_MS;
          ninjaTickTimer = setInterval(() => {
            if (disposed || store.getSnapshot().concept !== 'ninja') {
              clearNinjaTimers();
              return;
            }
            const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
            const cur = store.getSnapshot().ninja;
            store.setNinja({ ...cur, remainingSec: left });
          }, 250);
          ninjaTimer = setTimeout(() => {
            if (disposed) return;
            if (store.getSnapshot().concept === 'ninja') finishExit();
          }, NINJA_DURATION_MS);
          return true;
        }

        function finishExit() {
          conceptTimer = null;
          clearNinjaTimers();
          clearMetronome();
          clearReplayTimers();
          store.setNinja({ active: false, remainingSec: 30, score: 0 });
          if (disposed) return;
          setShortcutCapture(false);
          store.setConcept('idle');
          restoreFocus();
        }

        function beginExit() {
          const phase = store.getSnapshot().concept;
          if (phase === 'ninja') {
            finishExit();
            return;
          }
          if (phase !== 'entering' && phase !== 'active') return;
          clearConceptTimer();
          store.setConcept('exiting');
          conceptTimer = setTimeout(finishExit, EXIT_MS);
        }

        function triggerConceptNote(noteIndex, element) {
          if (disposed) return;
          audio.play(noteIndex, true);
          const studio = store.getSnapshot().studio;
          if (studio && studio.recording) {
            recordingEvents.push({ noteIndex, atMs: Date.now() - recordingStartedAt });
            store.setStudio({ ...studio, recordedCount: recordingEvents.length });
          }
          let key = element || null;
          if (!key && typeof document !== 'undefined') {
            key = document.querySelector(`[data-dsh-piano-key="${noteIndex}"]`);
          }
          if (key && key.classList) {
            key.classList.add('is-down');
            setTimeout(() => {
              try {
                key.classList.remove('is-down');
              } catch {
                /* the overlay unmounted while the key was lit */
              }
            }, 155);
          }
          let pos = keyGeometryCache.get(noteIndex);
          if (!pos && key && typeof key.getBoundingClientRect === 'function') {
            const rect = key.getBoundingClientRect();
            pos = {
              x: rect.left + rect.width / 2,
              y: rect.top + Math.min(rect.height * 0.32, 70),
            };
            keyGeometryCache.set(noteIndex, pos);
          }
          if (pos && burstRef.current) {
            try {
              burstRef.current(pos.x, pos.y, noteIndex);
            } catch {
              /* the canvas may be between resize frames */
            }
          }
        }

        function cacheConceptGeometry() {
          keyGeometryCache.clear();
          if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
          let keys = [];
          try {
            keys = Array.from(document.querySelectorAll('[data-dsh-piano-key]'));
          } catch {
            return;
          }
          for (const key of keys) {
            if (!key || typeof key.getBoundingClientRect !== 'function') continue;
            const noteAttr = key.getAttribute && key.getAttribute('data-dsh-piano-key');
            const noteIndex = Number(noteAttr);
            if (!Number.isFinite(noteIndex)) continue;
            const rect = key.getBoundingClientRect();
            keyGeometryCache.set(noteIndex, {
              x: rect.left + rect.width / 2,
              y: rect.top + Math.min(rect.height * 0.32, 70),
            });
          }
        }

        function schedulePointerVisual(noteIndex, element) {
          pendingPointerNote = { noteIndex, element };
          if (pointerMoveRaf || typeof requestAnimationFrame !== 'function') return;
          pointerMoveRaf = requestAnimationFrame(() => {
            pointerMoveRaf = 0;
            const next = pendingPointerNote;
            pendingPointerNote = null;
            if (!next || disposed || store.getSnapshot().concept !== 'active') return;
            triggerConceptNote(next.noteIndex, next.element);
          });
        }

        async function executeMapping(mapping) {
          const copy = getCopy();
          const label = labelForMapping(mapping, copy);
          const mySequence = (sequence += 1);
          let result;
          try {
            result = await executeCommand(ctx, mapping, copy, settingsNavigationRef);
          } catch (error) {
            result = { ok: false, message: errorMessage(error, copy.errors.commandFailed) };
          }
          if (disposed) return;
          if (result && result.ok) {
            if (mapping.command === 'session.compact' && result.text && mySequence === sequence) {
              showToast(copy.compactResult(result.text), 'info', 3600);
            }
            return;
          }
          if (mySequence !== sequence) return;
          showToast(copy.notExecuted(label, (result && result.message) || copy.errors.commandFailed), 'error', 4200);
        }

        function handleScalePress(digit, now) {
          audio.play(WHITE_NOTES[digit - 1], false);
          // Gap limit takes precedence over total window: a pause longer than
          // MAX_NOTE_GAP_MS is treated as normal melody playing, not a command.
          if (buffer.length > 0 && now - buffer[buffer.length - 1].at > MAX_NOTE_GAP_MS) {
            buffer = [];
          }
          buffer.push({ digit: String(digit), at: now });
          buffer = buffer.filter((entry) => now - entry.at <= TRIGGER_WINDOW_MS);
          const mappings = store.getSnapshot().mappings;
          let matched = null;
          for (const mapping of mappings) {
            if (mapping.notes.length > buffer.length) continue;
            if (matched !== null && mapping.notes.length <= matched.notes.length) continue;
            const start = buffer.length - mapping.notes.length;
            let equal = true;
            for (let index = 0; index < mapping.notes.length; index += 1) {
              if (buffer[start + index].digit !== mapping.notes[index]) {
                equal = false;
                break;
              }
            }
            if (equal) matched = mapping;
          }
          if (matched === null) return;
          buffer = [];
          const copy = getCopy();
          const label = labelForMapping(matched, copy);
          showToast(copy.triggered(label), 'info', 2400);
          void executeMapping(matched);
        }

        function onKeyDown(event) {
          const phase = store.getSnapshot().concept;
          if (phase !== 'idle') {
            try {
              event.preventDefault();
            } catch {
              /* ignore */
            }
            if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
            if (event.repeat) return;
            if (event.code === 'Escape' || event.key === 'Escape') {
              if (phase !== 'exiting') beginExit();
              return;
            }
            if (phase !== 'active') return;
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            const note = conceptNoteFromEvent(event);
            if (note !== null) triggerConceptNote(note, null);
            return;
          }
          if (event.defaultPrevented || event.isComposing || event.repeat) return;
          if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          const digit = digitFromEvent(event);
          if (!digit) return;
          if (hasBlockingSurface(event)) return;
          const now = typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : Date.now();
          handleScalePress(digit, now);
        }

        function syncMappings(event) {
          const detail = event && event.detail;
          const next = detail && Array.isArray(detail.mappings)
            ? sanitizeMappings(detail.mappings)
            : loadMappings();
          if (sameMappings(store.getSnapshot().mappings, next)) return;
          store.setMappings(next);
          buffer = [];
        }

        function onStorage(event) {
          if (event.key === STORAGE_KEY || event.key === null) syncMappings();
        }

        function onPresencePing() {
          if (disposed) return;
          window.dispatchEvent(new CustomEvent(PRESENCE_ACK, { detail: { at: Date.now() } }));
        }

        function onConceptEnter() {
          const ok = openConcept();
          window.dispatchEvent(new CustomEvent(CONCEPT_ACK, { detail: { ok, busy: !ok } }));
        }

        function onNinjaEnter() {
          const ok = openNinja();
          window.dispatchEvent(new CustomEvent(NINJA_ACK, { detail: { ok, busy: !ok } }));
        }

        function Overlay(props) {
          const useDocumentPortal = props && props.useDocumentPortal;
          const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null;
          const wrapPortal = (node) => (node && Portal ? h(Portal, null, node) : node);
          const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
          const phase = snapshot.concept;
          const visible = phase !== 'idle';
          const isNinja = phase === 'ninja';
          const canvasRef = useRef(null);
          const stageRef = useRef(null);
          const ninjaCanvasRef = useRef(null);

          useEffect(() => {
            if (!visible || isNinja) return undefined;
            const canvas = canvasRef.current;
            if (!canvas) return undefined;
            const field = createParticleField(canvas);
            burstRef.current = field.burst;
            field.start();
            cacheConceptGeometry();
            const onResize = () => {
              field.resize();
              cacheConceptGeometry();
            };
            window.addEventListener('resize', onResize);
            return () => {
              window.removeEventListener('resize', onResize);
              if (burstRef.current === field.burst) burstRef.current = null;
              field.stop();
            };
          }, [visible, isNinja]);

          useEffect(() => {
            if (!isNinja) return undefined;
            const canvas = ninjaCanvasRef.current;
            if (!canvas || typeof canvas.getContext !== 'function') return undefined;
            const g = canvas.getContext('2d');
            if (!g) return undefined;
            let width = window.innerWidth || 1280;
            let height = window.innerHeight || 800;
            let dpr = Math.min(window.devicePixelRatio || 1, 2);
            const fruits = [];
            const particles = [];
            const trail = [];
            let raf = 0;
            let last = 0;
            let alive = true;

            function resize() {
              width = window.innerWidth || 1280;
              height = window.innerHeight || 800;
              dpr = Math.min(window.devicePixelRatio || 1, 2);
              canvas.width = Math.max(1, Math.round(width * dpr));
              canvas.height = Math.max(1, Math.round(height * dpr));
              g.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
            resize();

            function spawnFruit() {
              const spec = NINJA_FRUITS[Math.floor(Math.random() * NINJA_FRUITS.length)];
              const x = width * (0.14 + Math.random() * 0.72);
              const vx = (width / 2 - x) * (0.35 + Math.random() * 0.55);
              const vy = -(height * (0.78 + Math.random() * 0.28));
              fruits.push({
                x,
                y: height + 36,
                vx,
                vy,
                r: 30,
                sliced: false,
                spec,
              });
            }

            function sliceAt(px, py) {
              trail.push({ x: px, y: py, life: 0.18 });
              for (let i = fruits.length - 1; i >= 0; i -= 1) {
                const f = fruits[i];
                if (f.sliced) continue;
                const dx = px - f.x;
                const dy = py - f.y;
                if (dx * dx + dy * dy <= (f.r + 18) * (f.r + 18)) {
                  f.sliced = true;
                  audio.play(f.spec.note, true);
                  const cur = store.getSnapshot().ninja;
                  store.setNinja({ ...cur, score: cur.score + 1 });
                  for (let k = 0; k < 18; k += 1) {
                    const ang = Math.random() * Math.PI * 2;
                    const spd = 90 + Math.random() * 240;
                    particles.push({
                      x: f.x,
                      y: f.y,
                      vx: Math.cos(ang) * spd,
                      vy: Math.sin(ang) * spd,
                      color: f.spec.color,
                      life: 0.55 + Math.random() * 0.25,
                      ttl: 0.8,
                      size: 3 + Math.random() * 4,
                    });
                  }
                }
              }
            }

            const onPointerMove = (event) => sliceAt(event.clientX, event.clientY);
            const onPointerDown = (event) => sliceAt(event.clientX, event.clientY);
            canvas.addEventListener('pointermove', onPointerMove);
            canvas.addEventListener('pointerdown', onPointerDown);
            window.addEventListener('resize', resize);
            spawnFruit();
            ninjaSpawnTimer = setInterval(() => {
              if (!alive) return;
              spawnFruit();
              if (Math.random() < 0.45) spawnFruit();
            }, 720);

            function tick(ts) {
              if (!alive) return;
              const dt = Math.min(0.04, last ? (ts - last) / 1000 : 0.016);
              last = ts;
              g.clearRect(0, 0, width, height);
              for (let i = fruits.length - 1; i >= 0; i -= 1) {
                const f = fruits[i];
                f.vy += 680 * dt;
                f.x += f.vx * dt;
                f.y += f.vy * dt;
                if (f.sliced || f.y > height + 90) {
                  fruits.splice(i, 1);
                  continue;
                }
                g.beginPath();
                g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                g.fillStyle = f.spec.color;
                g.globalAlpha = 0.22;
                g.fill();
                g.globalAlpha = 1;
                g.font = '38px system-ui, sans-serif';
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(f.spec.name, f.x, f.y);
                g.font = '600 11px ui-monospace, monospace';
                g.fillStyle = 'rgba(255,255,255,0.85)';
                g.fillText(f.spec.label, f.x, f.y + f.r + 12);
              }
              for (let i = particles.length - 1; i >= 0; i -= 1) {
                const p = particles[i];
                p.life -= dt;
                if (p.life <= 0) { particles.splice(i, 1); continue; }
                p.vy += 420 * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                g.globalAlpha = Math.max(0, p.life / p.ttl);
                g.fillStyle = p.color;
                g.beginPath();
                g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                g.fill();
              }
              g.globalAlpha = 1;
              for (let i = trail.length - 1; i >= 0; i -= 1) {
                const t = trail[i];
                t.life -= dt;
                if (t.life <= 0) { trail.splice(i, 1); continue; }
                g.globalAlpha = t.life / 0.18;
                g.strokeStyle = '#ffffff';
                g.lineWidth = 4 * (t.life / 0.18);
                if (i > 0) {
                  g.beginPath();
                  g.moveTo(trail[i - 1].x, trail[i - 1].y);
                  g.lineTo(t.x, t.y);
                  g.stroke();
                }
              }
              g.globalAlpha = 1;
              raf = requestAnimationFrame(tick);
            }
            raf = requestAnimationFrame(tick);
            return () => {
              alive = false;
              if (raf) cancelAnimationFrame(raf);
              clearInterval(ninjaSpawnTimer);
              ninjaSpawnTimer = null;
              canvas.removeEventListener('pointermove', onPointerMove);
              canvas.removeEventListener('pointerdown', onPointerDown);
              window.removeEventListener('resize', resize);
            };
          }, [isNinja]);

          useEffect(() => {
            if (phase !== 'active') return;
            cacheConceptGeometry();
            const stage = stageRef.current;
            if (!stage || typeof stage.focus !== 'function') return;
            try {
              stage.focus({ preventScroll: true });
            } catch {
              try {
                stage.focus();
              } catch {
                /* stage focus is an accessibility enhancement */
              }
            }
          }, [phase]);

          const copy = getCopy();
          const toastNode = !visible && snapshot.toast
            ? h(
              'div',
              { className: 'dsh-piano-toast-wrap', 'data-dsh-piano-root': '' },
              h(
                'div',
                {
                  className: 'dsh-piano-toast',
                  'data-kind': snapshot.toast.kind,
                  role: snapshot.toast.kind === 'error' ? 'alert' : 'status',
                  'aria-live': snapshot.toast.kind === 'error' ? 'assertive' : 'polite',
                },
                snapshot.toast.text,
              ),
            )
            : null;
          if (!visible) return wrapPortal(toastNode);

          if (isNinja) {
            const ninja = snapshot.ninja || { remainingSec: 30, score: 0 };
            const ninjaContent = h(
              'div',
              {
                className: 'dsh-piano-concept',
                'data-dsh-piano-concept': '',
                'data-dsh-piano-ninja': '',
                'data-phase': 'ninja',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-label': copy.ninjaTitle,
              },
              h('canvas', {
                ref: ninjaCanvasRef,
                className: 'dsh-piano-particles',
                style: { pointerEvents: 'auto', touchAction: 'none', cursor: 'crosshair' },
              }),
              h(
                'p',
                {
                  className: 'dsh-piano-hint',
                  style: { position: 'absolute', top: '24px', left: 0, right: 0, zIndex: 4 },
                },
                h('span', null, copy.ninjaHint(ninja.remainingSec, ninja.score)),
                h('span', { className: 'dsh-piano-esc' }, copy.conceptHintExit),
              ),
            );
            return wrapPortal(ninjaContent);
          }

          const whiteKeys = CONCEPT_WHITE.map((key) => h(
            'button',
            {
              key: key.digit,
              type: 'button',
              tabIndex: -1,
              className: 'dsh-piano-white-key',
              'data-dsh-piano-key': key.note,
              'aria-label': copy.keyAriaWhite(key.label, key.digit),
              style: { '--key-hue': hueForNote(key.note) },
              onPointerDown: (event) => {
                try {
                  event.preventDefault();
                } catch {
                  /* ignore */
                }
                triggerConceptNote(key.note, event.currentTarget);
              },
            },
            h('span', { className: 'dsh-piano-key-name', 'aria-hidden': 'true' }, key.label),
            h('span', { className: 'dsh-piano-key-digit', 'aria-hidden': 'true' }, key.digit),
          ));

          const blackKeys = CONCEPT_BLACK.map((key) => h(
            'button',
            {
              key: key.letter,
              type: 'button',
              tabIndex: -1,
              className: 'dsh-piano-black-key',
              'data-dsh-piano-key': key.note,
              'aria-label': copy.keyAriaBlack(copy.blackNames[key.note], key.letter),
              style: { left: `${key.left}%`, width: `${BLACK_WIDTH}%`, '--key-hue': hueForNote(key.note) },
              onPointerDown: (event) => {
                try {
                  event.preventDefault();
                } catch {
                  /* ignore */
                }
                triggerConceptNote(key.note, event.currentTarget);
              },
            },
            h('span', { 'aria-hidden': 'true' }, key.letter),
          ));

          const content = h(
            React.Fragment,
            null,
            toastNode,
            h(
              'div',
              {
                className: 'dsh-piano-concept',
                'data-dsh-piano-concept': '',
                'data-phase': phase,
                'data-theme': (snapshot.studio && snapshot.studio.theme) || 'dark',
                style: snapshot.studio && snapshot.studio.theme === 'light' ? { background: '#f5f4f0', color: '#1a1a1f' } : undefined,
                role: 'dialog',
                'aria-modal': 'true',
                'aria-label': copy.conceptTitle,
                'aria-describedby': 'dsh-piano-concept-hint',
              },
              h('canvas', { ref: canvasRef, className: 'dsh-piano-particles', 'aria-hidden': 'true' }),
              h(
                'div',
                {
                  ref: stageRef,
                  className: 'dsh-piano-stage',
                  tabIndex: -1,
                },
                (() => {
                  const st = snapshot.studio || { timbre: 'piano', volume: 0.8, sustain: false, theme: 'dark', metronome: false, bpm: 100, recording: false, recordedCount: 0 };
                  const btnStyle = {
                    padding: '4px 10px',
                    borderRadius: '999px',
                    border: st.theme === 'light' ? '1px solid rgba(0,0,0,0.2)' : '1px solid rgba(255,255,255,0.22)',
                    background: st.theme === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                    color: st.theme === 'light' ? '#1a1a1f' : '#fff',
                    fontSize: '12px',
                    cursor: 'pointer',
                  };
                  return h(
                    'div',
                    { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'center', zIndex: 5 } },
                    h(
                      'select',
                      {
                        'aria-label': '音色',
                        value: st.timbre,
                        style: btnStyle,
                        onChange: (e) => {
                          const timbre = e.target.value;
                          audio.configure({ timbre });
                          store.setStudio({ ...st, timbre });
                        },
                      },
                      h('option', { value: 'piano' }, '钢琴'),
                      h('option', { value: 'musicbox' }, '八音盒'),
                      h('option', { value: 'synth' }, '合成器'),
                    ),
                    h(
                      'input',
                      {
                        type: 'range',
                        min: 0,
                        max: 100,
                        'aria-label': '音量',
                        value: Math.round(st.volume * 100),
                        style: { width: '76px', cursor: 'pointer' },
                        onChange: (e) => {
                          const volume = Number(e.target.value) / 100;
                          audio.configure({ volume });
                          store.setStudio({ ...st, volume });
                        },
                      },
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: { ...btnStyle, opacity: st.sustain ? 1 : 0.72 },
                        onClick: () => {
                          const sustain = !st.sustain;
                          audio.configure({ sustain });
                          store.setStudio({ ...st, sustain });
                        },
                      },
                      st.sustain ? '延音：开' : '延音：关',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: btnStyle,
                        onClick: () => {
                          const metronome = !st.metronome;
                          clearMetronome();
                          if (metronome) {
                            audio.click();
                            metronomeTimer = setInterval(() => audio.click(), Math.round(60000 / (st.bpm || 100)));
                          }
                          store.setStudio({ ...st, metronome });
                        },
                      },
                      st.metronome ? `节拍器 ${st.bpm}` : '节拍器：关',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: btnStyle,
                        onClick: () => {
                          if (!st.recording) {
                            recordingEvents = [];
                            recordingStartedAt = Date.now();
                            store.setStudio({ ...st, recording: true, recordedCount: 0 });
                          } else {
                            store.setStudio({ ...st, recording: false, recordedCount: recordingEvents.length });
                          }
                        },
                      },
                      st.recording ? `停止录制 (${st.recordedCount})` : '录制',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: btnStyle,
                        disabled: recordingEvents.length === 0,
                        onClick: () => {
                          clearReplayTimers();
                          for (const ev of recordingEvents) {
                            const t = setTimeout(() => triggerConceptNote(ev.noteIndex, null), ev.atMs);
                            replayTimers.push(t);
                          }
                        },
                      },
                      '回放',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: btnStyle,
                        disabled: recordingEvents.length === 0,
                        onClick: async () => {
                          const blob = await audio.renderWav(recordingEvents, { timbre: st.timbre, sustain: st.sustain });
                          if (!blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `dsh-piano-${Date.now()}.wav`;
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(url), 1000);
                        },
                      },
                      '导出 WAV',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: btnStyle,
                        onClick: () => store.setStudio({ ...st, theme: st.theme === 'dark' ? 'light' : 'dark' }),
                      },
                      st.theme === 'dark' ? '浅色主题' : '深色主题',
                    ),
                  );
                })(),
                h(
                  'p',
                  { id: 'dsh-piano-concept-hint', className: 'dsh-piano-hint' },
                  h('span', { className: 'dsh-piano-hint-play' }, copy.conceptHintPlay),
                  h('span', { className: 'dsh-piano-esc' }, copy.conceptHintExit),
                ),
                h(
                  'div',
                  { className: 'dsh-piano-instrument' },
                  h(
                    'div',
                    { className: 'dsh-piano-keyboard' },
                    h('div', { className: 'dsh-piano-white-row' }, whiteKeys),
                    blackKeys,
                  ),
                ),
              ),
            ),
          );
          return wrapPortal(content);
        }

        ctx.effect(() => installStyles(), 'dsh-piano-shortcut: styles');

        ctx.effect(
          () => ctx.slots.inject('shell.overlay', () =>
            ctx.slots.register(
              {
                name: 'shell.overlay',
                id: 'dsh-piano-shortcut',
                order: 260,
                label: () => getCopy().title,
              },
              Overlay,
            )),
          'dsh-piano-shortcut: overlay',
        );

        ctx.effect(() => {
          window.addEventListener('keydown', onKeyDown, true);
          window.addEventListener('storage', onStorage);
          window.addEventListener(CHANGED_EVENT, syncMappings);
          window.addEventListener(PRESENCE_PING, onPresencePing);
          window.addEventListener(CONCEPT_ENTER, onConceptEnter);
          window.addEventListener(NINJA_ENTER, onNinjaEnter);
          window.dispatchEvent(new CustomEvent(PRESENCE_ACK, { detail: { at: Date.now() } }));
          return () => {
            disposed = true;
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('storage', onStorage);
            window.removeEventListener(CHANGED_EVENT, syncMappings);
            window.removeEventListener(PRESENCE_PING, onPresencePing);
            window.removeEventListener(CONCEPT_ENTER, onConceptEnter);
            window.removeEventListener(NINJA_ENTER, onNinjaEnter);
            clearConceptTimer();
            clearNinjaTimers();
            clearMetronome();
            clearReplayTimers();
            clearToastTimer();
            setShortcutCapture(false);
            const phase = store.getSnapshot().concept;
            if (phase !== 'idle') {
              store.setConcept('idle');
              restoreFocus();
            }
            audio.dispose();
            burstRef.current = null;
          };
        }, 'dsh-piano-shortcut: listeners and audio');
      },
    };

    function createStore(initialMappings) {
      let snapshot = {
        mappings: initialMappings,
        toast: null,
        concept: 'idle',
        ninja: { active: false, remainingSec: 30, score: 0 },
        studio: { timbre: 'piano', volume: 0.8, sustain: false, theme: 'dark', metronome: false, bpm: 100, recording: false, recordedCount: 0 },
      };
      const listeners = new Set();
      const emit = (patch) => {
        snapshot = { ...snapshot, ...patch };
        for (const listener of Array.from(listeners)) {
          try {
            listener();
          } catch {
            /* one listener must not prevent the others from updating */
          }
        }
      };
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        setMappings(mappings) {
          if (sameMappings(snapshot.mappings, mappings)) return;
          emit({ mappings });
        },
        setToast(toast) {
          if (toast === snapshot.toast) return;
          if (toast && snapshot.toast && toast.id === snapshot.toast.id && toast.text === snapshot.toast.text) return;
          emit({ toast });
        },
        setConcept(concept) {
          if (concept === snapshot.concept) return;
          emit({ concept });
        },
        setNinja(ninja) {
          emit({ ninja });
        },
        setStudio(studio) {
          emit({ studio });
        },
      };
    }

    return plugin;
  },
});
