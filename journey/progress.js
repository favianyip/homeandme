/* Home & Me Designing page: what the progress bar shows, from status.json alone (owner, 25 Nov 2026: "show how
 * much percentage is the progress ... so customer can see how much time estimated to wait").
 * The service sends progress {stage 1-5, percent 1-99, minutesLeft}: the percent follows the measured time of each
 * stage and never goes back; minutesLeft is a number only when it is an estimate of work left (it is null while the
 * customer picks a theme, while a person checks, and when others are ahead). This file never invents a number. */
window.HNM_PROGRESS = (function () {
  'use strict';
  function step(doc) {
    var state = String(doc.state || ''), p = doc.progress || {}, th = doc.theme || null;
    var stage = parseInt(p.stage, 10) || 1;
    if (state === 'checking') return 'Being checked by our team';   // the engine also uses 'checking' while a picked theme waits for approval
    if (th && th.canPick && !th.chosen) return 'Waiting for your theme choice';
    if (th && !th.chosen && th.state === 'generating') return 'Preparing your theme choices';
    if (stage <= 1) return (doc.queue && parseInt(doc.queue.ahead, 10) > 0) ? 'Waiting for your turn' : 'Plan received';
    // 26 Nov 2026 (owner: "do not inform what our engine is doing"): neutral words, never a step of the work
    if (stage === 2) return 'Understanding your home';
    if (stage === 3) return 'Designing your rooms';
    if (stage === 4) return 'Preparing your pictures';
    return 'Being checked by our team';
  }
  // {hidden, percent, step, left}: hidden when there is no progress to show (a designer prepares it, a final answer)
  function view(doc) {
    doc = doc || {};
    var state = String(doc.state || '');
    if (state === 'ready') return { hidden: false, percent: 100, step: 'Your design is ready', left: '' };
    var p = doc.progress;
    if (!p || ['received', 'preparing', 'checking'].indexOf(state) < 0) return { hidden: true, percent: 0, step: '', left: '' };
    var pct = parseInt(p.percent, 10);
    pct = isFinite(pct) ? Math.max(1, Math.min(99, pct)) : 1;
    var mins = p.minutesLeft;
    var left = (typeof mins === 'number' && isFinite(mins) && mins >= 1)
      ? 'About ' + Math.round(mins) + (Math.round(mins) === 1 ? ' minute' : ' minutes') + ' left' : '';
    var s = step(doc);
    if (s === 'Waiting for your theme choice') left = 'It goes on as soon as you pick.';
    // 26 Nov 2026: the service's own line under the bar says who checks; this one only says the machine work is done
    if (s === 'Being checked by our team') left = (parseInt(p.stage, 10) || 1) >= 4 ? 'The work is done.' : '';
    return { hidden: false, percent: pct, step: s, left: left };
  }
  // keep the highest percent this page has shown: a late or repeated answer never moves the bar back
  var shown = 0;
  function render(doc, els) {
    var v = view(doc);
    els.box.hidden = v.hidden;
    if (v.hidden) return v;
    if (v.percent < shown && v.percent !== 100) v.percent = shown;
    shown = v.percent;
    // 26 Nov 2026: the page asks more often now; unchanged words are not written again, so a screen reader is not
    // read the same line every 15 seconds
    function put(el, text) { if (el.textContent !== text) el.textContent = text; }
    function attr(el, name, value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value); }
    if (els.fill.style.width !== v.percent + '%') els.fill.style.width = v.percent + '%';
    put(els.pct, v.percent + '%');
    put(els.step, v.step);
    attr(els.track, 'aria-valuenow', String(v.percent));
    attr(els.track, 'aria-valuetext', v.step + ', ' + v.percent + ' percent');
    put(els.left, v.left);
    els.left.hidden = !v.left;
    return v;
  }
  // The theme block's words (26 Nov 2026, lead). The line under "Your theme" follows the state: making the photos,
  // being checked, ready. The options are the engine's own packages, so they read "Theme 1" to "Theme 4" with the
  // service's one line of what each changes (status.json option.description), never the site's layout names.
  function themeWords(doc) {
    doc = doc || {};
    var th = doc.theme || null, state = String(doc.state || '');
    if (!th) return null;
    if (th.chosen) {
      var hint = state === 'ready' ? 'The photos of this theme are ready.'
        : state === 'checking' ? 'The photos of this theme are being checked by our designer.'
        : (state === 'designer' || state === 'resubmit') ? ''
        : 'We are making the photos of this theme.';
      return { head: 'Your theme: theme ' + th.chosen + '.', hint: hint };
    }
    if (!th.canPick) {
      return { head: 'Preparing your theme choices.', hint: (th.optionsReady || 0) + ' of ' + (th.optionsTotal || 4) + ' themes ready so far.' };
    }
    return { head: 'Pick your theme.', hint: null };          // null: the page keeps its own explanation
  }
  function optionLabel(o) { return 'Theme ' + (parseInt(o && o.theme, 10) || ''); }
  function optionLine(o) {
    var d = o && o.description;
    return (typeof d === 'string' && d.length > 0 && d.length <= 200) ? d : '';
  }
  return { view: view, render: render, step: step, themeWords: themeWords, optionLabel: optionLabel, optionLine: optionLine };
})();
