# claude-code-ding

A Claude Code plugin that plays a Minecraft-style "ding" sound whenever Claude requests permission from you or finishes a response. Helps you stay in flow — wander off to read docs, drink coffee, or look out the window, and the ding pulls you back when Claude needs you.

## Install

```
/plugin marketplace add YunHerry/claude-code-ding
/plugin install claude-code-ding@claude-code-ding
```

Or to test from a local clone:

```
/plugin marketplace add E:\Projects\claude-code-ding
/plugin install claude-code-ding@claude-code-ding
```

## Slash commands

| Command | Effect |
|---|---|
| `/ding-volume 0.3` | Set volume (0.0 – 1.0) |
| `/ding-on Stop` | Enable ding for the `Stop` event |
| `/ding-off Notification` | Disable ding for the `Notification` event |
| `/ding-mute` | Silence everything |
| `/ding-unmute` | Restore both events |
| `/ding-test` | Play once with the current config |
| `/ding-config` | Print the current config |

Events: `Notification` (Claude is requesting permission) and `Stop` (Claude finished responding).

## Config

Lives at `~/.claude/claude-code-ding.config.json`. Slash commands write it for you, but you can also edit it directly:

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

Set `sound` to an absolute path to override the bundled sound with your own audio file.

## Platforms

- **Windows** — uses PowerShell + .NET `System.Windows.Media.MediaPlayer` (built into Windows 8+).
- **macOS** — uses `afplay` (built-in).
- **Linux** — uses `paplay`, falling back to `ffplay`, then `aplay`. Install one if you don't have it.

The plugin ships `assets/orb.wav` (33 KB) — WAV is universally playable. The original `assets/orb.ogg` is kept for reference.

## Credits

The bundled audio is derived from Minecraft's `entity.experience_orb.pickup` sound, copyright Mojang Studios. The plugin code is MIT-licensed; the audio is NOT — see [LICENSE](LICENSE). If you don't own a copy of Minecraft, point `config.sound` at a sound you do own.

Inspired by the [iChunUtil Ding mod](https://github.com/iChunIndustries/Ding-mod-jam), which adds the same ding to Minecraft itself.
