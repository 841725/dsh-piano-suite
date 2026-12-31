# DSH 音阶套件（DSH Piano Suite）

一个 DSH 插件包，包含两个可独立启用的插件：

| 插件 | 包目录 | 作用 |
| --- | --- | --- |
| DSH 音阶快捷指令（DSH Piano Shortcut） | `packages/shortcut` | 后台监听数字键 1–7，用 Web Audio 合成 C4–B4 音阶，识别 1.5 秒内的组合并触发 DSH 命令。 |
| DSH 音阶指令面板（DSH Piano Command Panel） | `packages/panel` | 在左侧栏提供「音阶指令」入口，用列表管理组合与命令的映射，并承载概念模式入口。 |

## 特性

- 数字键 `1 2 3 4 5 6 7` 对应 `Do Re Mi Fa Sol La Si`（C4–B4），使用 Web Audio API 实时合成，不加载音频文件，也不调用任何网络 API。
- 默认组合（组合需在 1.5 秒内连续按完）：

  | 组合 | 命令 |
  | --- | --- |
  | `1-2-3-4` | 开启新对话 |
  | `5-6-7-1` | 触发上下文压缩 |
  | `1-3-5-1` | 停止输出 |
  | `2-4-6-2` | 打开插件市场 |
  | `3-5-7-3` | 打开工作区/文件列表 |
  | `1-1-5-5` | 打开模型选择器 |
  | `7-6-5-4` | 打开统计/用量面板 |

- 左侧栏「音阶指令」→ 面板支持查看、搜索、新增、编辑、删除、恢复默认；修改立即生效并保存在本机。
- 面板右下角「进入概念模式 →」：转场后全屏黑幕，只剩钢琴；按数字键 1–7（或点按琴键，`Q W E R T` 为黑键）弹奏，每次发声都有彩虹粒子效果；按 `Esc` 播放结束转场并回到正常 DSH。概念模式不执行任何组合命令。
- 禁用「DSH 音阶快捷指令」会移除键盘监听、关闭音频上下文并卸载全屏层；正常输入框聚焦或弹窗打开时不会抢占按键，不影响正常打字。
- 正常模式下没有钢琴/键盘界面，也没有悬浮按钮；唯一常驻视觉反馈是触发时的 toast。概念模式是需求中明确要求的独立演奏场景。

## 安装

在 DSH 中通过「插件」→「添加插件」选择本目录；或由智能体调用 `plugin_manager` 的 `install_bundle`，目标为 `dsh-piano-suite` 目录。加载后套件内出现两个插件行，可分别开关。

也可以直接从 GitHub 克隆：

```bash
git clone https://github.com/841725/dsh-piano-suite.git
```

## 使用说明

1. 先在任意非输入状态（例如对话页空白处点一下）按数字键 1–7 试听音阶。
2. 在 1.5 秒内连续按出组合，看到 `已触发：…` toast 即表示已识别。压缩成功后会再显示 Host 返回的 `压缩上下文：…` 结果（例如 `No compactable history yet.` 或 `Compacted …`）。命令若被 DSH 拒绝或失败，会显示 `已触发：… · 未执行：原因`。例如 `/compact` 只在当前对话的 Agent 空闲时可用；正在生成回复时会显示 “agent is not idle” 一类原因，等本轮结束后再按一次即可。
3. 打开左侧栏「音阶指令」管理映射。删除与恢复默认都需要二次确认。
4. 面板右下角进入概念模式；退出按 `Esc`。

## 命令分发顺序

优先调用 DSH 提供的公共接口：

| 命令 | 优先接口 | 无法直接调用时的回退 |
| --- | --- | --- |
| 开启新对话 | `ctx.uiWorkspace.startSession()` | 点击可见的新会话按钮 |
| 压缩上下文 | 当前 Session binding（`ctx.uiSession.adapter.current`，回退为 `retainedBy.mainView` 会话）+ `ctx.remote.commands.execute(sessionId, '/compact', [])` | 无；会把 Host 返回的 `result.value.result.kind/text` 作为失败原因显示出来 |
| 停止输出 | 点击可见的「停止生成 / Stop generating」按钮 | 无；当前没有正在生成的回复时提示未找到停止按钮 |
| 打开插件市场 | `ctx.slots.entries('main')` + `ctx.layout.selectPanel('dsh-market'｜'plugins')` | 点击可见的市场/插件入口 |
| 打开工作区/文件列表 | `ctx.sidebarRight.openTab('files')` | 点击可见的文件入口 |
| 打开模型选择器 | 无独立公共打开方法 | 点击带模型 aria-label 的菜单触发器 |
| 打开统计/用量面板 | 已注册的 `token-usage` / `usage-billing` / `usage` 主面板 + `ctx.layout.selectPanel()` | 依次：点击可见的「使用统计」/用量入口 → 切到对话并点击内置「统计」视图标签 → 打开已注册的「用量与费用」设置页 → 点击泛用量入口 |

自定义斜杠命令（面板中选择「自定义斜杠命令…」）走当前会话的 `ctx.remote.commands.execute(sessionId, line, [])`，因此只适用于 Host 命令，不适用于仅供前端使用的 `/model` 之类客户端命令。

## 持久化

映射保存在浏览器 `localStorage` 的 `dsh.piano.mappings.v1`，同时写入仅限当前主机（`127.0.0.1` / `localhost`）、`Path=/` 的站点 cookie（`dsh_piano_mappings_v1`，较大配置自动分片为 `dsh_piano_mappings_v1__chunk_0…n`，每片 3000 字符以内）。DSH 桌面端每次启动的本地端口可能变化，cookie 按主机共享、不按端口隔离，因此可以跨端口保留配置。若浏览器拒绝 cookie，`localStorage` 仍保存当前端口配置，面板会明确提示“跨端口备份失败”，不会伪称完整保存；若两者都失败，则提示本地保存失败。无论存储结果如何，本次修改都通过页面事件立即应用到主插件。

## 已知限制

- 正常模式下，数字快捷键只在焦点不在输入框、可编辑区域、打开的菜单或弹窗内时生效，这是为了不干扰打字。
- 模型选择器没有独立的公开打开接口，因此通过可访问名称定位并点击其可见按钮；若宿主改动该按钮结构，需要更新回退选择器。
- 用量入口取决于当前启用的用量插件。本机当前只注册了 `usage-billing` 的「用量与费用」设置页和侧栏入口、未注册其主面板，`token-usage` 也未启用；因此默认用量组合会按上表的回退顺序打开可见的「使用统计」入口、内置「统计」视图或「用量与费用」设置页。
- 上下文压缩依赖 DSH 的 `/compact` Host 命令；Agent 正在生成、正在压缩或历史为空时 DSH 会拒绝执行，插件不绕过该限制，只负责把真实原因显示出来。
- 概念模式通过浏览器层的捕获监听与 `shortcuts.recording()`（在支持的桌面环境）接管输入；系统级快捷键不在此列。
- 本包在 DSH `0.4.0-rc.2` 上开发；界面颜色全部取自 DSH 主题令牌，实际观感会随当前主题变化。

## 开发与测试

- 浏览器端文件是 DSH ModuleLoader 可直接加载的普通脚本，无需构建步骤。
- 测试使用 Node 内置 `node:test`，不需要安装依赖：`node --test tests/behavior.test.mjs`。
- 本机 DSH 版本：`0.4.0-rc.2`。

## 许可证

[MIT](LICENSE) © 2026 841725
