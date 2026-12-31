# Working on Harry’s desk

Read [DESIGN.md](DESIGN.md) for the design direction. The drawing station lives at `#draw` beside the doodle board.

## Making decisions

- Start with the visitor’s intent and the object that could serve it. Before adding a dialog, heading, tooltip or floating control, try the interaction on the desk itself.
- Keep ordinary tasks obvious. Preserve the handwritten index, working links, shareable routes, browser history, keyboard focus and readable text. Discoveries are optional.
- Preserve spatial continuity. Place objects in desk coordinates, use the same coordinates for camera destinations, and keep lighting direction and apparent scale consistent. Keep screen-space effects outside the moving camera.
- Give details a purpose. Resist automatic hover scaling, oversized feedback, repeated prompts and decorative motion. Inspect the result at actual size and while reading.
- Keep meaningful controls semantic and accessible. Give them usable touch targets, visible focus and accessible names, even when a visible title would be redundant. Make public actions explicit and prevent accidental loss of work.

## Working in this repo

- The desk lives in `index.html`. The page contains layout, camera, routing and doodle logic. Preserve native HTML for reading and interaction.
- `assets/desk-models.js` renders the pencil and spiral. `assets/hamster.js` controls the pet. `tools/render-hamster.py` bakes its atlas. The renderer and atlas share a camera elevation. Rebuild and inspect the atlas if that changes.
- Keep optional details off the launch path. Prefer static artwork, one-time rendering and browser animations. A missing pet asset must leave navigation usable. Respect reduced motion and pause background work when the tab is hidden.
- For local reviews run `node oak-preview/server.cjs` and open [the desk](http://127.0.0.1:4174/). This server keeps doodles in memory. An empty preview is expected on restart. The ordinary homepage uses the live board. Use the preview for test submissions.

## Review the change

Choose checks that exercise the change. See [the preview notes](oak-preview/README.md) for setup and measurement limits.

| Change | Check |
| --- | --- |
| Arrival, hover or navigation | `node tests/home-motion.cjs` |
| Exposed papers, overview, pencil or drawing moderation | `node tests/desk-tour.cjs` |
| Essay loading, reading and return | `node tests/reader.cjs` |
| Placement, scale or camera | `node tests/oak-preview.cjs --geometry-only` |
| Pet behavior and interaction | `node tests/hamster-performance.cjs --checks-only` |
| Rendering cost across zoom levels | `node tests/oak-preview.cjs` |
| Drawing or board layout | Run `node tests/draw.cjs`. Try a blank board and a crowded one. Draw, undo, leave, return, review, pin locally and test a failed save. Check existing drawings still render. |

Look at desktop and narrow phone layouts. Verify that changes still work with keyboard navigation and reduced motion. For animation, inspect the start, middle and end. For performance claims, compare like-for-like runs and distinguish emulation from physical hardware.

Give Harry a local preview for visual changes, a short explanation of consequential choices, and any limitations you observed. Keep review drafts local unless asked to publish.
