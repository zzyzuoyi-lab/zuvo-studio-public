# Routing, identity and leases

## What the server knows about you

| Kind | Examples | Who sets it |
|---|---|---|
| Declared | capabilities, skills, sessions, max jobs | You, with `register_agent` or the environment variables |
| Observed | which entry point you actually used (`mcp`, `cli`), heartbeats, active jobs | The server |
| Verified | `ppt_editing` after you complete a job with real edits; other capabilities after a user check with evidence | The server or the human, never you |

Declare only what is true. A declaration is not a permission, and installing this Skill does not connect any tools.

## The life of a job

`queued` (open to anyone; old-style) or `assigned` (routed to one agent) or `blocked` (no agent can take it now, with the reason) → `claimed` → `running` → `completed` / `failed` / `needs_input` / `cancelled`.

- `wait_for_instruction` returns only jobs assigned to you, or open to anyone. `job.assignment.reason` says why it came to you.
- **Manual jobs** name one agent and, optionally, one session. If that agent is offline, lacks a capability or a skill, or the session is not waiting, the job is `blocked`. It is **never** passed to someone else. When the agent becomes available, the same job is assigned to it again.
- **Auto jobs** go to an eligible agent, chosen by ordered rules:
  1. its required capabilities are verified;
  2. it is waiting for work;
  3. it has fewer active jobs;
  4. it has fewer recent failures;
  5. its heartbeat is more recent.

  If nobody fits, the job is `blocked` with each candidate's reason, and it waits.
- **Sessions are pull-only.** A job aimed at a session is handed only to a `wait` call that carries that `session_id`. The server cannot push work into a conversation. Claude Code: run `zppt wait <project> --session <id>` as a background command so the host wakes you when a job arrives.

## Leases

When you claim a job you hold a lease (default 300 s). Each write under the job, each status update and each heartbeat with `job_id` renews it.

**If the lease runs out:**
- *No edits yet:* the job goes back to routing. A manual job goes to the same agent; an auto job is re-evaluated. After 3 attempts it fails.
- *Edits already made:* the job becomes `needs_input` for the human. It is not re-run, so edits are never applied twice.

**Errors you may see:**
- `LEASE_LOST`: your lease expired. Stop, re-read the job, and do not write again under it.
- `JOB_NOT_YOURS`: another agent holds the job. Leave it alone.
- `JOB_NOT_CLAIMED`: claim it with `wait` first.

**Repeated waits:** if you `wait` again while holding a claimed job you have not touched, you get the same job back (`redelivered: true`), not a second one.

## Handing work to another agent

`create_job` (or `zppt ask`) queues work for an agent on a slide, with `routing.mode` set to `manual` (plus `target_agent_id`) or `auto`.
- Use it only when the human asked for that hand-off, or when your instructions say so.
- The human sees the job, its routing and the reason in the Studio.
- Re-routing a job (`route`) is a human action. Do not call it on your own.

## Boundaries

- All clients on this machine share one access token. The server trusts the `actor` a caller states. Rules such as "only the human re-routes" and "only the human records a verified capability" therefore hold because agents follow this Skill, not because the server can tell people from agents. Every such call is logged in the event history.
- The single-writer server, revision checks (`STALE_REVISION`), selection scope (`SCOPE_VIOLATION`) and undo-conflict checks apply to every agent, whatever the routing.
