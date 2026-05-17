#!/usr/bin/env node
// agent-ding — play a ding sound on Claude Code / Codex hook events,
// or mutate the user config when called from a slash command.
//
// Usage:
//   node play.mjs <EventName>                    # hook mode (silent on failure)
//   node play.mjs config <subcommand> [args...]  # config mode (prints to user)
//   node play.mjs --dry-run <EventName>          # build command, print it, don't spawn

import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

// Plugin root is provided by both Claude Code and Codex when running as a
// plugin hook. Codex sets PLUGIN_ROOT natively plus CLAUDE_PLUGIN_ROOT as a
// compat alias; we check the legacy name first to stay in lockstep with
// existing Claude Code installs.
export function getPluginRoot() {
  const env = process.env.CLAUDE_PLUGIN_ROOT || process.env.PLUGIN_ROOT;
  return env ? resolve(env) : resolve(SCRIPT_DIR, "..");
}

// XDG-style config/state directories. Single source of truth across Claude
// Code, Codex, and any future agent — neutral location, not under ~/.claude
// or ~/.codex. Override via AGENT_DING_CONFIG_DIR / AGENT_DING_STATE_DIR
// for tests or unusual setups.
export function getConfigDir() {
  if (process.env.AGENT_DING_CONFIG_DIR) return process.env.AGENT_DING_CONFIG_DIR;
  if (process.platform === "win32") {
    return join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "agent-ding");
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "agent-ding");
}

export function getStateDir() {
  if (process.env.AGENT_DING_STATE_DIR) return process.env.AGENT_DING_STATE_DIR;
  if (process.platform === "win32") {
    return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "agent-ding");
  }
  return join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "agent-ding");
}

const PLUGIN_ROOT = getPluginRoot();
const DEFAULT_SOUND = join(PLUGIN_ROOT, "assets", "orb.wav");
const CONFIG_PATH = join(getConfigDir(), "config.json");
const LOG_PATH = join(getStateDir(), "agent-ding.log");
const TEMPLATE_PATH = join(PLUGIN_ROOT, "config.example.json");

// Events accepted from hooks. PermissionRequest (Codex) is treated as a
// synonym for Notification (Claude Code) so config has a single surface
// regardless of which agent fired the event.
const KNOWN_EVENTS = ["Notification", "Stop", "PermissionRequest"];
const EVENT_ALIASES = { PermissionRequest: "Notification" };
// Canonical event names that appear in the user's config file. Aliases
// (PermissionRequest) are NOT here — they resolve to a canonical name
// before any read or write.
const CONFIG_EVENTS = ["Notification", "Stop"];
const NO_ARG_SUBS = new Set(["mute", "unmute", "test", "show"]);

// --- pure helpers (testable) ---

export function clampVolume(input) {
  const n = Number(input);
  if (!Number.isFinite(n)) return 0.5;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

export function isKnownEvent(name) {
  return KNOWN_EVENTS.includes(name);
}

export function resolveEvent(name) {
  return EVENT_ALIASES[name] ?? name;
}

export function mergeWithDefaults(raw) {
  const defaults = {
    volume: 0.5,
    events: Object.fromEntries(CONFIG_EVENTS.map((e) => [e, true])),
    sound: null,
    debug: false,
  };
  if (!raw || typeof raw !== "object") return defaults;
  const events = { ...defaults.events, ...(raw.events && typeof raw.events === "object" ? raw.events : {}) };
  return {
    volume: clampVolume(raw.volume),
    events,
    sound: typeof raw.sound === "string" && raw.sound.length > 0 ? raw.sound : null,
    debug: raw.debug === true,
  };
}

export function loadConfig(path = CONFIG_PATH) {
  try {
    const text = readFileSync(path, "utf8");
    return mergeWithDefaults(JSON.parse(text));
  } catch {
    return mergeWithDefaults(null);
  }
}

function saveConfig(cfg, path = CONFIG_PATH) {
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}

// Gated by EITHER the `CLAUDE_CODE_DING_DEBUG` env var OR a `"debug": true`
// flag in the config file. The config-file path matters because some users
// can't set env vars in the shell that launches the agent (e.g., it can
// switch the agent's auth/billing mode). No-op when disabled — hooks must
// stay silent and fast. Never throws: a logging failure must not break the
// audio path.
let _debugFromConfigCache;
function isDebugFromConfig() {
  if (_debugFromConfigCache !== undefined) return _debugFromConfigCache;
  try {
    const text = readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(text);
    _debugFromConfigCache = parsed?.debug === true;
  } catch {
    _debugFromConfigCache = false;
  }
  return _debugFromConfigCache;
}

function logDebug(message) {
  if (!process.env.CLAUDE_CODE_DING_DEBUG && !isDebugFromConfig()) return;
  try {
    const dir = dirname(LOG_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    appendFileSync(LOG_PATH, `${new Date().toISOString()} ${message}\n`, "utf8");
  } catch {
    // swallow — debug logging must never fail the hook
  }
}

export function buildPlayCommand(plat, volume, file) {
  const vol = clampVolume(volume);
  if (plat === "win32") {
    const ps1 = join(PLUGIN_ROOT, "scripts", "play-win.ps1");
    return {
      cmd: "powershell",
      args: [
        "-NoProfile",
        "-WindowStyle", "Hidden",
        "-ExecutionPolicy", "Bypass",
        "-File", ps1,
        "-Path", file,
        "-Volume", String(Math.round(vol * 1000)),
      ],
    };
  }
  if (plat === "darwin") {
    return { cmd: "afplay", args: ["-v", String(vol), file] };
  }
  if (plat === "linux") {
    const players = [
      { cmd: "paplay", args: [`--volume=${Math.round(vol * 65536)}`, file] },
      { cmd: "ffplay", args: ["-nodisp", "-autoexit", "-loglevel", "quiet", "-volume", String(Math.round(vol * 100)), file] },
      { cmd: "aplay", args: ["-q", file] },
    ];
    for (const p of players) {
      const r = spawnSync("sh", ["-c", `command -v ${p.cmd}`], { stdio: "ignore" });
      if (r.status === 0) return p;
    }
    return null;
  }
  return null;
}

// --- play mode ---

function playSound(eventName, { dryRun = false } = {}) {
  if (!isKnownEvent(eventName)) {
    logDebug(`event=${eventName} skip=unknown_event`);
    return 0;
  }
  const effective = resolveEvent(eventName);
  const tag = effective === eventName ? "" : ` resolved=${effective}`;
  const cfg = loadConfig();
  if (cfg.events[effective] === false) {
    logDebug(`event=${eventName}${tag} skip=disabled_in_config`);
    return 0;
  }

  const file = cfg.sound && existsSync(cfg.sound) ? cfg.sound : DEFAULT_SOUND;
  if (!existsSync(file)) {
    logDebug(`event=${eventName}${tag} skip=sound_file_missing file=${file}`);
    return 0;
  }

  const built = buildPlayCommand(platform(), cfg.volume, file);
  if (!built) {
    logDebug(`event=${eventName}${tag} skip=no_player_available platform=${platform()}`);
    return 0;
  }

  if (dryRun) {
    logDebug(`event=${eventName}${tag} dry_run cmd=${built.cmd}`);
    process.stdout.write(`${built.cmd} ${built.args.join(" ")}\n`);
    return 0;
  }

  try {
    // Synchronous: blocks until the sound finishes (~0.8s).
    // Earlier attempts at spawn-and-detach were unreliable on Windows when
    // the parent shell was inside a Job Object — children got reaped or held
    // pipe handles open and the calling shell appeared "interrupted".
    const res = spawnSync(built.cmd, built.args, {
      stdio: "ignore",
      windowsHide: true,
    });
    if (res.error) {
      logDebug(`event=${eventName}${tag} spawn_error=${res.error.message} cmd=${built.cmd}`);
    } else if (res.status !== 0) {
      logDebug(`event=${eventName}${tag} player_exit=${res.status} cmd=${built.cmd}`);
    } else {
      logDebug(`event=${eventName}${tag} played file=${file} vol=${cfg.volume} cmd=${built.cmd}`);
    }
  } catch (err) {
    // swallow — hooks must not fail loudly
    logDebug(`event=${eventName}${tag} exception=${err.message}`);
  }
  return 0;
}

// --- config mode ---

function assertKnownEvent(name) {
  if (!KNOWN_EVENTS.includes(name)) {
    process.stderr.write(`unknown event: ${name}. Known: ${KNOWN_EVENTS.join(", ")}\n`);
    process.exit(1);
  }
}

function cmdVolume(cfg, args) {
  if (args.length !== 1) {
    process.stderr.write("usage: config volume <0..1>\n");
    process.exit(1);
  }
  const n = Number(args[0]);
  if (!Number.isFinite(n) || n < 0 || n > 1) {
    process.stderr.write(`volume must be 0..1, got ${args[0]}\n`);
    process.exit(1);
  }
  cfg.volume = n;
  saveConfig(cfg);
  process.stdout.write(`volume set to ${n}\n`);
}

function cmdOn(cfg, args, value) {
  if (args.length !== 1) {
    process.stderr.write(`usage: config ${value ? "on" : "off"} <EventName>\n`);
    process.exit(1);
  }
  assertKnownEvent(args[0]);
  const effective = resolveEvent(args[0]);
  cfg.events[effective] = value;
  saveConfig(cfg);
  process.stdout.write(`${args[0]} ${value ? "enabled" : "disabled"}\n`);
}

function cmdToggle(cfg, args) {
  if (args.length !== 1) {
    process.stderr.write("usage: config toggle <EventName>\n");
    process.exit(1);
  }
  assertKnownEvent(args[0]);
  const effective = resolveEvent(args[0]);
  const next = cfg.events[effective] === false ? true : !cfg.events[effective];
  cfg.events[effective] = next;
  saveConfig(cfg);
  process.stdout.write(`${args[0]} ${next ? "enabled" : "disabled"}\n`);
}

function cmdMute(cfg) {
  for (const e of CONFIG_EVENTS) cfg.events[e] = false;
  saveConfig(cfg);
  process.stdout.write("all events muted\n");
}

function cmdUnmute(cfg) {
  for (const e of CONFIG_EVENTS) cfg.events[e] = true;
  saveConfig(cfg);
  process.stdout.write("all events unmuted\n");
}

function cmdShow(cfg) {
  process.stdout.write(JSON.stringify(cfg, null, 2) + "\n");
}

function cmdTest(cfg) {
  const file = cfg.sound && existsSync(cfg.sound) ? cfg.sound : DEFAULT_SOUND;
  if (!existsSync(file)) {
    process.stderr.write(`sound file not found: ${file}\n`);
    process.exit(1);
  }
  const built = buildPlayCommand(platform(), cfg.volume, file);
  if (!built) {
    process.stderr.write(`no audio player available on ${platform()}\n`);
    process.exit(1);
  }
  try {
    // Synchronous: block until the sound finishes so the slash command sees a
    // clean exit and the user actually waits for the audible result.
    const res = spawnSync(built.cmd, built.args, {
      stdio: "ignore",
      windowsHide: true,
    });
    if (res.error) {
      process.stderr.write(`failed to spawn ${built.cmd}: ${res.error.message}\n`);
      process.exit(1);
    }
    if (res.status !== 0) {
      process.stderr.write(`${built.cmd} exited with code ${res.status}\n`);
      process.exit(1);
    }
    process.stdout.write(`played ${file} at volume ${cfg.volume} via ${built.cmd}\n`);
  } catch (err) {
    process.stderr.write(`could not play: ${err.message}\n`);
    process.exit(1);
  }
}

function runConfig(sub, args) {
  if (NO_ARG_SUBS.has(sub) && args.length > 0) {
    process.stderr.write(`config ${sub} takes no arguments\n`);
    process.exit(1);
  }

  let cfg;
  try {
    cfg = loadConfig();
    // If config file doesn't exist yet and template does, seed from template for first run.
    if (!existsSync(CONFIG_PATH) && existsSync(TEMPLATE_PATH)) {
      try {
        const tpl = JSON.parse(readFileSync(TEMPLATE_PATH, "utf8"));
        cfg = mergeWithDefaults(tpl);
      } catch {
        // fall back to defaults already loaded
      }
    }
  } catch (err) {
    process.stderr.write(`could not load config: ${err.message}\n`);
    process.exit(1);
  }

  switch (sub) {
    case "volume":
      return cmdVolume(cfg, args);
    case "on":
      return cmdOn(cfg, args, true);
    case "off":
      return cmdOn(cfg, args, false);
    case "toggle":
      return cmdToggle(cfg, args);
    case "mute":
      return cmdMute(cfg);
    case "unmute":
      return cmdUnmute(cfg);
    case "test":
      return cmdTest(cfg);
    case "show":
      return cmdShow(cfg);
    default:
      process.stderr.write(
        `unknown subcommand: ${sub}. Known: volume, on, off, toggle, mute, unmute, test, show\n`
      );
      process.exit(1);
  }
}

// --- entry ---

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    process.stderr.write("usage: play.mjs <EventName> | config <sub> [args]\n");
    process.exit(1);
  }

  let dryRun = false;
  const args = argv.filter((a) => {
    if (a === "--dry-run") {
      dryRun = true;
      return false;
    }
    return true;
  });

  if (args[0] === "config") {
    runConfig(args[1], args.slice(2));
    return;
  }

  // hook / play mode
  process.exit(playSound(args[0], { dryRun }));
}

// Only run main when invoked directly, not when imported by tests.
const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
