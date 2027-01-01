# DSH 音阶快捷指令（DSH Piano Shortcut）

后台数字音阶与组合命令插件，属于 **DSH 音阶套件** 的主插件。

## 它做什么

- 在非输入状态按数字键 `1–7`，用 Web Audio 合成 C4–B4 的 `Do Re Mi Fa Sol La Si`。
- 记录最近 1.5 秒内的音符；当末尾序列与面板中的映射完全一致时触发对应命令，并显示 `已触发：…` toast。
- 支持默认的七条映射，也支持面板添加的自定义组合与 Host 斜杠命令。
- 上下文压缩与自定义 Host 命令使用当前会话绑定（`uiSession.adapter.current`，回退为 `retainedBy.mainView` 会话），并检查 DSH 返回的 `result.value.result.kind/text`：Agent 忙碌、历史为空或命令被拒绝时，会把真实原因显示在 `已触发：… · 未执行：…` toast 中，而不是静默当作成功。
- 面板右下角进入概念模式后：全屏黑幕转场、只显示钢琴、按键/点按产生音阶与彩虹粒子；`Esc` 结束转场并恢复 DSH；概念模式中不执行任何组合命令。

## 输入保护

- 输入框、文本域、下拉框、`contenteditable`、文本框角色、打开的弹窗/菜单/列表框中不触发快捷键。
- 带 `Ctrl` / `Alt` / `Meta` / `Shift` 的按键不触发。
- 概念模式激活时由捕获阶段接管键盘，并阻止事件继续传播。
- 插件卸载时移除 `keydown`、`storage` 与自定义事件监听，清空计时器，关闭 `AudioContext`，移除全屏层，并恢复进入前的焦点。

## 依赖的 DSH 能力

注入列表：`slots`、`locale`、`layout`、`shortcuts`、`uiSession`、`remote`、`remote:commands`。其中 `remote` 与 `remote:commands` 必须同时在 Cordis 的 `inject` 中声明，才能读取 `ctx.remote.commands.execute`（这是 DSH 官方 `ui-plan` 等插件使用的同一注入方式）。其余（`sessions`、`uiWorkspace`、`settingsNavigation`、`sidebarRight`）按需通过 `ctx.get()` 访问。未使用任何 DSH 私有模块导入。正常模式不绘制钢琴或悬浮按钮。
