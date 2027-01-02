// Home & Me instant design: reads plans in the background, so the page stays smooth. Nothing leaves the device.
import { findPlans, readPlan, toGray, uncoloured } from './read-plan.js';
import { lettersOnly, paintOver } from './lettering.js';
import { straighten } from './straight.js';
import { oddShapes } from './odd-shapes.js';
import { squareOff } from './squared.js';

const JOBS = {
  find: findPlans,
  read: readPlan,
  /** What the rooms cannot hold: slanted or round walls, and floor no room covers. Looked for on the plan with its letters, because parts of a slanted line are easily taken for letters. */
  odd: (rgba, W, H, { flat, words }) => oddShapes(rgba, W, H, flat, words),
  /** The rooms once more, with a square corner or a straight wall in place of every slanted or round one. */
  again(rgba, W, H, { bent, mm, ...options }) { squareOff(rgba, W, H, bent, mm); return readPlan(rgba, W, H, options); },
  /** A scan or photo made straight and clean: new pixels, or null when it is fine. */
  straighten: (rgba, W, H) => straighten(rgba, W, H),
  /** The letters alone for the text reader, and the sheet without them: letters are not walls. On a coloured plan the floor beside them is painted over them. */
  letters(rgba, W, H) {
    const letters = lettersOnly(toGray(rgba, W, H), W, H, rgba); if (uncoloured(rgba)) { for (let i = 0; i < letters.length; i++) if (letters[i] < 250) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 255; } else paintOver(rgba, letters, W, H);
    return { letters, sheet: rgba };
  },
};
self.onmessage = ({ data: { id, job, rgba, W, H, options } }) => {
  try { self.postMessage({ id, result: JOBS[job](rgba, W, H, options) }); } catch (error) { self.postMessage({ id, error: String(error && error.message || error) }); }
};
