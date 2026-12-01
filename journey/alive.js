/* Home & Me Designing page: it shows it is alive (owner, 26 Nov 2026: "there is not animaton of 1% its loading i cant
 * see weather isit stuck or running ... do not inform what our engine is doing"). Everything here comes from the
 * page's own clock and its own checks of status.json: when it last asked, when it asks next, since when the person
 * has been waiting, whether the service answered. It never names a step of the work. */
window.HNM_ALIVE = (function () {
  'use strict';
  var WORDS = ['Working on your home', 'Designing', 'Arranging', 'Refining', 'Checking details'];
  var SAY = {
    unreachable: 'We can’t reach our service right now. Trying again.',
    slow: 'Taking a little longer than usual. Your request is safe.'
  };
  var FAST = 15000, SLOW = 60000, FIRST_MINUTES = 5 * 60000, RECENT = 2 * 60000, LONG = 15 * 60000, WORD_MS = 4000;

  function seconds(ms) { var s = Math.floor(Number(ms) / 1000); return isFinite(s) && s > 0 ? s : 0; }
  function span(s) {                                 // whole seconds as words: never negative, never NaN
    s = Math.floor(Number(s) || 0);
    if (!isFinite(s) || s < 0) s = 0;
    if (s < 60) return s + (s === 1 ? ' second' : ' seconds');
    var m = Math.floor(s / 60);
    if (m < 60) return m + (m === 1 ? ' minute' : ' minutes');
    var h = Math.floor(m / 60), r = m % 60;
    return h + (h === 1 ? ' hour' : ' hours') + (r ? ' ' + r + (r === 1 ? ' minute' : ' minutes') : '');
  }
  function ago(ms) { var s = seconds(ms); return s < 5 ? 'just now' : span(s) + ' ago'; }

  // 'working': the service is making the design and the bar shows it (the working line moves);
  // 'waiting': the bar shows, but the work waits for the person's theme choice or for its turn (facts only, nothing moves);
  // '': no bar (ready, a designer prepares it, resubmit, waitlist, duplicate): nothing from this file
  function mode(doc) {
    doc = doc || {};
    if (String(doc.state || '') === 'designer') return 'waiting';   // the team holds it and may resume it: facts only, a slow check
    if (String(doc.state || '') === 'checking' && !doc.progress) return 'waiting';   // a designer prepares it: facts only, no bar, nothing moves
    if (['received', 'preparing', 'checking'].indexOf(String(doc.state || '')) < 0 || !doc.progress) return '';
    var th = doc.theme, ahead = doc.queue && parseInt(doc.queue.ahead, 10);
    if (th && th.canPick && !th.chosen) return 'waiting';                    // the person's own choice
    if ((parseInt(doc.progress.stage, 10) || 1) <= 1 && ahead > 0) return 'waiting';   // in line behind other homes
    return 'working';
  }
  // how long until the next check: every 15 s in the first 5 minutes and while the answer changed in the last 2
  // minutes, else once a minute
  function delay(now, openedAt, changedAt) {
    return (now - openedAt < FIRST_MINUTES || (changedAt > 0 && now - changedAt < RECENT)) ? FAST : SLOW;
  }
  // the page's memory of its checks: one answer or one failure at a time
  function note(memo, event) {
    memo = memo || { failures: 0, lastAt: 0, key: '', sameSince: 0, changedAt: 0, state: '' };
    var m = { failures: memo.failures, lastAt: memo.lastAt, key: memo.key, sameSince: memo.sameSince, changedAt: memo.changedAt, state: memo.state, waiting: memo.waiting };
    if (!event.ok) { m.failures = memo.failures + 1; return m; }
    var doc = event.doc || {}, p = doc.progress || {};
    var key = String(doc.state || '') + '|' + (parseInt(p.percent, 10) || 0);
    m.failures = 0;
    m.lastAt = event.now;                                    // 'Last checked' is the last answer, not a miss
    m.state = String(doc.state || '');
    m.waiting = mode(doc) === 'waiting';                      // the theme choice is the person's, not slow work
    if (key !== memo.key) { m.key = key; m.sameSince = event.now; m.changedAt = event.now; }
    return m;
  }
  // which message the person should read: '' (all is well), 'unreachable', 'slow'
  function kind(memo, now) {
    if (!memo) return '';
    if (memo.failures >= 2) return 'unreachable';
    if (memo.state === 'preparing' && !memo.waiting && !!memo.key && now - memo.sameSince > LONG) return 'slow';
    return '';
  }
  // the facts line: "Last checked 25 seconds ago · Next check in 35 seconds · Started 6 minutes ago"
  function facts(t) {
    var now = Number(t.now) || 0, parts = [], ok = function (v) { return typeof v === 'number' && isFinite(v) && v > 0; };
    if (ok(t.lastAt)) parts.push('Last checked ' + ago(now - t.lastAt));
    if (t.checking || (!ok(t.lastAt) && !ok(t.nextAt))) parts.push('Checking now');
    else if (ok(t.nextAt) && t.nextAt > now) parts.push('Next check in ' + span(Math.max(1, Math.ceil((t.nextAt - now) / 1000))));
    else if (ok(t.nextAt)) parts.push('Checking now');
    if (ok(t.startedAt) && t.startedAt <= now) parts.push(t.stored ? 'Started ' + ago(now - t.startedAt) : 'Watching for ' + span(Math.max(1, seconds(now - t.startedAt))));
    return parts.join(' · ');
  }
  // when this plan's page was first opened (per plan id); without storage, from this page load
  function startOf(planId, now, storage) {
    try {
      var k = 'hnm_started_' + planId, v = parseInt(storage.getItem(k), 10);
      if (isFinite(v) && v > 0 && v <= now) return { at: v, stored: true };
      storage.setItem(k, String(now));
      return { at: now, stored: true };
    } catch (e) {
      return { at: now, stored: false };
    }
  }
  // while a person checks the design the line says only that, so it never contradicts 'The work is done.'
  function word(i, state) {
    if (state === 'checking') return 'Checking details';
    var n = WORDS.length; return WORDS[((Math.floor(i) % n) + n) % n];
  }
  // a screen reader hears a message only when its kind changes, never every second
  function announce(previousKind, nextKind) { return previousKind === nextKind ? null : (SAY[nextKind] || ''); }
  return { WORDS: WORDS, SAY: SAY, FAST: FAST, SLOW: SLOW, WORD_MS: WORD_MS, span: span, ago: ago,
    mode: mode, delay: delay, note: note, kind: kind, facts: facts, startOf: startOf, word: word, announce: announce };
})();
