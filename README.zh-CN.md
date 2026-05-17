# claude-code-ding

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-blue)](#平台支持)
[![Claude Code Plugin](https://img.shields.io/badge/Claude%20Code-Plugin-7c3aed)](https://docs.claude.com/en/docs/claude-code)

[English](README.md) | **简体中文**

一个 Claude Code 插件 —— 当 Claude 需要你回应时(请求工具权限、或回答结束),会播放一段简短的 Minecraft 风格的"叮"声。让你可以安心进入心流:去看文档、喝杯咖啡、望望窗外,等 Claude 真的需要你的时候,这一声"叮"会把你拉回来。

它完全基于 Claude Code 原生的 hook 机制运行 —— 没有守护进程、没有后台服务、除了 Node.js 之外不需要任何额外依赖。

- **代码仓库:** [github.com/YunHerry/claude-code-ding](https://github.com/YunHerry/claude-code-ding)
- **灵感来源:** [iChunUtil Ding mod](https://github.com/iChunIndustries/Ding-mod-jam) —— 在 Minecraft 游戏里加入相同提示音的 mod。

## 为什么需要 claude-code-ding?

跑长任务时,大家通常会形成这样的节奏:发起一个改动 → 离开终端去做别的 → 几分钟后回来看进度。这中间有两个常见的"漏点":

1. Claude 提前跑完了,你没注意 —— 几分钟白白浪费。
2. Claude 卡在某个工具调用等你授权,而你忘了把它加进白名单 —— 同样几分钟白白浪费。

一个简短的音频提示就能闭合这个循环。你可以彻底离开终端,放心地相信:Claude 一旦需要你,你立刻就会知道。

插件本身刻意保持极简:

- 两个 hook:`Notification`(Claude 需要你)和 `Stop`(Claude 完成响应)。
- 一个 Node.js 脚本 —— 选择对应平台的播放器,放一段简短的提示音。
- 七个斜杠命令 —— 全部用来修改同一个 JSON 配置文件。

## 工作原理

```
┌──────────────────────────────────────────────────────────────┐
│ Claude Code                                                  │
│   ├─ hook: Notification / Stop  ─────┐                       │
│   └─ 斜杠命令: /ding-volume 0.3       │                       │
└──────────────────────────────────────│───────────────────────┘
                                       │
                                       ▼
                           node scripts/play.mjs
                                       │
                       ┌───────────────┴───────────────┐
                       ▼                               ▼
              读取配置 →                       修改 ~/.claude/
              拼接平台命令 →                   claude-code-ding.config.json
              启动播放器                       (volume / events / sound)
```

`hooks/hooks.json` 把两个 Claude Code 事件都接到同一个 Node 入口 —— `scripts/play.mjs`。同一个脚本也负责处理斜杠命令引发的配置修改,所以理解或修改行为时,只需要看一个文件。

## 功能特性

- 开箱即用的两个事件 —— `Notification`(权限请求)和 `Stop`(回答结束)。
- 每个事件可单独开关,只想听其中一个也完全可以。
- 全局静音 / 取消静音 —— 开会或专注时用得上。
- 音量可调,从 `0.0` 到 `1.0`。
- 通过 `config.sound` 把内置音效替换为你自己拥有的任意音频文件。
- 跨平台:Windows(PowerShell + MCI)、macOS(`afplay`)、Linux(`paplay` / `ffplay` / `aplay`)。
- Hook 模式静默失败 —— 永远不会阻塞 Claude Code,也不会污染它的输出。
- 零运行时依赖,只需标准 Node.js,外加一个 33 KB 的 WAV 音频。

## 环境要求

- **Node.js ≥ 18** —— Claude Code 自己就跑在 Node 上,只要你能在终端跑 `claude`,Node 就已经准备好了。
- **一个系统音频播放器** —— Windows(PowerShell + MCI)和 macOS(`afplay`)都是 OS 内置;Linux 上需要 `paplay`(PulseAudio,大多数发行版默认就有)、`ffplay` 或 `aplay` 三选一。

## 安装

从公开 marketplace 安装:

```
/plugin marketplace add YunHerry/claude-code-ding
/plugin install claude-code-ding@claude-code-ding
```

或者从本地克隆安装(开发插件时很方便):

```
/plugin marketplace add <你的本地克隆路径>
/plugin install claude-code-ding@claude-code-ding
```

安装完成后,先跑 `/ding-test` 确认音频能正常播放。然后触发任意一次权限请求,或者等 Claude 完成一次回答 —— 你就能听到这一声"叮"。

## 快速上手

```text
/ding-test                  # 确认音频能正常播放
/ding-volume 0.3            # 调小音量
/ding-off Notification      # 只在 Claude 完成回答时响,权限请求时不响
/ding-mute                  # 全部静音(比如开会的时候)
/ding-unmute                # 恢复两个事件
/ding-config                # 查看当前配置
```

## 斜杠命令

| 命令                     | 效果                                                       |
| ------------------------ | ---------------------------------------------------------- |
| `/ding-volume <0..1>`    | 设置音量,自动裁剪到 `[0.0, 1.0]` 区间。                   |
| `/ding-on <Event>`       | 开启 `Notification` 或 `Stop` 事件的提示音。               |
| `/ding-off <Event>`      | 关闭 `Notification` 或 `Stop` 事件的提示音。               |
| `/ding-mute`             | 把两个事件都关掉。                                         |
| `/ding-unmute`           | 把两个事件都打开。                                         |
| `/ding-test`             | 用当前配置播放一次,忽略事件开关。                         |
| `/ding-config`           | 以 JSON 形式打印当前配置。                                 |

**事件说明**

- `Notification` —— Claude 在请求你的关注(通常是权限提示)。
- `Stop` —— Claude 完成回答,等你下一次输入。

## 配置

配置文件位于 `~/.claude/claude-code-ding.config.json`。斜杠命令会自动帮你写入,但它就是普通的 JSON,直接编辑也完全可以:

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
| `events.Notification` | `boolean`           | `true`  | Claude 请求权限时是否响。                                                                     |
| `events.Stop`         | `boolean`           | `true`  | Claude 完成回答时是否响。                                                                     |
| `sound`               | `string \| null`    | `null`  | 自定义音频的绝对路径。如果文件不存在或无法读取,会回退到内置音效。                            |

## 平台支持

播放脚本会自动识别操作系统,并挑选第一个可用的播放器。

| 平台    | 播放器                                                            | 备注                                                                                  |
| ------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Windows | PowerShell + MCI(`mciSendString`)                                | 无需额外安装,所有受支持的 Windows 版本均自带。                                       |
| macOS   | `afplay`                                                          | macOS 系统自带。                                                                      |
| Linux   | `paplay` → `ffplay` → `aplay`(取 `PATH` 中首个能找到的)         | 三者任选其一即可。PulseAudio 自带的 `paplay` 是最常见的默认项。                       |

插件附带 `assets/orb.wav`(33 KB)。选 WAV 是为了通用性 —— Windows 上不需要任何额外的解码器。

## 失败处理

Hook 绝对不能阻塞 Claude Code,也不能往它的输出里乱塞东西。所以播放模式下所有失败分支都会静默退出(返回 `0`):

- 配置文件缺失或非法 → 用默认值。
- 音频文件缺失 → 静默退出。
- 平台未知,或者 Linux 上 `PATH` 里找不到任何播放器 → 静默退出。
- 任何 spawn 错误 → 静默退出。

斜杠命令则恰好相反 —— 既然是你主动触发的,就应该看到反馈。它们会把清晰的错误信息打到 `stderr`,并在参数有问题时(音量超界、事件名拼错、写文件失败)以非零状态退出。

## 常见问题

- **完全听不到声音** —— 先跑 `/ding-test`。如果它报错,信息里会说明是 Linux 缺播放器,还是音频文件读不出来。
- **`/ding-test` 能响,但事件不响** —— 看一下 `/ding-config`。对应事件的 `events` 项很可能是 `false`。
- **声音太大或太小** —— `/ding-volume 0.2`(或任何 `[0.0, 1.0]` 之间的值)。
- **想换一个声音** —— 把音频文件放在硬盘的任意位置,然后编辑 `~/.claude/claude-code-ding.config.json`,把 `"sound"` 改成 `"/absolute/path/to/your.wav"` 这样的绝对路径。
- **想看 hook 实际构造出什么命令** —— `node "$CLAUDE_PLUGIN_ROOT/scripts/play.mjs" --dry-run Notification` 会打印目标平台对应的播放器命令,但不实际启动音频。报 bug 时把这段输出贴上来,维护者就能看到你的平台解析成了什么。
- **打开诊断日志** —— 把环境变量 `CLAUDE_CODE_DING_DEBUG` 设为 `1` 再触发事件。之后每次 hook 调用都会往 `~/.claude/claude-code-ding.log` 追加一行结构化记录(播放成功、被跳过、未知事件名、文件缺失、spawn 错误等)。报 bug 时把这段日志贴上来,用完后删掉文件就行。
  - **macOS / Linux:** 在 `~/.bashrc` 或 `~/.zshrc` 里加 `export CLAUDE_CODE_DING_DEBUG=1`,然后重开 shell(让 Claude Code 继承)。
  - **Windows (PowerShell):** `[Environment]::SetEnvironmentVariable("CLAUDE_CODE_DING_DEBUG", "1", "User")`,然后重启 Claude Code。
  - **Windows (cmd):** `setx CLAUDE_CODE_DING_DEBUG 1`,然后重启 Claude Code。

## 致谢与许可

插件代码使用 **MIT 协议** —— 见 [LICENSE](LICENSE)。

内置音频(`assets/orb.wav`)源自 Minecraft 的 `entity.experience_orb.pickup` 音效,版权归 Mojang Studios 所有。**这部分音频不在 MIT 协议范围内。** 如果你没有 Minecraft 的正版授权,请把 `config.sound` 指向一个你自己拥有的音频文件。

## 延伸阅读

- [斜杠命令](#斜杠命令) —— 日常使用的全部入口。
- [配置](#配置) —— 所有可调字段一览。
- [平台支持](#平台支持) —— 各平台用哪个播放器。
- [常见问题](#常见问题) —— 当"叮"声不响的时候。
