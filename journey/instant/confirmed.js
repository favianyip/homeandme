// The rooms as the customer left them on the page, small enough to travel with the request. Sizes and positions only.
import { formatOf, outlineOf } from './bends.js';
import { mix, nearest } from './shapes.js';

const KEEP = {
  rooms: ['id', 'kind', 'area', 'rects', 'bends', 'thick'],
  openings: ['a', 'b', 'dir', 'at', 'from', 'to', 'wide', 'gap', 'path', 'reach'],
  windows: ['room', 'dir', 'at', 'out', 'from', 'to', 'sill', 'head', 'depth', 'path'],
};
export const MOST = 12 * 1024;   // the enquiry service takes no more

/** Slanted or round walls the customer chose to see straight: where they are on the plan, and the room they belong to. The person who checks the request must know. */
const madeStraight = (flat) => flat.straight.map(({ box, line }) => { const m = mix(line[0], line.at(-1), 0.5), gap = (r) => Math.min(...outlineOf(r).flatMap((l) => l.map((a, i) => nearest(a, l[(i + 1) % l.length], m).far))); return { room: flat.rooms.slice().sort((a, b) => gap(a) - gap(b))[0].id, box, line }; });

/** null when there is nothing useful to send: the request then goes without rooms, as before. */
export function confirmed(flat) {
  if (!flat || !flat.rooms || !flat.rooms.length) return null;
  const out = { format: formatOf(flat) };
  for (const [list, keys] of Object.entries(KEEP)) {
    out[list] = (flat[list] || []).map((item) => Object.fromEntries(keys.filter((k) => item[k] !== undefined && item[k] !== null).map((k) => [k, item[k]])));
  }
  if (flat.straight && flat.straight.length) out.straight = madeStraight(flat);
  for (const k of ['joined', 'whole']) if (flat[k] === true) out[k] = true;   // the customer said: the pieces of this drawing are one flat; these rooms are the whole flat
  return JSON.stringify(out).length <= MOST ? out : null;
}
