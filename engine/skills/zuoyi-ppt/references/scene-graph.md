# Scene graph and precise edits

The deck is a scene graph: slides hold elements in z-order; elements are grouped into component instances. Every edit says exactly which nodes it touches.

## 1. What identifies a node

| Field | Meaning | Example |
|---|---|---|
| `id` | stable, unique in the deck; also the PowerPoint object name | `s05_dashboard_grid_kpi_value3` |
| `group` | the component instance it belongs to | `s05_dashboard_grid` |
| `role` | what it is for inside that component | `kpi_value`, `hero_image`, `title`, `scrim` |
| `rev` | revision of this node; used for conflict checks | `12` |

`group` and `role` are ordinary element fields (ops.md). Hand-built pages should set them too.

## 2. Reading the selection

A Studio instruction comes with `context.selected` (the current state of the selected nodes) and `context.other_elements_on_slide`.

- **All members of one group selected**: the human means the component. "Make it calmer" may touch any of its members, but nothing else.
- **One member selected**: the human drilled in, so change that element only. For "make this number bigger", the value grows and the label stays.
- **A region and no elements**: you may add new elements inside that region.

In the Studio, the first click on a component selects its group; a second click selects the single element. The right-click menu offers "选中整个组件".

## 3. Making the change

- Address elements by id. To find "the second KPI's value", look for `role == "kpi_value"` and `id` ending in `2` within the group.
- Change style and content with `update_element`. Change position with `x/y`, never by delete + add.
- Keep `group` and `role` when you edit. A new element added to a component takes the component's group and a new role name.
- Switching a component to another art direction means rebuilding it: delete its group and add it again with the same `id` and data. The ids come out the same, so references survive. Hand edits inside the group are lost, though, so ask the human first; there is no in-place restyle op yet.
- One request = one batch with a `summary`. It is one revision, and one undo for the human.

## 4. Guarantees the runtime gives you

- **Atomic batch**: all ops apply, or none do.
- **Stale check**: pass `base_revision`. If the human changed a node after you read it, you get `STALE_REVISION`: re-read, keep their change, re-plan.
- **Scope**: with `job_id`, edits outside the selection fail with `SCOPE_VIOLATION`.
- **Locks**: `locked` nodes reject agent edits (`LOCKED`).
- **Undo/redo**: per batch, for whoever made it.

## 5. The PowerPoint side

The element id becomes the PowerPoint object name, and motion targets point at that object's id. Export gives every object on a slide a unique id; duplicate ids from the PPTX library are renumbered. So the selection pane, the animation pane and the deck JSON all name the same thing.
