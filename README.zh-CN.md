# agent-ding

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-blue)](#平台支持)
[![Agents](https://img.shields.io/badge/agents-Claude%20Code%20%7C%20Codex%20%7C%20DSH-7c3aed)](#支持的-agent)

[English](README.md) | **简体中文**

一个面向 AI 编程 agent 的插件 —— 当 agent 需要你回应时(请求权限、直接提问或者回答结束),会播放一段简短的提示音。让你可以安心进入心流:去看文档、喝杯咖啡、望望窗外,等 agent 真的需要你的时候,这一声"叮"会把你拉回来。

完全基于各个 agent 原生的 plugin、hook 或事件系统运行 —— 没有守护进程、没有额外后台进程、除了 Node.js 之外不需要任何运行时依赖。

- **代码仓库:** [github.com/YunHerry/agent-ding](https://github.com/YunHerry/agent-ding)
- **灵感来源:** [iChunUtil Ding mod](https://github.com/iChunIndustries/Ding-mod-jam) —— 在 Minecraft 游戏里加入相同提示音的 mod。

## 支持的 agent

| Agent            | 插件 manifest / 入口 | 映射的原生事件                         |
| ---------------- | -------------------- | -------------------------------------- |
| Claude Code      | `.claude-plugin/`    | `Notification`、`Stop`                 |
| Codex            | `.codex-plugin/`     | `PermissionRequest`、`Stop`            |
| DeepSeek Harness | `cordis.patch.yml`   | 审批/提问工具调用、根会话 turn 结束     |

三种集成都共用 `scripts/play.mjs` 和同一份 JSON 配置。Codex 的 `PermissionRequest` 与 DSH 的审批/提问事件都会映射到 `Notification`;DSH 根会话 turn 完成会映射到 `Stop`,所以无论哪个 agent 触发事件,配置都保持一致。

## 为什么需要 agent-ding?

跑长任务时,大家通常会形成这样的节奏:发起一个改动 → 离开终端去做别的 → 几分钟后回来看进度。这中间有两个常见的"漏点":

1. agent 提前跑完了,你没注意 —— 几分钟白白浪费。
2. agent 卡在某个工具调用等你授权,而你忘了把它加进白名单 —— 同样几分钟白白浪费。

一个简短的音频提示就能闭合这个循环。你可以彻底离开终端,放心地相信:agent 一旦需要你,你立刻就会知道。

插件本身刻意保持极简:

- 两个逻辑事件:"agent 需要你" + "agent 完成响应"。
- 一个 Node.js 脚本 —— 选择对应平台的播放器,放一段简短的提示音。
- 七个斜杠命令(Claude Code)或一个 JSON 配置文件(Codex / DSH)来调整行为。

## 工作原理

```
Claude Code: Notification / Stop ───────────────┐
Codex: PermissionRequest / Stop ────────────────┼─▶ node scripts/play.mjs
DSH: 审批、提问、根会话 turn/end ──────────────┘     通过受管 subprocess
```

Claude Code 和 Codex 把各自的原生 hook 事件接到 Node 入口。DSH Host bundle 则观察已提交的 `session/event` 记录,并通过 DSH 的受管 subprocess 服务启动同一个入口。`PermissionRequest` 与 DSH 的审批/提问事件会归一化成 `Notification`;DSH 根会话 turn 结束会归一化成 `Stop`,所以面向用户的配置保持简单。

## 功能特性

- 开箱即用的两个逻辑事件 —— "需要你"(Claude Code 的 `Notification`、Codex 的 `PermissionRequest` 或 DSH 的审批/提问请求)和"完成"(`Stop` / DSH 根会话 turn 结束)。
- 每个事件可单独开关,所有 agent 共享同一个配置项。
- 全局静音 / 取消静音 —— 开会或专注时用得上。
- 音量可调,从 `0.0` 到 `1.0`。
- 通过 `config.sound` 把内置音效替换为你自己拥有的任意音频文件。
- 跨平台:Windows(PowerShell + MCI)、macOS(`afplay`)、Linux(`paplay` / `ffplay` / `aplay`)。
- XDG 风格的配置和状态路径 —— 不绑死在 `~/.claude` 或 `~/.codex` 里。
- Hook 模式静默失败 —— 永远不会阻塞 agent,也不会污染它的输出。
- 零运行时依赖,只需标准 Node.js,外加一个 33 KB 的 WAV 音频。

## 环境要求

- **Node.js ≥ 18** —— Claude Code、Codex 和 DSH 都运行在 Node.js 环境中。
- **一个系统音频播放器** —— Windows(PowerShell + MCI)和 macOS(`afplay`)是 OS 内置;Linux 上需要 `paplay`(PulseAudio,大多数发行版默认就有)、`ffplay` 或 `aplay` 三选一。

## 安装

### Claude Code

从公开 marketplace 安装:

```
/plugin marketplace add YunHerry/agent-ding
/plugin install agent-ding@agent-ding
```

或者从本地克隆安装(开发插件时很方便):

```
/plugin marketplace add <你的本地克隆路径>
/plugin install agent-ding@agent-ding
```

安装完成后,先跑 `/ding-test` 确认音频能正常播放。然后触发任意一次权限请求,或者等 Claude 完成一次回答 —— 你就能听到这一声"叮"。

### Codex

Codex 的插件 hook 还处于 "under development" 阶段,**默认是关的**。一次性配置:

```bash
# 1. 开启 plugin_hooks feature
codex features enable plugin_hooks

# 2. 添加 marketplace
codex plugin marketplace add YunHerry/agent-ding
```

然后启动 Codex,进 TUI 完成安装:

```bash
codex
```

在 TUI 里:

1. `/plugins` —— 在 `agent-ding` marketplace 下找到 **Agent Ding**,选 **Install**。
2. `/hooks` —— agent-ding 会出现在 `PermissionRequest` 和 `Stop` 下,状态是 **Review**。逐个打开确认信任。**不信任 hook 不会触发**。
3. 触发一次权限请求或者等 turn 结束 —— 听到"叮"声即成功。

Codex 每次启动都会提示 "under-development features enabled" 警告。想消除提示,在 `~/.codex/config.toml` 里加 `suppress_unstable_features_warning = true`。

### DeepSeek Harness

把仓库根目录作为 profile bundle 安装,然后重启该 profile:

```bash
dsh plugin --profile web add github:YunHerry/agent-ding
```

本地开发时,把同一条命令的来源改为本地克隆目录:

```bash
dsh plugin --profile web add <你的本地克隆路径>
```

Host 插件使用 DSH 的受管 subprocess 服务,所以音频播放不会阻塞 agent loop。它只观察当前 runtime root:权限请求和基本参数结构完整的 `ask_user_question` 工具调用映射到 `Notification`;正常完成、阻塞、失败或达到 token 上限的 turn 映射到 `Stop`。创建 subagent 的工具调用,以及当前仍由父 agent 拥有的 subagent 的全部关注/结束事件都保持静默。armed 的自动 Goal 将要排队下一轮时,两轮间短暂的 completed 或 blocked 边界也保持静默。用户主动取消、恢复时补记的中断 turn 保持静默。

## 快速上手

```text
/ding-test                  # Claude Code: 确认音频能正常播放
/ding-volume 0.3            # 调小音量
/ding-off Notification      # 只在完成时响,权限请求时不响
/ding-mute                  # 全部静音(开会模式)
/ding-unmute                # 恢复两个事件
/ding-config                # 查看当前配置
```

> **Codex 和 DSH 不会分发 agent-ding 的自定义斜杠命令。** 请看下方[配置](#配置)一节,通过直接编辑配置文件实现同样的操作。

## 斜杠命令(Claude Code 专属)

| 命令                     | 效果                                                                          |
| ------------------------ | ----------------------------------------------------------------------------- |
| `/ding-volume <0..1>`    | 设置音量,自动裁剪到 `[0.0, 1.0]` 区间。                                      |
| `/ding-on <Event>`       | 开启 `Notification`、`Stop` 或 `PermissionRequest`(自动归一化到 Notification)。 |
| `/ding-off <Event>`      | 关闭同样几个事件名。                                                          |
| `/ding-mute`             | 把两个事件都关掉。                                                            |
| `/ding-unmute`           | 把两个事件都打开。                                                            |
| `/ding-test`             | 用当前配置播放一次,忽略事件开关。                                            |
| `/ding-config`           | 以 JSON 形式打印当前配置。                                                    |

**事件说明**

- `Notification`(Claude Code) / `PermissionRequest`(Codex) / 审批或提问请求(DSH) —— agent 在请求你的关注,这些事件都会归一到同一个配置项。
- `Stop` / 根会话 `turn/end`(DSH) —— agent 完成一次回答或 turn。

## Codex 和 DSH 用户

Codex 和 DSH 不会分发 agent-ding 的自定义斜杠命令,所以调整配置需要直接编辑文件。配置文件路径遵循 XDG 规范:

| 平台          | 路径                                                                              |
| ------------- | --------------------------------------------------------------------------------- |
| macOS / Linux | `~/.config/agent-ding/config.json` (或 `$XDG_CONFIG_HOME/agent-ding/config.json`) |
| Windows       | `%APPDATA%\agent-ding\config.json`                                                |

用任何文本编辑器都可以打开:

```bash
# macOS / Linux
$EDITOR ~/.config/agent-ding/config.json

# Windows (cmd)
notepad "%APPDATA%\agent-ding\config.json"

# Windows (PowerShell)
code "$env:APPDATA\agent-ding\config.json"
```

配置文件是可选的;文件不存在时会使用下方默认值。Codex 和 DSH 用户可以自行创建父目录与 `config.json`,也可以用共用脚本初始化:

```bash
node <agent-ding-根目录>/plugins/agent-ding/scripts/play.mjs config volume 0.5
```

之后正常编辑保存即可 —— 三种集成都会在下一次事件触发时重新读取配置(不需要重启)。

## 配置

```json
{
  "volume": 0.5,
  "events": {
    "Notification": true,
    "Stop": true
  },
  "sound": null
}
```

| 字段                  | 类型                | 默认值  | 说明                                                                                          |
| --------------------- | ------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `volume`              | `number` `[0..1]`   | `0.5`   | 超出范围的值会被自动裁剪。                                                                    |
| `events.Notification` | `boolean`           | `true`  | agent 请求关注时是否响。涵盖 Claude Code 的 `Notification` 和 Codex 的 `PermissionRequest`。  |
| `events.Stop`         | `boolean`           | `true`  | agent 完成回答 / turn 时是否响。                                                              |
| `sound`               | `string \| null`    | `null`  | 自定义音频的绝对路径。如果文件不存在或无法读取,会回退到内置音效。                            |
| `debug`               | `boolean`           | `false` | 设为 `true` 时,每次 hook 触发都会写入 state 目录下的 `agent-ding.log`。等价于 `CLAUDE_CODE_DING_DEBUG=1` 但不用动环境变量。 |

**环境变量逃生口**(给测试和特殊场景用):
- `AGENT_DING_CONFIG_DIR` —— 整个 config 目录的覆盖值
- `AGENT_DING_STATE_DIR` —— 整个 state/log 目录的覆盖值

## 平台支持

播放脚本会自动识别操作系统,并挑选第一个可用的播放器。

| 平台    | 播放器                                                            | 备注                                                                                  |
| ------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Windows | PowerShell + MCI(`mciSendString`)                                | 无需额外安装,所有受支持的 Windows 版本均自带。                                       |
| macOS   | `afplay`                                                          | macOS 系统自带。                                                                      |
| Linux   | `paplay` → `ffplay` → `aplay`(取 `PATH` 中首个能找到的)         | 三者任选其一即可。PulseAudio 自带的 `paplay` 是最常见的默认项。                       |

插件附带 `assets/orb.wav`(33 KB)。选 WAV 是为了通用性 —— Windows 上不需要任何额外的解码器。

## 失败处理

Hook 绝对不能阻塞 agent,也不能往它的输出里乱塞东西。所以播放模式下所有失败分支都会静默退出(返回 `0`):

- 配置文件缺失或非法 → 用默认值。
- 音频文件缺失 → 静默退出。
- 平台未知,或者 Linux 上 `PATH` 里找不到任何播放器 → 静默退出。
- 任何 spawn 错误 → 静默退出。

斜杠命令和直接 CLI 调用则恰好相反 —— 既然是你主动触发的,就应该看到反馈。它们会把清晰的错误信息打到 `stderr`,并在参数有问题时以非零状态退出。

## 常见问题

- **完全听不到声音** —— Claude Code: 先跑 `/ding-test`。Codex: 编辑配置文件检查 `events.*` 是否被设为 `false`,然后用 `node "$CLAUDE_PLUGIN_ROOT/scripts/play.mjs" config test` 手动测一遍。
- **声音太大或太小** —— `/ding-volume 0.2`,或者直接编辑配置文件里的 `volume`。
- **想换一个声音** —— 把音频文件放在硬盘的任意位置,然后编辑配置文件,把 `"sound"` 改成 `"/absolute/path/to/your.wav"` 这样的绝对路径。
- **想看 hook 实际构造出什么命令** —— `node "$CLAUDE_PLUGIN_ROOT/scripts/play.mjs" --dry-run Notification`(或 `PermissionRequest` / `Stop`),会打印目标平台对应的播放器命令,但不实际启动音频。
- **打开诊断日志** —— 设置环境变量 `CLAUDE_CODE_DING_DEBUG=1` 然后再次触发事件。每次 hook 调用会往下面的日志文件追加一行结构化记录:
  - macOS / Linux: `~/.local/state/agent-ding/agent-ding.log`(或 `$XDG_STATE_HOME/agent-ding/agent-ding.log`)
  - Windows: `%LOCALAPPDATA%\agent-ding\agent-ding.log`

  记录内容是这次的决策结果(播放成功、被跳过、未知事件名、文件缺失、spawn 错误等)。用完后删掉文件即可。

  - **macOS / Linux:** 在 `~/.bashrc` 或 `~/.zshrc` 里加 `export CLAUDE_CODE_DING_DEBUG=1`,然后重开 shell 让 agent 继承。
  - **Windows (PowerShell):** `[Environment]::SetEnvironmentVariable("CLAUDE_CODE_DING_DEBUG", "1", "User")`,然后重启 agent。
  - **Windows (cmd):** `setx CLAUDE_CODE_DING_DEBUG 1`,然后重启 agent。

## 致谢与许可

插件代码使用 **MIT 协议** —— 见 [LICENSE](LICENSE)。

内置音频(`assets/orb.wav`)源自 Minecraft 的 `entity.experience_orb.pickup` 音效,版权归 Mojang Studios 所有。**这部分音频不在 MIT 协议范围内。** 如果你没有 Minecraft 的正版授权,请把 `config.sound` 指向一个你自己拥有的音频文件。

## 延伸阅读

- [Codex 和 DSH 用户](#codex-和-dsh-用户) —— 不靠斜杠命令也能调配置。
- [斜杠命令](#斜杠命令claude-code-专属) —— Claude Code 日常入口。
- [配置](#配置) —— 所有可调字段一览。
- [平台支持](#平台支持) —— 各平台用哪个播放器。
- [常见问题](#常见问题) —— 当"叮"声不响的时候。
