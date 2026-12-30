// Home & Me instant design: reads plans in the background, so the page stays smooth. Nothing leaves the device.
import { findPlans, readPlan } from './read-plan.js';

self.onmessage = ({ data: { id, job, rgba, W, H, options } }) => {
  try { self.postMessage({ id, result: job === 'find' ? findPlans(rgba, W, H, options) : readPlan(rgba, W, H, options) }); } catch (error) { self.postMessage({ id, error: String(error && error.message || error) }); }
};
