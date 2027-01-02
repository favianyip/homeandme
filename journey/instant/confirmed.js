// The rooms as the customer left them on the page, small enough to travel with the request. Sizes and positions only.
import { formatOf } from './bends.js';

const KEEP = {
  rooms: ['id', 'kind', 'area', 'rects', 'bends', 'thick'],
  openings: ['a', 'b', 'dir', 'at', 'from', 'to', 'wide', 'gap', 'path', 'reach'],
  windows: ['room', 'dir', 'at', 'out', 'from', 'to', 'sill', 'head', 'depth', 'path'],
};
export const MOST = 12 * 1024;   // the enquiry service takes no more

/** null when there is nothing useful to send: the request then goes without rooms, as before. */
export function confirmed(flat) {
  if (!flat || !flat.rooms || !flat.rooms.length) return null;
  const out = { format: formatOf(flat) };
  for (const [list, keys] of Object.entries(KEEP)) {
    out[list] = (flat[list] || []).map((item) => Object.fromEntries(keys.filter((k) => item[k] !== undefined && item[k] !== null).map((k) => [k, item[k]])));
  }
  return JSON.stringify(out).length <= MOST ? out : null;
}
