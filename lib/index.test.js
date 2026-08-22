import { describe, test } from "node:test";
import { strict as assert } from "node:assert";

import { apply, classifyDingEvent, inject, name } from "./index.js";

function event(type, data) {
  return { type, data };
}

function questionCall(questions = [{ id: "confirm", question: "Continue?" }]) {
  return event("tool/call", {
    name: "ask_user_question",
    arguments: JSON.stringify({ questions }),
  });
}

function createContext() {
  const listeners = new Map();
  const disposers = [];
  const spawns = [];
  const roots = [];
  const live = new Map();

  const ctx = {
    agents: {
      get(id) {
        return live.get(id);
      },
      roots() {
        return [...roots];
      },
    },
    subprocess: {
      spawn(spec) {
        let resolveDone;
        const done = new Promise((resolve) => {
          resolveDone = resolve;
        });
        const handle = {
          done,
          terminated: false,
          terminate() {
            this.terminated = true;
          },
          async waitForExit() {
            resolveDone({ exitCode: 0, signal: null });
            return true;
          },
        };
        spawns.push({ spec, handle });
        return handle;
      },
    },
    on(eventName, listener) {
      listeners.set(eventName, listener);
      return () => listeners.delete(eventName);
    },
    effect(setup) {
      disposers.push(setup());
    },
  };

  return {
    ctx,
    spawns,
    addAgent(id, { root = true, header = {} } = {}) {
      const session = { id, header };
      const agent = { id, session };
      live.set(id, agent);
      if (root) roots.push(agent);
      return { agent, session };
    },
    emit(session, sessionEvent) {
      listeners.get("session/event")(session, sessionEvent);
    },
    async dispose() {
      for (const dispose of disposers.reverse()) await dispose();
    },
  };
}

describe("DeepSeek Harness plugin metadata", () => {
  test("declares the live agent registry and managed subprocess dependencies", () => {
    assert.equal(name, "agent-ding");
    assert.deepEqual(inject, ["agents", "subprocess"]);
  });
});

describe("classifyDingEvent", () => {
  test("maps approval and valid user-question calls to Notification", () => {
    assert.equal(classifyDingEvent(event("approval/asked", {})), "Notification");
    assert.equal(classifyDingEvent(questionCall()), "Notification");
  });

  test("rejects malformed or empty user-question calls", () => {
    assert.equal(
      classifyDingEvent(event("tool/call", { name: "ask_user_question", arguments: "{" })),
      null,
    );
    assert.equal(classifyDingEvent(questionCall([])), null);
    assert.equal(classifyDingEvent(questionCall([{ id: "missing-question" }])), null);
    assert.equal(
      classifyDingEvent(event("tool/call", { name: "read", arguments: "{}" })),
      null,
    );
  });

  test("maps completed, blocked, failed, and max-token turns to Stop", () => {
    for (const kind of ["completed", "blocked", "error", "max-tokens"]) {
      assert.equal(
        classifyDingEvent(event("turn/end", { reason: { kind } })),
        "Stop",
      );
    }
  });

  test("ignores cancellations and restored interruptions", () => {
    assert.equal(
      classifyDingEvent(event("turn/end", { reason: { kind: "aborted" } })),
      null,
    );
    assert.equal(
      classifyDingEvent(event("turn/end", { reason: { kind: "interrupted" } })),
      null,
    );
  });
});

describe("apply", () => {
  test("spawns the shared player asynchronously for a live runtime root", async () => {
    const runtime = createContext();
    const { session } = runtime.addAgent("root");
    apply(runtime.ctx);

    runtime.emit(session, event("approval/asked", {}));
    runtime.emit(session, event("turn/end", { reason: { kind: "completed" } }));

    assert.equal(runtime.spawns.length, 2);
    assert.equal(runtime.spawns[0].spec.argv.at(-1), "Notification");
    assert.equal(runtime.spawns[1].spec.argv.at(-1), "Stop");
    assert.equal(runtime.spawns[0].spec.stdio.stdin, "ignore");
    assert.ok(runtime.spawns[0].spec.argv[1].endsWith("play.mjs"));

    await runtime.dispose();
    assert.equal(runtime.spawns[0].handle.terminated, true);
    assert.equal(runtime.spawns[1].handle.terminated, true);
  });

  test("uses runtime ownership instead of durable subagent lineage", () => {
    const runtime = createContext();
    const { session } = runtime.addAgent("resumed-root", {
      header: { origin: "subagent", delegationDepth: 1 },
    });
    apply(runtime.ctx);

    runtime.emit(session, questionCall());

    assert.equal(runtime.spawns.length, 1);
    assert.equal(runtime.spawns[0].spec.argv.at(-1), "Notification");
  });

  test("ignores owned children, detached sessions, and non-identical sessions", () => {
    const runtime = createContext();
    const child = runtime.addAgent("child", { root: false });
    const root = runtime.addAgent("root");
    apply(runtime.ctx);

    runtime.emit(child.session, event("approval/asked", {}));
    runtime.emit({ id: "missing", header: {} }, event("approval/asked", {}));
    runtime.emit({ id: root.session.id, header: {} }, event("approval/asked", {}));

    assert.equal(runtime.spawns.length, 0);
  });

  test("keeps launch failures silent", () => {
    const runtime = createContext();
    const { session } = runtime.addAgent("root");
    runtime.ctx.subprocess.spawn = () => {
      throw new Error("unavailable");
    };
    apply(runtime.ctx);

    assert.doesNotThrow(() => runtime.emit(session, event("approval/asked", {})));
  });
});
