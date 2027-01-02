# Slanted and round walls

How a flat can hold walls that are not square, while every right-angled flat gives exactly the same result as before.

## The format

| | Right-angled flat | Flat with a slanted or round wall |
|---|---|---|
| `format` | `hnm-flat-v1` | `hnm-flat-v2` |
| `room.rects` | the whole floor | the right-angled floor that fits **inside** the true walls |
| `room.bends` | absent | `[{ wall: [[x, y], ...], back: [[x, y], ...] }]`, the floor between `rects` and the true wall |
| door or window in such a wall | absent | `path: [[x, y], ...]`, its true line. `dir`, `at`, `from`, `to` stay as its nearest straight place |
| wall piece from `buildWalls` | `[x0, y0, x1, y1, z0, z1, kind]` | the same, and the footprint as an eighth value when it is not a box |

`wall` has two points for a slant and many short steps for a curve. All numbers are millimetres, x right, y down.

Why this way:
- Furniture, walking space and openings are all worked out on `rects`. Because those lie inside the true walls, nothing can be placed in a slanted wall, even by a rule that knows nothing about bends.
- A program that does not know bends stops at the format name. It does not draw the wall straight without saying so.
- The steps of `rects` along a bend are floor, not walls. Ask `wallEdges(room)` in `bends.js`, not `edgesOf(room.rects)`, where a real wall is meant.

`bendWall(flat, roomId, path)` is the one way to make a bend, for a wall that was measured and for one drawn by hand.

## Files per part

| Part | Files | State |
|---|---|---|
| Format and geometry | `journey/instant/bends.js`, `shapes.js` | done here |
| 3D walls, furniture, walkways | `bent-walls.js`, `layout.js`, `model.js`, `walkways.js` | done here |
| Corrections by hand | `edit.js`, `bent-edit.js` | done here: divide, join, box, doors, windows, size |
| Plan reader | `odd-shapes.js`, `squared.js` | finds the outer line and whether it is wall or glass; where its room is missing, reads the plan again with a square corner in its place. `drawBent` in `bent-edit.js` turns the line into a wall |
| Rooms page | `app.js`, `doubts.js` | asks "Show it as drawn" or "Show it straight", and offers the designer |
| Request | `confirmed.js`, `../send.js` | the enquiry service drops all rooms of such a home, so `send.js` leaves them out and says so in the notes; the designer draws it |
| Picture engine (homeandme-engine) | `bends.py` and others, branch `claude/slanted-walls-20270102` | for trials only; customer homes with bends stop there and go to the designer |

## Limits

- Furniture stands square to the flat, never turned along a slanted wall. Beside a bend up to about 250 mm of floor stays unused.
- A door in a round wall is straight.
- Two rooms that touch at a slanted line with no wall between them get no thin wall there.
