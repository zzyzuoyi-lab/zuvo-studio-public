# Collaboration

## Handling a Studio instruction

1. You receive `{job, context}` from `wait_for_instruction`. `context.selected` is the current state of the selected elements, re-read from the document on the server; `context.other_elements_on_slide` shows the neighbours. `job.region` is the box the human dragged, if any.
2. `update_job(status="running", message="<one-line plan>")`.
3. `apply_ops` with `job_id` (leave `base_revision` out; the job's own base is used). The scope is enforced: you may change or delete only the selected elements, plus add new elements on that slide.
4. `render_slide`, then check that the change looks right *in context*. A shortened title may now leave a gap; fix that only if it is inside the scope.
5. `update_job(status="completed", message="<exactly what changed>")`, then wait again.

If the request needs more than the scope (another slide, an unselected element), set `needs_input` and explain. Never work around the scope.

## Conflicts

- `STALE_REVISION`: the human changed that element after you read it. Re-read it, keep their change, and re-plan on top of it.
- `LOCKED`: leave it. If the request cannot be done without it, say so.
- Never delete and re-create an element to get past a conflict.

## Feedback: one-off vs. lasting

| The human says | Treat as |
|---|---|
| "这里短一点", "把这个改成橙色" | A one-off edit to this deck only |
| "我一般不喜欢渐变", "标题都用断言句", "以后都…" | A **candidate** lasting rule: confirm it with them, then record it where your host keeps preferences |

Do not turn a one-off edit into a deck-wide or permanent rule on your own. When you propose a lasting rule, quote their words and say how it would apply.
