/**
 * DSH Piano Command Panel — browser half.
 *
 * One global sidebar entry and one main-column page. The page is a plain list
 * manager: search, add, edit, delete, and restore defaults. It never renders a
 * piano or keyboard. Its bottom-right button is the only normal-mode entry to
 * concept mode, so the shortcut plugin needs no floating window.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-piano-panel',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState, useSyncExternalStore } = React;

    /* ================================================================== *
     * 1. Shared local protocol
     * ================================================================== */

    const PANEL_KEY = 'dsh-piano-panel';
    const STORAGE_KEY = 'dsh.piano.mappings.v1';
    const COOKIE_NAME = 'dsh_piano_mappings_v1';
    const CHANGED_EVENT = 'dsh-piano:mappings-changed';
    const PRESENCE_PING = 'dsh-piano:presence-ping';
    const PRESENCE_ACK = 'dsh-piano:presence-ack';
    const CONCEPT_ENTER = 'dsh-piano:concept-enter';
    const CONCEPT_ACK = 'dsh-piano:concept-ack';
    const NINJA_ENTER = 'dsh-piano:ninja-enter';
    const NINJA_ACK = 'dsh-piano:ninja-ack';
    const MAX_MAPPINGS = 64;
    const MAX_NOTES = 8;
    const INSTANCE_ID = makeId();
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

    const COPY = {
      zh: {
        entryLabel: '音阶指令',
        title: '音阶指令面板',
        subtitle: '管理数字音阶组合与 DSH 命令的对应关系。修改后立即生效，并保存在本机。',
        howto: '数字键 1–7 对应 Do Re Mi Fa Sol La Si；组合需在 1.5 秒内连续按完。',
        scaleHint: '仅在非输入状态触发；输入框聚焦或弹窗打开时不会抢占按键。',
        searchPlaceholder: '搜索组合或命令…',
        searchLabel: '搜索映射',
        resetDefaults: '恢复默认映射',
        resetConfirmText: '将覆盖当前全部映射。',
        confirmReset: '确认恢复',
        cancel: '取消',
        addTitle: '新增映射',
        editTitle: '编辑映射',
        comboLabel: '音阶组合',
        comboPlaceholder: '例如 1234',
        comboShort: '音阶组合',
        commandLabel: '对应命令',
        commandShort: '对应命令',
        actionsShort: '操作',
        customOption: '自定义斜杠命令…',
        customLabelField: '自定义命令',
        customPlaceholder: '以 / 开头，例如 /plan off',
        formHint: '组合仅支持数字 1–7，长度 2–8 位；自定义命令通过当前对话的 Host 命令接口执行，需以 / 开头。',
        addButton: '添加映射',
        saveEdit: '保存修改',
        cancelEdit: '取消编辑',
        edit: '编辑',
        remove: '删除',
        confirmRemove: '确认删除',
        emptyList: '还没有映射。可以在上方新增一条，或恢复默认映射。',
        noResults: '没有匹配的映射。',
        listLabel: '音阶组合映射列表',
        count: (count) => `共 ${count} 条映射`,
        footerHint: '修改后立即生效并保存在本机',
        mainConnected: '主插件已连接',
        mainMissing: '主插件未启用',
        enterConcept: '进入概念模式 →',
        enteringConcept: '正在进入…',
        conceptAria: '进入全屏概念演奏模式',
        enterNinja: '水果忍者模式 →',
        enteringNinja: '正在进入…',
        ninjaAria: '进入全屏水果忍者音阶模式（30 秒后自动退出）',
        savedAdd: '已添加并保存，立即生效。',
        savedEdit: '已保存修改，立即生效。',
        savedRemove: '已删除并保存，立即生效。',
        savedReset: '已恢复默认映射并保存。',
        commands: {
          'session.new': '开启新对话',
          'session.compact': '压缩上下文',
          'session.stop': '停止输出',
          'plugins.open': '打开插件市场',
          'workspace.files': '打开工作区/文件列表',
          'model.picker': '打开模型选择器',
          'usage.open': '打开统计/用量面板',
        },
        errors: {
          notes: '组合需要 2–8 位数字，且只能包含 1–7。',
          command: '请选择命令，或填写以 / 开头的自定义命令。',
          duplicate: '这个组合已经绑定了其他命令，请先编辑或删除原映射。',
          tooMany: '映射数量已达上限（64 条）。',
          saveFailed: '已应用到当前页面，但本地保存失败；刷新或重启后可能恢复为旧映射。',
          saveNoBackup: '已应用到当前页面并写入本机，但跨端口备份失败；重启后若本地端口变化，可能回到旧映射。',
          mainUnavailable: '未检测到主插件「DSH 音阶快捷指令」。请先在插件管理中启用它，再进入概念模式。',
        },
      },
      en: {
        entryLabel: 'Piano Commands',
        title: 'Piano Command Panel',
        subtitle: 'Manage the mappings between note combinations and DSH commands. Changes take effect immediately and are saved locally.',
        howto: 'Number keys 1–7 play Do Re Mi Fa Sol La Si. A combination must be completed within 1.5 seconds.',
        scaleHint: 'Shortcuts work outside text fields and closed dialogs, so normal typing is never intercepted.',
        searchPlaceholder: 'Search combinations or commands…',
        searchLabel: 'Search mappings',
        resetDefaults: 'Restore defaults',
        resetConfirmText: 'This replaces all current mappings.',
        confirmReset: 'Restore defaults',
        cancel: 'Cancel',
        addTitle: 'Add mapping',
        editTitle: 'Edit mapping',
        comboLabel: 'Note combination',
        comboPlaceholder: 'e.g. 1234',
        comboShort: 'Combination',
        commandLabel: 'Command',
        commandShort: 'Command',
        actionsShort: 'Actions',
        customOption: 'Custom slash command…',
        customLabelField: 'Custom command',
        customPlaceholder: 'Starts with /, e.g. /plan off',
        formHint: 'Combinations use only 1–7 and 2–8 notes. Custom commands run as Host slash commands in the current conversation and must start with /.',
        addButton: 'Add mapping',
        saveEdit: 'Save changes',
        cancelEdit: 'Cancel editing',
        edit: 'Edit',
        remove: 'Delete',
        confirmRemove: 'Confirm delete',
        emptyList: 'No mappings yet. Add one above or restore the defaults.',
        noResults: 'No mappings match this search.',
        listLabel: 'Note-to-command mappings',
        count: (count) => `${count} mapping${count === 1 ? '' : 's'}`,
        footerHint: 'Changes apply immediately and are saved locally',
        mainConnected: 'Shortcut plugin connected',
        mainMissing: 'Shortcut plugin disabled',
        enterConcept: 'Enter concept mode →',
        enteringConcept: 'Entering…',
        conceptAria: 'Enter full-screen concept performance mode',
        enterNinja: 'Fruit Ninja mode →',
        enteringNinja: 'Entering…',
        ninjaAria: 'Enter full-screen Fruit Ninja scale mode (auto-exits after 30s)',
        savedAdd: 'Added and saved. The mapping is active now.',
        savedEdit: 'Changes saved. The mapping is active now.',
        savedRemove: 'Deleted and saved.',
        savedReset: 'Default mappings restored and saved.',
        commands: {
          'session.new': 'Start a new chat',
          'session.compact': 'Compact the context',
          'session.stop': 'Stop generating',
          'plugins.open': 'Open Plugin Market',
          'workspace.files': 'Open Workspace / Files',
          'model.picker': 'Open model selector',
          'usage.open': 'Open Usage / Stats panel',
        },
        errors: {
          notes: 'A combination needs 2–8 digits, using only 1–7.',
          command: 'Choose a command, or enter a custom command that starts with /.',
          duplicate: 'This combination is already bound to another command. Edit or delete that mapping first.',
          tooMany: 'The mapping limit (64) has been reached.',
          saveFailed: 'Applied on this page, but local saving failed. A refresh or restart may restore the old mappings.',
          saveNoBackup: 'Applied on this page and saved for this port, but the cross-port backup failed. A restart on a different port may restore older mappings.',
          mainUnavailable: 'The DSH Piano Shortcut plugin is not responding. Enable it in Plugins before entering concept mode.',
        },
      },
    };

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

    function localeId(locale) {
      try {
        const snapshot = locale && typeof locale.getLocale === 'function' ? locale.getLocale() : null;
        if (typeof snapshot === 'string') return snapshot;
        if (snapshot && typeof snapshot === 'object') {
          return String(snapshot.active || snapshot.locale || snapshot.id || snapshot.localeId || '');
        }
      } catch {
        /* fall through to the default language */
      }
      return '';
    }

    function pickCopy(locale) {
      return /^en/i.test(localeId(locale)) ? COPY.en : COPY.zh;
    }

    function service(ctx, name) {
      try {
        return ctx && typeof ctx.get === 'function' ? ctx.get(name) : undefined;
      } catch {
        return undefined;
      }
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
    const COOKIE_CHUNK_SIZE = 3000;
    const COOKIE_SINGLE_LIMIT = 3600;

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
        /* ignore */
      }
      return pairs;
    }

    function readCookieRaw(name) {
      const pair = readAllCookiePairs().find((candidate) => candidate.name === name);
      return pair ? pair.value : null;
    }

    function readCookie(name) {
      const raw = readCookieRaw(name);
      if (raw === null) return null;
      try {
        return decodeURIComponent(raw);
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
        /* ignore */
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

    function writeCookiePayload(encoded) {
      const oldChunkIndexes = [];
      for (const pair of readAllCookiePairs()) {
        if (!pair.name.startsWith(COOKIE_CHUNK_PREFIX)) continue;
        const suffix = pair.name.slice(COOKIE_CHUNK_PREFIX.length);
        if (/^\d+$/.test(suffix)) oldChunkIndexes.push(Number(suffix));
      }
      try {
        if (encoded.length <= COOKIE_SINGLE_LIMIT) {
          document.cookie = `${COOKIE_NAME}=${encoded}; Path=/; Max-Age=31536000; SameSite=Lax`;
          if (readCookieRaw(COOKIE_NAME) !== encoded) return false;
          for (const index of oldChunkIndexes) {
            document.cookie = `${COOKIE_CHUNK_PREFIX}${index}=; Path=/; Max-Age=0; SameSite=Lax`;
          }
          return true;
        }
        const parts = [];
        for (let start = 0; start < encoded.length; start += COOKIE_CHUNK_SIZE) {
          parts.push(encoded.slice(start, start + COOKIE_CHUNK_SIZE));
        }
        for (let index = 0; index < parts.length; index += 1) {
          document.cookie = `${COOKIE_CHUNK_PREFIX}${index}=${parts[index]}; Path=/; Max-Age=31536000; SameSite=Lax`;
          if (readCookieRaw(`${COOKIE_CHUNK_PREFIX}${index}`) !== parts[index]) return false;
        }
        document.cookie = `${COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
        for (const index of oldChunkIndexes) {
          if (index >= parts.length) {
            document.cookie = `${COOKIE_CHUNK_PREFIX}${index}=; Path=/; Max-Age=0; SameSite=Lax`;
          }
        }
        return true;
      } catch {
        return false;
      }
    }

    function writeMappings(mappings) {
      const payload = JSON.stringify({ savedAt: Date.now(), mappings });
      let localOk = false;
      let cookieOk = false;
      try {
        window.localStorage.setItem(STORAGE_KEY, payload);
        localOk = true;
      } catch {
        localOk = false;
      }
      try {
        cookieOk = writeCookiePayload(encodeURIComponent(payload));
      } catch {
        cookieOk = false;
      }
      return { ok: localOk || cookieOk, localOk, cookieOk };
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

    function formatNotes(notes) {
      return notes.split('').join(' · ');
    }

    function commandLabel(mapping, copy) {
      if (mapping.command.startsWith('slash:')) return `${copy.customOption.replace(/…$/, '')} ${mapping.command.slice(6)}`;
      return copy.commands[mapping.command] || mapping.command;
    }

    /* ================================================================== *
     * 2. Styles — theme tokens only, no piano or decorative motion
     * ================================================================== */

    const STYLE = `
.dsh-piano-panel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}
.dsh-piano-panel *,
.dsh-piano-panel *::before,
.dsh-piano-panel *::after { box-sizing: border-box; }
.dsh-piano-panel-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 22px clamp(16px, 3vw, 32px) 24px;
}
.dsh-piano-panel-inner {
  width: 100%;
  max-width: 920px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dsh-piano-panel-header { display: flex; flex-direction: column; gap: 7px; }
.dsh-piano-panel-title-row { display: flex; align-items: center; gap: 9px; color: var(--dsw-alias-label-primary); }
.dsh-piano-panel-title-row svg { color: var(--dsw-alias-brand-primary); flex: none; }
.dsh-piano-panel-title {
  margin: 0;
  font-size: 20px;
  line-height: 1.3;
  font-weight: 650;
  letter-spacing: .01em;
}
.dsh-piano-panel-subtitle {
  margin: 0;
  max-width: 68ch;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 1.65;
}
.dsh-piano-panel-hintbox {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 11px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.65;
}
.dsh-piano-panel-hintbox p { margin: 0; }
.dsh-piano-panel-hintbox p:first-child { color: var(--dsw-alias-label-primary); }
.dsh-piano-panel-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.dsh-piano-panel-search { flex: 1 1 220px; min-width: 0; }
.dsh-piano-panel-reset-area {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
  min-height: 34px;
}
.dsh-piano-panel-reset-text {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.dsh-piano-panel .dsh-piano-input {
  height: 36px;
  width: 100%;
  min-width: 0;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  outline: none;
}
.dsh-piano-panel .dsh-piano-input::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: .82;
}
.dsh-piano-panel .dsh-piano-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-piano-panel .dsh-piano-select { padding: 0 8px; }
.dsh-piano-panel .dsh-piano-combo-input {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: .12em;
}
.dsh-piano-panel .dsh-piano-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-piano-panel .dsh-piano-btn:hover:not(:disabled) {
  border-color: var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-piano-panel .dsh-piano-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-piano-panel .dsh-piano-btn:disabled { cursor: default; opacity: .6; }
.dsh-piano-panel .dsh-piano-btn-ghost { background: transparent; }
.dsh-piano-panel .dsh-piano-btn-primary {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-brand-primary);
}
.dsh-piano-panel .dsh-piano-btn-danger {
  border-color: var(--dsw-alias-state-error-primary);
  background: transparent;
  color: var(--dsw-alias-state-error-primary);
}
.dsh-piano-panel .dsh-piano-btn-small { min-height: 28px; padding: 0 9px; font-size: 11px; }
.dsh-piano-panel .dsh-piano-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-piano-panel-form-title {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.4;
}
.dsh-piano-panel-form-grid {
  display: grid;
  grid-template-columns: minmax(140px, .7fr) minmax(190px, 1.3fr);
  gap: 10px;
}
.dsh-piano-panel-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dsh-piano-panel-label {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}
.dsh-piano-panel-form-hint {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.6;
}
.dsh-piano-panel-form-error {
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 1.55;
}
.dsh-piano-panel-form-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.dsh-piano-panel-status {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  color: var(--dsw-alias-state-success-primary);
  font-size: 12px;
  line-height: 1.6;
}
.dsh-piano-panel-status.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-piano-panel-list {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-piano-panel-list-head,
.dsh-piano-panel-row {
  display: grid;
  grid-template-columns: minmax(120px, .8fr) minmax(160px, 1.4fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
}
.dsh-piano-panel-list-head {
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: .04em;
}
.dsh-piano-panel-row {
  min-height: 48px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-piano-panel-row:last-child { border-bottom: none; }
.dsh-piano-panel-row[data-editing="true"] { background: var(--dsw-alias-bg-layer-2); }
.dsh-piano-panel-row-combo,
.dsh-piano-panel-row-command { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.dsh-piano-panel-row-label {
  display: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: .03em;
}
.dsh-piano-panel-combo-code {
  color: var(--dsw-alias-label-primary);
  font: 600 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: .06em;
  white-space: nowrap;
}
.dsh-piano-panel-command-text {
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.dsh-piano-panel-row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-piano-panel-empty {
  padding: 28px 16px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 1.65;
  text-align: center;
}
.dsh-piano-panel-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px clamp(16px, 3vw, 32px);
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.dsh-piano-panel-footer-copy {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 10px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
}
.dsh-piano-panel-presence { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.dsh-piano-panel-presence::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}
.dsh-piano-panel-presence.is-on::before { background: var(--dsw-alias-state-success-primary); }
.dsh-piano-panel-concept-btn {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 0 14px;
  border: 1px solid var(--dsw-alias-brand-primary);
  border-radius: 9px;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-piano-panel-concept-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); }
.dsh-piano-panel-concept-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-piano-panel-concept-btn:disabled { cursor: default; opacity: .6; }
@media (max-width: 680px) {
  .dsh-piano-panel-form-grid { grid-template-columns: minmax(0, 1fr); }
  .dsh-piano-panel-list-head { display: none; }
  .dsh-piano-panel-row { grid-template-columns: minmax(0, 1fr); gap: 9px; padding: 12px 14px; }
  .dsh-piano-panel-row-label { display: block; }
  .dsh-piano-panel-row-actions { justify-content: flex-start; }
  .dsh-piano-panel-footer { align-items: flex-start; flex-direction: column; }
  .dsh-piano-panel-concept-btn { align-self: flex-end; }
}
`;

    function installStyles() {
      const id = 'dsh-piano-panel-styles';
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
     * 3. Icons
     * ================================================================== */

    function PanelGlyph(props) {
      const size = props && typeof props.size === 'number' ? props.size : 20;
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 36 36',
          fill: 'none',
          'aria-hidden': true,
          focusable: false,
        },
        h('circle', { cx: 7, cy: 10.5, r: 2, fill: 'currentColor' }),
        h('circle', { cx: 7, cy: 18, r: 2, fill: 'currentColor' }),
        h('circle', { cx: 7, cy: 25.5, r: 2, fill: 'currentColor' }),
        h('path', {
          d: 'M12.5 10.5h6.5M12.5 18h4.5M12.5 25.5h7.5',
          stroke: 'currentColor',
          strokeWidth: 2.4,
          strokeLinecap: 'round',
          opacity: 0.7,
        }),
        h('path', {
          d: 'M21.5 22c1.6-4.2 3.4-6.2 5.6-6.2 2 0 3.1 1.4 3.8 3.9 0.6 2 1.5 3 2.8 3',
          stroke: 'currentColor',
          strokeWidth: 2.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      );
    }

    /* ================================================================== *
     * 4. Plugin
     * ================================================================== */

    const plugin = {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = service(ctx, 'locale');
        const copyFor = () => pickCopy(locale);
        const store = createMappingsStore(loadMappings());

        function saveMappings(next) {
          const safe = sanitizeMappings(next);
          const persisted = writeMappings(safe);
          store.publish(safe);
          try {
            window.dispatchEvent(new CustomEvent(CHANGED_EVENT, {
              detail: { originId: INSTANCE_ID, savedAt: Date.now(), mappings: safe },
            }));
          } catch {
            /* the panel still applied the change in memory */
          }
          return { ok: persisted.ok, backupOk: persisted.cookieOk, mappings: safe };
        }

        function syncFromStorage() {
          store.publish(loadMappings());
        }

        function onStorage(event) {
          if (event.key === STORAGE_KEY || event.key === null) syncFromStorage();
        }

        function onChanged(event) {
          const detail = event && event.detail;
          if (detail && detail.originId === INSTANCE_ID) return;
          syncFromStorage();
        }

        function requestConcept(timeoutMs) {
          return new Promise((resolve) => {
            let settled = false;
            const onAck = (event) => {
              if (settled) return;
              settled = true;
              cleanup();
              resolve(Boolean(event && event.detail && event.detail.ok));
            };
            const timer = setTimeout(() => {
              if (settled) return;
              settled = true;
              cleanup();
              resolve(false);
            }, timeoutMs || 700);
            function cleanup() {
              clearTimeout(timer);
              window.removeEventListener(CONCEPT_ACK, onAck);
            }
            window.addEventListener(CONCEPT_ACK, onAck);
            try {
              window.dispatchEvent(new CustomEvent(CONCEPT_ENTER));
            } catch {
              if (settled) return;
              settled = true;
              cleanup();
              resolve(false);
            }
          });
        }

        function requestNinja(timeoutMs) {
          return new Promise((resolve) => {
            let settled = false;
            const onAck = (event) => {
              if (settled) return;
              settled = true;
              cleanup();
              resolve(Boolean(event && event.detail && event.detail.ok));
            };
            const timer = setTimeout(() => {
              if (settled) return;
              settled = true;
              cleanup();
              resolve(false);
            }, timeoutMs || 700);
            function cleanup() {
              clearTimeout(timer);
              window.removeEventListener(NINJA_ACK, onAck);
            }
            window.addEventListener(NINJA_ACK, onAck);
            try {
              window.dispatchEvent(new CustomEvent(NINJA_ENTER));
            } catch {
              if (settled) return;
              settled = true;
              cleanup();
              resolve(false);
            }
          });
        }

        function SidebarIcon(props) {
          const size = props && typeof props.size === 'number' ? props.size : 18;
          return h(PanelGlyph, { size });
        }

        function Panel() {
          const [, setLocaleRevision] = useState(0);
          const [query, setQuery] = useState('');
          const [formNotes, setFormNotes] = useState('');
          const [formCommand, setFormCommand] = useState(COMMAND_IDS[0]);
          const [formCustom, setFormCustom] = useState('');
          const [editingId, setEditingId] = useState(null);
          const [formError, setFormError] = useState('');
          const [notice, setNotice] = useState(null);
          const [pendingDelete, setPendingDelete] = useState(null);
          const [confirmReset, setConfirmReset] = useState(false);
          const [enteringConcept, setEnteringConcept] = useState(false);
          const [mainAlive, setMainAlive] = useState(false);
          const comboInputRef = useRef(null);
          const mappings = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
          const copy = copyFor();

          useEffect(() => {
            if (!locale || typeof locale.subscribe !== 'function') return undefined;
            let unsubscribe;
            try {
              unsubscribe = locale.subscribe(() => setLocaleRevision((value) => value + 1));
            } catch {
              unsubscribe = undefined;
            }
            return () => {
              if (typeof unsubscribe === 'function') unsubscribe();
            };
          }, []);

          useEffect(() => {
            let cancelled = false;
            let pendingTimer = null;
            let lastAck = 0;
            const onAck = () => {
              lastAck = Date.now();
              if (!cancelled) setMainAlive(true);
            };
            const ping = () => {
              if (cancelled) return;
              const before = lastAck;
              try {
                window.dispatchEvent(new CustomEvent(PRESENCE_PING));
              } catch {
                /* ignore */
              }
              if (pendingTimer !== null) clearTimeout(pendingTimer);
              pendingTimer = setTimeout(() => {
                pendingTimer = null;
                if (!cancelled && lastAck === before) setMainAlive(false);
              }, 800);
            };
            window.addEventListener(PRESENCE_ACK, onAck);
            window.addEventListener('focus', ping);
            ping();
            const interval = setInterval(ping, 2500);
            return () => {
              cancelled = true;
              window.removeEventListener(PRESENCE_ACK, onAck);
              window.removeEventListener('focus', ping);
              clearInterval(interval);
              if (pendingTimer !== null) clearTimeout(pendingTimer);
            };
          }, []);

          function resetForm() {
            setFormNotes('');
            setFormCommand(COMMAND_IDS[0]);
            setFormCustom('');
            setEditingId(null);
            setFormError('');
          }

          function saveNotice(result, successText) {
            if (result.ok && result.backupOk) return { kind: 'ok', text: successText };
            if (result.ok) return { kind: 'error', text: copy.errors.saveNoBackup };
            return { kind: 'error', text: copy.errors.saveFailed };
          }

          function beginEdit(mapping) {
            setEditingId(mapping.id);
            setFormNotes(mapping.notes);
            if (mapping.command.startsWith('slash:')) {
              setFormCommand('custom');
              setFormCustom(mapping.command.slice(6));
            } else {
              setFormCommand(mapping.command);
              setFormCustom('');
            }
            setFormError('');
            setPendingDelete(null);
            setConfirmReset(false);
            setNotice(null);
            setTimeout(() => {
              const input = comboInputRef.current;
              if (input && typeof input.focus === 'function') {
                try {
                  input.focus({ preventScroll: true });
                } catch {
                  input.focus();
                }
              }
            }, 0);
          }

          function submitMapping(event) {
            event.preventDefault();
            const notes = normalizeNotes(formNotes);
            if (!notesAreValid(notes)) {
              setFormError(copy.errors.notes);
              return;
            }
            let command = '';
            if (formCommand === 'custom') {
              const line = formCustom.trim();
              if (line.startsWith('/')) command = normalizeCommand(`slash:${line}`);
            } else {
              command = normalizeCommand(formCommand);
            }
            if (!command) {
              setFormError(copy.errors.command);
              return;
            }
            const existing = mappings.find((mapping) => mapping.id === editingId);
            const conflict = mappings.find((mapping) => mapping.notes === notes && mapping.id !== editingId);
            if (conflict) {
              setFormError(copy.errors.duplicate);
              return;
            }
            let next;
            if (existing) {
              next = mappings.map((mapping) => (
                mapping.id === editingId ? { ...mapping, notes, command } : mapping
              ));
            } else {
              if (mappings.length >= MAX_MAPPINGS) {
                setFormError(copy.errors.tooMany);
                return;
              }
              next = mappings.concat([{ id: makeId(), notes, command }]);
            }
            const result = saveMappings(next);
            resetForm();
            setNotice(saveNotice(result, existing ? copy.savedEdit : copy.savedAdd));
          }

          function removeMapping(id) {
            const result = saveMappings(mappings.filter((mapping) => mapping.id !== id));
            setPendingDelete(null);
            if (editingId === id) resetForm();
            setNotice(saveNotice(result, copy.savedRemove));
          }

          function restoreDefaults() {
            const result = saveMappings(cloneDefaults());
            resetForm();
            setPendingDelete(null);
            setConfirmReset(false);
            setNotice(saveNotice(result, copy.savedReset));
          }

          async function enterConcept() {
            if (enteringConcept) return;
            setEnteringConcept(true);
            setNotice(null);
            const ok = await requestConcept(700);
            setEnteringConcept(false);
            if (!ok) setNotice({ kind: 'error', text: copy.errors.mainUnavailable });
          }

          async function enterNinja() {
            if (enteringConcept) return;
            setEnteringConcept(true);
            setNotice(null);
            const ok = await requestNinja(700);
            setEnteringConcept(false);
            if (!ok) setNotice({ kind: 'error', text: copy.errors.mainUnavailable });
          }

          const needle = query.trim().toLowerCase();
          const visibleMappings = needle
            ? mappings.filter((mapping) => {
              const command = commandLabel(mapping, copy);
              return mapping.notes.includes(needle)
                || formatNotes(mapping.notes).toLowerCase().includes(needle)
                || command.toLowerCase().includes(needle)
                || mapping.command.toLowerCase().includes(needle);
            })
            : mappings;
          const isEditing = Boolean(editingId && mappings.some((mapping) => mapping.id === editingId));

          return h(
            'div',
            { className: 'dsh-piano-panel', 'data-dsh-piano-panel': '' },
            h(
              'div',
              { className: 'dsh-piano-panel-scroll' },
              h(
                'div',
                { className: 'dsh-piano-panel-inner' },
                h(
                  'header',
                  { className: 'dsh-piano-panel-header' },
                  h(
                    'div',
                    { className: 'dsh-piano-panel-title-row' },
                    h(PanelGlyph, { size: 22 }),
                    h('h1', { className: 'dsh-piano-panel-title' }, copy.title),
                  ),
                  h('p', { className: 'dsh-piano-panel-subtitle' }, copy.subtitle),
                ),
                h(
                  'div',
                  { className: 'dsh-piano-panel-hintbox' },
                  h('p', null, copy.howto),
                  h('p', null, copy.scaleHint),
                ),
                h(
                  'div',
                  { className: 'dsh-piano-panel-toolbar' },
                  h('input', {
                    type: 'search',
                    className: 'dsh-piano-input dsh-piano-panel-search',
                    value: query,
                    onChange: (event) => setQuery(event.target.value),
                    placeholder: copy.searchPlaceholder,
                    'aria-label': copy.searchLabel,
                    autoComplete: 'off',
                  }),
                  confirmReset
                    ? h(
                      'div',
                      { className: 'dsh-piano-panel-reset-area' },
                      h('span', { className: 'dsh-piano-panel-reset-text' }, copy.resetConfirmText),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-piano-btn dsh-piano-btn-danger',
                          onClick: restoreDefaults,
                        },
                        copy.confirmReset,
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-piano-btn dsh-piano-btn-ghost',
                          onClick: () => setConfirmReset(false),
                        },
                        copy.cancel,
                      ),
                    )
                    : h(
                      'div',
                      { className: 'dsh-piano-panel-reset-area' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-piano-btn dsh-piano-btn-ghost',
                          onClick: () => {
                            setConfirmReset(true);
                            setPendingDelete(null);
                            setNotice(null);
                          },
                        },
                        copy.resetDefaults,
                      ),
                    ),
                ),
                h(
                  'form',
                  { className: 'dsh-piano-form', onSubmit: submitMapping, noValidate: true },
                  h('h2', { className: 'dsh-piano-panel-form-title' }, isEditing ? copy.editTitle : copy.addTitle),
                  h(
                    'div',
                    { className: 'dsh-piano-panel-form-grid' },
                    h(
                      'label',
                      { className: 'dsh-piano-panel-field' },
                      h('span', { className: 'dsh-piano-panel-label' }, copy.comboLabel),
                      h('input', {
                        ref: comboInputRef,
                        type: 'text',
                        inputMode: 'numeric',
                        autoComplete: 'off',
                        spellCheck: false,
                        className: 'dsh-piano-input dsh-piano-combo-input',
                        value: formNotes,
                        placeholder: copy.comboPlaceholder,
                        'aria-label': copy.comboLabel,
                        onChange: (event) => setFormNotes(event.target.value.replace(/[^1-7]/g, '').slice(0, MAX_NOTES)),
                      }),
                    ),
                    h(
                      'label',
                      { className: 'dsh-piano-panel-field' },
                      h('span', { className: 'dsh-piano-panel-label' }, copy.commandLabel),
                      h(
                        'select',
                        {
                          className: 'dsh-piano-input dsh-piano-select',
                          value: formCommand,
                          'aria-label': copy.commandLabel,
                          onChange: (event) => setFormCommand(event.target.value),
                        },
                        COMMAND_IDS.map((id) => h('option', { key: id, value: id }, copy.commands[id])),
                        h('option', { value: 'custom' }, copy.customOption),
                      ),
                    ),
                  ),
                  formCommand === 'custom'
                    ? h(
                      'label',
                      { className: 'dsh-piano-panel-field' },
                      h('span', { className: 'dsh-piano-panel-label' }, copy.customLabelField),
                      h('input', {
                        type: 'text',
                        className: 'dsh-piano-input',
                        value: formCustom,
                        maxLength: 160,
                        autoComplete: 'off',
                        spellCheck: false,
                        placeholder: copy.customPlaceholder,
                        'aria-label': copy.customLabelField,
                        onChange: (event) => setFormCustom(event.target.value),
                      }),
                    )
                    : null,
                  h('p', { className: 'dsh-piano-panel-form-hint' }, copy.formHint),
                  formError
                    ? h('p', { className: 'dsh-piano-panel-form-error', role: 'alert' }, formError)
                    : null,
                  h(
                    'div',
                    { className: 'dsh-piano-panel-form-actions' },
                    h(
                      'button',
                      { type: 'submit', className: 'dsh-piano-btn dsh-piano-btn-primary' },
                      isEditing ? copy.saveEdit : copy.addButton,
                    ),
                    isEditing
                      ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-piano-btn dsh-piano-btn-ghost',
                          onClick: () => {
                            resetForm();
                            setNotice(null);
                          },
                        },
                        copy.cancelEdit,
                      )
                      : null,
                  ),
                ),
                notice
                  ? h(
                    'p',
                    {
                      className: notice.kind === 'error'
                        ? 'dsh-piano-panel-status is-error'
                        : 'dsh-piano-panel-status',
                      role: notice.kind === 'error' ? 'alert' : 'status',
                      'aria-live': 'polite',
                    },
                    notice.text,
                  )
                  : null,
                h(
                  'section',
                  { className: 'dsh-piano-panel-list', 'aria-label': copy.listLabel },
                  visibleMappings.length === 0
                    ? h(
                      'div',
                      { className: 'dsh-piano-panel-empty' },
                      needle ? copy.noResults : copy.emptyList,
                    )
                    : [
                      h(
                        'div',
                        { key: 'head', className: 'dsh-piano-panel-list-head', 'aria-hidden': 'true' },
                        h('span', null, copy.comboShort),
                        h('span', null, copy.commandShort),
                        h('span', null, copy.actionsShort),
                      ),
                      ...visibleMappings.map((mapping) => {
                        const editing = mapping.id === editingId;
                        const deleting = mapping.id === pendingDelete;
                        return h(
                          'div',
                          {
                            key: mapping.id,
                            className: 'dsh-piano-panel-row',
                            'data-editing': editing ? 'true' : undefined,
                          },
                          h(
                            'div',
                            { className: 'dsh-piano-panel-row-combo' },
                            h('span', { className: 'dsh-piano-panel-row-label' }, copy.comboShort),
                            h('code', { className: 'dsh-piano-panel-combo-code' }, formatNotes(mapping.notes)),
                          ),
                          h(
                            'div',
                            { className: 'dsh-piano-panel-row-command' },
                            h('span', { className: 'dsh-piano-panel-row-label' }, copy.commandShort),
                            h('span', { className: 'dsh-piano-panel-command-text' }, commandLabel(mapping, copy)),
                          ),
                          h(
                            'div',
                            { className: 'dsh-piano-panel-row-actions' },
                            deleting
                              ? [
                                h(
                                  'button',
                                  {
                                    key: 'confirm',
                                    type: 'button',
                                    className: 'dsh-piano-btn dsh-piano-btn-small dsh-piano-btn-danger',
                                    onClick: () => removeMapping(mapping.id),
                                  },
                                  copy.confirmRemove,
                                ),
                                h(
                                  'button',
                                  {
                                    key: 'cancel',
                                    type: 'button',
                                    className: 'dsh-piano-btn dsh-piano-btn-small dsh-piano-btn-ghost',
                                    onClick: () => setPendingDelete(null),
                                  },
                                  copy.cancel,
                                ),
                              ]
                              : [
                                h(
                                  'button',
                                  {
                                    key: 'edit',
                                    type: 'button',
                                    className: 'dsh-piano-btn dsh-piano-btn-small dsh-piano-btn-ghost',
                                    onClick: () => beginEdit(mapping),
                                  },
                                  copy.edit,
                                ),
                                h(
                                  'button',
                                  {
                                    key: 'delete',
                                    type: 'button',
                                    className: 'dsh-piano-btn dsh-piano-btn-small dsh-piano-btn-ghost',
                                    onClick: () => {
                                      setPendingDelete(mapping.id);
                                      setConfirmReset(false);
                                      setNotice(null);
                                    },
                                  },
                                  copy.remove,
                                ),
                              ],
                          ),
                        );
                      }),
                    ],
                ),
              ),
            ),
            h(
              'footer',
              { className: 'dsh-piano-panel-footer' },
              h(
                'div',
                { className: 'dsh-piano-panel-footer-copy' },
                h('span', null, copy.count(mappings.length)),
                h('span', null, copy.footerHint),
                h(
                  'span',
                  { className: mainAlive ? 'dsh-piano-panel-presence is-on' : 'dsh-piano-panel-presence' },
                  mainAlive ? copy.mainConnected : copy.mainMissing,
                ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-piano-panel-concept-btn',
                  'data-dsh-piano-concept-entry': '',
                  'aria-label': copy.conceptAria,
                  title: mainAlive ? copy.enterConcept : copy.errors.mainUnavailable,
                  onClick: enterConcept,
                  disabled: enteringConcept,
                },
                enteringConcept ? copy.enteringConcept : copy.enterConcept,
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-piano-panel-concept-btn',
                  'data-dsh-piano-ninja-entry': '',
                  'aria-label': copy.ninjaAria,
                  title: mainAlive ? copy.enterNinja : copy.errors.mainUnavailable,
                  onClick: enterNinja,
                  disabled: enteringConcept,
                  style: { marginLeft: '8px' },
                },
                enteringConcept ? copy.enteringNinja : copy.enterNinja,
              ),
            ),
          );
        }

        ctx.effect(() => installStyles(), 'dsh-piano-panel: styles');

        ctx.effect(() => {
          window.addEventListener('storage', onStorage);
          window.addEventListener(CHANGED_EVENT, onChanged);
          return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener(CHANGED_EVENT, onChanged);
          };
        }, 'dsh-piano-panel: mapping sync');

        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              {
                name: 'sidebar.panellist',
                id: PANEL_KEY,
                order: 68,
                label: () => copyFor().entryLabel,
              },
              SidebarIcon,
            )),
          'dsh-piano-panel: sidebar entry',
        );

        ctx.effect(
          () => ctx.slots.inject('main', () =>
            ctx.slots.register({ name: 'main', key: PANEL_KEY }, Panel)),
          'dsh-piano-panel: main page',
        );
      },
    };

    function createMappingsStore(initial) {
      let mappings = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => mappings,
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        publish(next) {
          if (sameMappings(mappings, next)) return;
          mappings = next;
          for (const listener of Array.from(listeners)) {
            try {
              listener();
            } catch {
              /* keep notifying the remaining listeners */
            }
          }
        },
      };
    }

    return plugin;
  },
});
