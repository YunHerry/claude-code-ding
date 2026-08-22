import { fileURLToPath } from "node:url";

export const name = "agent-ding";
export const inject = ["agents", "subprocess"];

const pluginRoot = fileURLToPath(new URL("../plugins/agent-ding/", import.meta.url));
const playScript = fileURLToPath(new URL("../plugins/agent-ding/scripts/play.mjs", import.meta.url));

function isQuestionRequest(event) {
  if (event.type !== "tool/call" || event.data.name !== "ask_user_question") return false;

  try {
    const args = JSON.parse(event.data.arguments);
    return (
      Array.isArray(args?.questions) &&
      args.questions.length > 0 &&
      args.questions.every(
        (question) =>
          question !== null &&
          typeof question === "object" &&
          typeof question.id === "string" &&
          typeof question.question === "string",
      )
    );
  } catch {
    return false;
  }
}

export function classifyDingEvent(event) {
  if (event.type === "approval/asked" || isQuestionRequest(event)) return "Notification";
  if (event.type !== "turn/end") return null;

  const reason = event.data.reason.kind;
  return reason === "aborted" || reason === "interrupted" ? null : "Stop";
}

function willAutomaticallyContinueGoal(ctx, agent, event) {
  if (
    event.type !== "turn/end" ||
    (event.data.reason.kind !== "completed" && event.data.reason.kind !== "blocked") ||
    agent.inbox.hasPending
  ) {
    return false;
  }

  const goals = ctx.get("goals");
  if (goals === undefined) return false;

  try {
    const goal = goals.get(agent);
    return (
      goal !== undefined &&
      goal.phase === "active" &&
      goal.activation === "armed" &&
      goal.roundsStarted < goal.maxGoalRounds
    );
  } catch {
    return false;
  }
}

export function apply(ctx) {
  const active = new Set();
  let stopping = false;

  function play(eventName) {
    if (stopping) return;

    let handle;
    try {
      handle = ctx.subprocess.spawn({
        argv: [process.execPath, playScript, eventName],
        cwd: pluginRoot,
        stdio: {
          stdin: "ignore",
          stdout: { maxBytes: 4096 },
          stderr: { maxBytes: 4096 },
        },
        graceMs: 2000,
        env: {
          CLAUDE_PLUGIN_ROOT: pluginRoot,
          PLUGIN_ROOT: pluginRoot,
        },
      });
    } catch {
      return;
    }

    active.add(handle);
    void handle.done.catch(() => undefined).finally(() => active.delete(handle));
  }

  ctx.on("session/event", (session, event) => {
    const agent = ctx.agents.get(session.id);
    if (agent === undefined || agent.session !== session || !ctx.agents.roots().includes(agent)) return;
    if (willAutomaticallyContinueGoal(ctx, agent, event)) return;

    const eventName = classifyDingEvent(event);
    if (eventName !== null) play(eventName);
  });

  ctx.effect(
    () => async () => {
      stopping = true;
      const handles = [...active];
      for (const handle of handles) handle.terminate();
      await Promise.allSettled(handles.map((handle) => handle.waitForExit()));
      active.clear();
    },
    "agent-ding subprocesses",
  );
}
