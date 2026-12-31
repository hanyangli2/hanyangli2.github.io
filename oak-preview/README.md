# Warm oak desk preview

## Exploring the desk

Open the root URL or use `/phone` for a phone-sized frame. Tap the oak to pull back and again to return. At `/#overview`, choose any sheet or the sticky note. A neighboring sheet also works when only a corner is visible. The pencil and the exposed Draw command lead straight to the note. The hidden button on the portrait still makes a sound. A double tap triggers the old room tumble when motion is enabled.

Use `node tests/desk-tour.cjs` for the main route checks, `node tests/reader.cjs` for articles, and `node tests/draw.cjs` for the two-step drawing flow. Each runs against an isolated in-memory board. The phone frame is a layout preview. The Chrome tests also emulate touch input.

## Running locally

Run `node oak-preview/server.cjs` from the project root. Visit [the preview](http://127.0.0.1:4174/) or [the version without the hamster](http://127.0.0.1:4174/?hamster=off). The oak desk is part of the homepage. [Showcase mode](http://127.0.0.1:4174/?hamster=showcase) cycles through the resting, scratching, flipping, carrot, poop and paper-nibbling animations on localhost. [Cleanup preview](http://127.0.0.1:4174/?hamster=cleanup) starts with the spiral so its cleanup can be tried immediately. Normal walks last 8–20 seconds. At each stop the hamster has a 50% chance of quiet rest. Other stops include scratching, flipping, digging for carrots, paper nibbling near a sheet edge and a 1% chance of poop. Rests last 5–30 seconds with a median of 6.56 seconds. The hamster roams across the six papers independently of camera pans. Offscreen walks and naps continue until the tab is hidden or reduced motion is enabled. Nibbles leave up to two small notches per sheet until reload. Normal mode allows a bite at most once every 90 seconds, only near a fresh edge. A single spiral stays on the desk until cleaned up or reloaded. The hamster and the spiral share a 58-degree camera elevation. Rebuild the sprite atlas with python tools/render-hamster.py after any change to elevationDegrees. The pencil and spiral are procedural 3D models in assets/desk-models.js, rendered once on small canvases. The live site is unchanged. Doodles are stored in memory and disappear when the server stops.

## Layout

One desk unit is 1/560 of a paper's width. All six sheets are 560 × 700 units, including the doodle board. Change each center and angle in the placement rules in `index.html` and update the expected coordinates in `tests/oak-preview.cjs`. It also controls the pan to that sheet. The text wraps inside each sheet, which scrolls independently. The smaller mobile view shows a narrower slice of the same arrangement. The 1254 × 1254 WebP grain repeats every 982 desk units. Directional lighting stays separate from the grain.

## Validation

With Playwright and Chrome available, run `node tests/oak-preview.cjs`. Use `--geometry-only` to check the paper layout, or `--performance-only` for the browser trials and interaction checks. Set the ROUNDS environment variable to repeat the performance trials.

The geometry check visits all six routes, verifies each active sheet fits and is centered in the layout viewport, and compares all 15 pairs of rotated bounding boxes. Each gap is divided by the measured scale before comparing it with the first desktop profile. Pinching on mobile magnifies the visual viewport within the layout viewport.

The local run covered desktop 80%, 100%, 125% and 150%, phone 100% and 150%, tablet 768 × 1024, and compact phone 320 × 568. The minimum clearance was 77.1 desk units and the largest drift was 0.043 units.

## Historical comparison before adding the action animations

The historical samples below used the original, smaller hamster sprite. The current test compares the oak desk with the hamster on and off. One sample per configuration. Desktop profiles simulate browser zoom by varying CSS viewport and device pixel ratio together on a 1440 × 900 display. Phone profiles use a 390 × 844 emulated touch display at 3× density and Chrome page scale. The phone resets pinch zoom before the navigation check. These are local measurements and exclude physical device battery, GPU and network conditions.

Original includes the hamster. Oak off and oak on use the new desk without and with the hamster. Frame and main-thread measurements cover roughly 4.1 seconds after arrival. The click column measures time to two animation frames after a notebook click or tap. It is a navigation proxy. The load column measures navigation start through the end of the opening animation.

| Profile | Version | Load ms | p95 frame ms | Frames >25 ms | Long tasks | CLS | Main thread ms | Click ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| desktop 80% | original | 1702.4 | 16.8 | 0 | 0 | 0 | 150.63 | 34.9 |
| desktop 80% | oak off | 1704.3 | 16.8 | 0 | 0 | 0 | 84.85 | 42.6 |
| desktop 80% | oak on | 1671.1 | 16.8 | 0 | 0 | 0 | 165.24 | 27.6 |
| desktop 100% | original | 1653.5 | 16.8 | 0 | 0 | 0 | 163.35 | 32.6 |
| desktop 100% | oak off | 1676.6 | 16.8 | 0 | 0 | 0 | 74.12 | 28.5 |
| desktop 100% | oak on | 1762.4 | 16.8 | 0 | 0 | 0 | 169.67 | 26 |
| desktop 125% | original | 1645 | 16.8 | 0 | 0 | 0 | 156.72 | 43 |
| desktop 125% | oak off | 1675.7 | 16.8 | 0 | 0 | 0 | 87.95 | 26.1 |
| desktop 125% | oak on | 1676.6 | 16.8 | 0 | 0 | 0 | 174.61 | 35.8 |
| desktop 150% | original | 1635.3 | 16.8 | 0 | 0 | 0 | 159.44 | 26.3 |
| desktop 150% | oak off | 1665.3 | 16.8 | 0 | 0 | 0 | 79.73 | 32.8 |
| desktop 150% | oak on | 1669.6 | 17 | 0 | 0 | 0 | 219.93 | 27.9 |
| mobile 100% | original | 1761.1 | 17 | 0 | 0 | 0 | 187.84 | 41.2 |
| mobile 100% | oak off | 1725.3 | 16.9 | 0 | 0 | 0 | 99.85 | 43 |
| mobile 100% | oak on | 1694.4 | 16.8 | 0 | 0 | 0 | 180.66 | 42.7 |
| mobile 150% | original | 1652.4 | 16.8 | 0 | 0 | 0 | 187.57 | 42.5 |
| mobile 150% | oak off | 1674.4 | 16.8 | 0 | 0 | 0 | 81.67 | 43.3 |
| mobile 150% | oak on | 1746.7 | 16.9 | 0 | 0 | 0 | 176.5 | 42.7 |

The oak texture transfers 238 KB versus 142 KB for the original. The hamster adds 264 KB after arrival. No trial requested a hamster asset before arrival finished. The highest main-thread sample was 220 ms over 4.1 seconds on oak with the hamster at desktop 150%. Repeat the profiles before drawing conclusions about smaller differences in timing.
