// Unit tests for scripts/play.mjs — runs with `node --test`.
// Covers the four exported pure helpers per docs/specs/2026-05-17-design.md.

import { test, describe, before, after } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  clampVolume,
  isKnownEvent,
  resolveEvent,
  mergeWithDefaults,
  loadConfig,
  buildPlayCommand,
  getConfigDir,
  getStateDir,
} from "./play.mjs";

describe("clampVolume", () => {
  test("passes through values in [0, 1]", () => {
    assert.equal(clampVolume(0), 0);
    assert.equal(clampVolume(0.5), 0.5);
    assert.equal(clampVolume(1), 1);
  });

  test("clamps values above 1 down to 1", () => {
    assert.equal(clampVolume(1.5), 1);
    assert.equal(clampVolume(99), 1);
  });

  test("clamps negative values up to 0", () => {
    assert.equal(clampVolume(-0.5), 0);
    assert.equal(clampVolume(-100), 0);
  });

  test("accepts numeric strings", () => {
    assert.equal(clampVolume("0.3"), 0.3);
    assert.equal(clampVolume("2"), 1);
    assert.equal(clampVolume("-1"), 0);
  });

  test("falls back to 0.5 for non-finite inputs", () => {
    assert.equal(clampVolume(NaN), 0.5);
    assert.equal(clampVolume(Infinity), 0.5);
    assert.equal(clampVolume(-Infinity), 0.5);
    assert.equal(clampVolume("garbage"), 0.5);
    assert.equal(clampVolume(undefined), 0.5);
  });
});

describe("mergeWithDefaults", () => {
  const expectedDefaults = {
    volume: 0.5,
    events: { Notification: true, Stop: true },
    sound: null,
    debug: false,
  };

  test("null yields defaults", () => {
    assert.deepEqual(mergeWithDefaults(null), expectedDefaults);
  });

  test("undefined yields defaults", () => {
    assert.deepEqual(mergeWithDefaults(undefined), expectedDefaults);
  });

  test("non-object input yields defaults", () => {
    assert.deepEqual(mergeWithDefaults("not an object"), expectedDefaults);
    assert.deepEqual(mergeWithDefaults(42), expectedDefaults);
  });

  test("empty object yields defaults", () => {
    assert.deepEqual(mergeWithDefaults({}), expectedDefaults);
  });

  test("preserves valid volume", () => {
    assert.equal(mergeWithDefaults({ volume: 0.7 }).volume, 0.7);
  });

  test("clamps out-of-range volume", () => {
    assert.equal(mergeWithDefaults({ volume: 5 }).volume, 1);
    assert.equal(mergeWithDefaults({ volume: -1 }).volume, 0);
  });

  test("recovers default volume on garbage input", () => {
    assert.equal(mergeWithDefaults({ volume: "garbage" }).volume, 0.5);
  });

  test("merges partial events with defaults", () => {
    const result = mergeWithDefaults({ events: { Notification: false } });
    assert.equal(result.events.Notification, false);
    assert.equal(result.events.Stop, true);
  });

  test("rejects invalid events field", () => {
    assert.deepEqual(mergeWithDefaults({ events: null }).events, expectedDefaults.events);
    assert.deepEqual(mergeWithDefaults({ events: "string" }).events, expectedDefaults.events);
  });

  test("preserves valid sound path", () => {
    assert.equal(mergeWithDefaults({ sound: "/abs/path.wav" }).sound, "/abs/path.wav");
  });

  test("rejects empty sound string", () => {
    assert.equal(mergeWithDefaults({ sound: "" }).sound, null);
  });

  test("rejects non-string sound", () => {
    assert.equal(mergeWithDefaults({ sound: 42 }).sound, null);
    assert.equal(mergeWithDefaults({ sound: { path: "x" } }).sound, null);
  });

  test("preserves explicit debug: true", () => {
    assert.equal(mergeWithDefaults({ debug: true }).debug, true);
  });

  test("explicit debug: false stays false", () => {
    assert.equal(mergeWithDefaults({ debug: false }).debug, false);
  });

  test("coerces non-strict-true debug values to false", () => {
    assert.equal(mergeWithDefaults({ debug: "yes" }).debug, false);
    assert.equal(mergeWithDefaults({ debug: 1 }).debug, false);
    assert.equal(mergeWithDefaults({ debug: null }).debug, false);
    assert.equal(mergeWithDefaults({ debug: undefined }).debug, false);
  });
});

describe("loadConfig", () => {
  let tmpDir;

  before(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "ding-test-"));
  });

  after(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  test("returns defaults when file missing", () => {
    const cfg = loadConfig(join(tmpDir, "nonexistent.json"));
    assert.equal(cfg.volume, 0.5);
    assert.equal(cfg.events.Notification, true);
    assert.equal(cfg.events.Stop, true);
    assert.equal(cfg.sound, null);
  });

  test("returns defaults when file is invalid JSON", () => {
    const path = join(tmpDir, "bad.json");
    writeFileSync(path, "{not json");
    const cfg = loadConfig(path);
    assert.equal(cfg.volume, 0.5);
    assert.equal(cfg.events.Notification, true);
  });

  test("loads and normalizes valid file", () => {
    const path = join(tmpDir, "good.json");
    writeFileSync(
      path,
      JSON.stringify({ volume: 0.8, events: { Notification: false } })
    );
    const cfg = loadConfig(path);
    assert.equal(cfg.volume, 0.8);
    assert.equal(cfg.events.Notification, false);
    assert.equal(cfg.events.Stop, true);
  });
});

describe("isKnownEvent", () => {
  test("recognizes Notification and Stop", () => {
    assert.equal(isKnownEvent("Notification"), true);
    assert.equal(isKnownEvent("Stop"), true);
  });

  test("recognizes PermissionRequest (Codex equivalent of Notification)", () => {
    assert.equal(isKnownEvent("PermissionRequest"), true);
  });

  test("rejects typos and unknown event names", () => {
    assert.equal(isKnownEvent("Notificatoin"), false);
    assert.equal(isKnownEvent("SubagentStop"), false);
    assert.equal(isKnownEvent("notification"), false);
    assert.equal(isKnownEvent(""), false);
    assert.equal(isKnownEvent(null), false);
    assert.equal(isKnownEvent(undefined), false);
  });
});

describe("resolveEvent", () => {
  test("PermissionRequest aliases to Notification", () => {
    assert.equal(resolveEvent("PermissionRequest"), "Notification");
  });

  test("Notification resolves to itself", () => {
    assert.equal(resolveEvent("Notification"), "Notification");
  });

  test("Stop resolves to itself", () => {
    assert.equal(resolveEvent("Stop"), "Stop");
  });

  test("unknown events pass through unchanged", () => {
    assert.equal(resolveEvent("Whatever"), "Whatever");
    assert.equal(resolveEvent(""), "");
  });
});

describe("buildPlayCommand", () => {
  const file = "/path/to/sound.wav";

  test("win32 returns powershell + ps1 + volume scaled to 0-1000", () => {
    const result = buildPlayCommand("win32", 0.5, file);
    assert.equal(result.cmd, "powershell");
    assert.ok(result.args.includes("-File"));
    assert.ok(result.args.includes("-Path"));
    assert.ok(result.args.includes(file));
    assert.ok(result.args.includes("-Volume"));
    assert.ok(result.args.includes("500"));
  });

  test("win32 clamps volume above 1 to 1000", () => {
    const result = buildPlayCommand("win32", 2, file);
    assert.ok(result.args.includes("1000"));
  });

  test("win32 floors negative volume to 0", () => {
    const result = buildPlayCommand("win32", -1, file);
    assert.ok(result.args.includes("0"));
  });

  test("darwin returns afplay -v <vol> <file>", () => {
    const result = buildPlayCommand("darwin", 0.3, file);
    assert.equal(result.cmd, "afplay");
    assert.deepEqual(result.args, ["-v", "0.3", file]);
  });

  test("darwin clamps volume", () => {
    assert.deepEqual(
      buildPlayCommand("darwin", 5, file).args,
      ["-v", "1", file]
    );
    assert.deepEqual(
      buildPlayCommand("darwin", -1, file).args,
      ["-v", "0", file]
    );
  });

  test("unknown platform returns null", () => {
    assert.equal(buildPlayCommand("solaris", 0.5, file), null);
    assert.equal(buildPlayCommand("", 0.5, file), null);
  });
});

describe("getConfigDir", () => {
  const saved = process.env.AGENT_DING_CONFIG_DIR;

  after(() => {
    if (saved === undefined) delete process.env.AGENT_DING_CONFIG_DIR;
    else process.env.AGENT_DING_CONFIG_DIR = saved;
  });

  test("AGENT_DING_CONFIG_DIR override wins over everything", () => {
    process.env.AGENT_DING_CONFIG_DIR = "/explicit/config/dir";
    assert.equal(getConfigDir(), "/explicit/config/dir");
    delete process.env.AGENT_DING_CONFIG_DIR;
  });

  test("falls back to a platform-appropriate default when override is unset", () => {
    delete process.env.AGENT_DING_CONFIG_DIR;
    const result = getConfigDir();
    assert.ok(result.length > 0, "must return a non-empty path");
    assert.ok(result.endsWith("agent-ding"), `expected path ending in agent-ding, got ${result}`);
  });
});

describe("getStateDir", () => {
  const saved = process.env.AGENT_DING_STATE_DIR;

  after(() => {
    if (saved === undefined) delete process.env.AGENT_DING_STATE_DIR;
    else process.env.AGENT_DING_STATE_DIR = saved;
  });

  test("AGENT_DING_STATE_DIR override wins over everything", () => {
    process.env.AGENT_DING_STATE_DIR = "/explicit/state/dir";
    assert.equal(getStateDir(), "/explicit/state/dir");
    delete process.env.AGENT_DING_STATE_DIR;
  });

  test("falls back to a platform-appropriate default when override is unset", () => {
    delete process.env.AGENT_DING_STATE_DIR;
    const result = getStateDir();
    assert.ok(result.length > 0, "must return a non-empty path");
    assert.ok(result.endsWith("agent-ding"), `expected path ending in agent-ding, got ${result}`);
  });
});
