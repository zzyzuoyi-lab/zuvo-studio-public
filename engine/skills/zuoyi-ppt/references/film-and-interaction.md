# Filmed scenes and interactive presentations

Use these defaults in Studio and when a user asks from an external agent. Work in the requested Studio project using the existing CLI or MCP session. Honor the current scope, media choices and permissions. Do not require a user to open the editor, choose a site or paste a guide.

## Choose the medium

Use live footage when the event is the point, such as a boat passing a bridge, an assembly operation or a runner taking off. Use native diagrams and staged animation when the audience needs to follow a structure or audit figures. Combine footage with editable overlays when both help. Add controls only when a choice, a change of assumptions or navigation improves the explanation.

## Select footage automatically

1. Use the user's explicit clip, site, folder or approved media first. A source restriction stays in force even when the result is poor. Keep offline and local-only work offline. Skip footage for static or no-video requests.
2. Otherwise start with the relevant collections below. In a live session use `resources.footage` or the `footage` field from `zppt_visual_styles` / `zppt visual-styles`. These are discovery leads. Search with the exact place, action and viewpoint, including local names and English terms.
3. If the built-in sources have no suitable clip, search the wider web when permitted. Reapply the same checks. Do not send a private deck, internal notes or credentials to a search service. Use a public download offered by the source. With no authorized network or usable clip, state the gap and continue independent work.

| Subject | First places to look | Useful search terms |
|---|---|---|
| Travel, landscape, aerial | [Mixkit nature](https://mixkit.co/free-stock-video/nature/), [Pixabay drone](https://pixabay.com/videos/search/drone/) | mountain mist, coast aerial |
| City, heritage | [Mixkit city](https://mixkit.co/free-stock-video/city/), [Commons video](https://commons.wikimedia.org/wiki/Category:Videos) | city walk, skyline dusk |
| Industry, laboratory | [Pexels factory](https://www.pexels.com/search/videos/factory/), [healthcare](https://www.pexels.com/search/videos/healthcare/) | assembly line, laboratory |
| Teams, sports, detail | [Mixkit business](https://mixkit.co/free-stock-video/business/), [sport](https://mixkit.co/free-stock-video/sport/), [Pexels video](https://www.pexels.com/videos/) | workshop, track running, hands macro |
| Space, Earth | [NASA library](https://images.nasa.gov/) | Earth from ISS, mission and date |
| West Lake | [Hangzhou](https://pixabay.com/videos/search/hangzhou/), [rowing example](https://www.pexels.com/zh-cn/video/40120972/) | West Lake Hangzhou, 杭州西湖摇橹 |

Check the original page, location, author, licence and any credit, commercial or template restrictions for each clip. Record them in provenance. Verify that a real subject is actually filmed. Reject unrelated locations, synthetic substitutes, baked-in titles and visible watermarks. Compare candidate shots at full size at the beginning, middle, end and fastest action. Prefer stable, focused landscape footage with sufficient duration, clean highlights and clear space along the complete path of the subject. Check shake, flicker and compression even on a 4K file. Choose the shot that best conveys the event.

## Compose to the action

- Use `zppt asset` to import a local clip and its poster, or use an authorized attachment. Place a muted `video` at index 0 on the background layer, covering the slide. Keep the foreground editable. For `motion.ocean-video-finale`, give the shot a lead-in and time the next reveal to a visible action. Loop only when the ends match.
- In a long shot, alternate groups. Let the main phrase recede before revealing a close-up, a label or a calculation. Keep some time free of text. A consistent corner mark can orient the audience without framing the entire page. Protect the intended view throughout the shot.
- A West Lake example pairs a roofline with distant hills, follows an oar with a circular detail of its wake, then matches a passing boat across two views of a bridge. A final look back at the previous views gives way to open water. Adapt these relationships to the new subject.
- Retain the high-resolution master. If Office struggles, try constant-frame-rate 1080p H.264, short keyframe intervals, a matched first-frame poster and a dissolve edited into the clip. Inspect audio tracks, starts, page boundaries and the final hold in the intended player. For speaker-controlled PPTX, use explicit click groups. Finish each reveal before the next click hides it. Verify an early click and a normal wait separately.

## Design the interaction while authoring

- Start with the decision the audience should want to make. A short line in the scene can invite a response. For example, a radio operator pressing an earpiece, a brief call for help and a button labeled “接听呼叫” tell one story. A second action such as choosing a level can use a smaller tuning dial. Translate the idea to the new subject. In a route planner, the comparable action could be to choose a destination on the map. Preserve specified wording and equivalent choices.
- Keep the main action apparent without hovering. Let the secondary choice read clearly at projection size. Match the lit face, edge, type and tactile response of each control to the scene. Use a single meaningful motion cue, such as a light following the actual arc to a receiver. A static brief needs a readable resting state. Do not add navigation to a linear deck to imitate the example.
- Pick techniques by the visual problem. Use `layout.expressive-title` for lettering and reading order, `layout.subject-breakout` for an edge crossing a mask, or `motion.dot-trail-path-timeline` to follow an actual path. Load only the applicable recipes and honor explicit choices. Keep background artwork free of baked-in UI.
- Try the first click during entry, wait for the settled frame, then test every opening choice, each assigned shortcut, return and replay. Watch for foreground elements masking the control or stealing a click. Keep old destinations and keys on a visual-only edit. Verify the native PowerPoint link separately from the animated web or companion action.
- Give the audience a decision and immediate visible feedback. Align the controls with the images, typography and light. In a freight example a dimensional title and a shaped gradient button introduce a floating calculator. A foreground subject partially overlaps its frame. Rounded or slightly slanted display type, responsive sliders and a segmented Reset ring keep the controls legible. Use a clear result hierarchy and omit unrelated footnotes. Keep the entire drag path clear.
- Use internal `link:{slide:targetId,on:"click"}` and a return path. A text-bearing shape with `role:"interactiveNav"` supports letter-by-letter departure. Keep navigation targets clear of other controls.
- For live profit calculations use a topmost rectangle with `scenario:{kind:"profit",price,units,cost,fixed,baseline,ceiling,capacity}`. Keep the widget at least 420 × 300, unrotated, with animation on surrounding objects. Use confirmed numbers or a clearly identified simulation. Supply parameters only. Studio builds the interaction package during authoring.
- Check initial values, dragging, extremes, losses, a zero baseline, reset and return navigation. Confirm the interaction review in `validate`. Compare hit areas, motion and results in the offline HTML and the Windows PowerPoint companion. State any untested route. Plain PPTX retains the initial result and native links. Dragging requires the offline HTML or the companion player in the interactive package.
