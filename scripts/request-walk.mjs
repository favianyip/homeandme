// The request test: real pages, real buttons, and a service that is only ever a private copy on this machine.
// SITE=website checkout/ PORT=its local server [SERVICE=http://127.0.0.1:port] [HNM='/hnm' path before /v1] [RAW=1 also posts the shaped rooms the page holds back] node scripts/request-walk.mjs OUT [CASE...]
import { createRequire } from 'node:module'; import fs from 'node:fs'; import { createHash } from 'node:crypto';
const { chromium } = createRequire(process.env.MODULES || '/opt/node22/lib/node_modules/')('playwright'), R = process.env.SITE, B = `http://127.0.0.1:${process.env.PORT}/journey/`, SERVICE = process.env.SERVICE || '', [, , OUT, ...only] = process.argv; fs.mkdirSync(OUT, { recursive: true });
if (SERVICE && !/^http:\/\/127\.0\.0\.1:\d+$/.test(SERVICE)) throw new Error('only a copy on this machine');
const { sample } = await import(R + 'scripts/synthetic/score.mjs'), { bend } = await import(R + 'scripts/synthetic/bend.mjs'), { png } = await import(R + 'scripts/synthetic/png.mjs');
// bent, part: which button the customer presses on that question. all: how the customer picks a drawing that came out in two pieces
const CASES = {
  'straight-control': { plan: 's8721' }, 'slanted-as-drawn': { plan: '8721', bent: 'Yes' }, 'slanted-straight': { plan: '8721', bent: 'No' }, 'slanted-designer': { plan: '8721', bent: 'Team' },
  'whole-yes': { plan: 's42003', part: 'Yes' }, 'whole-no': { plan: 's42003', part: 'No' },
  'joined-yes': { plan: 's8701', rub: 95, all: 'yes' }, 'joined-no': { plan: 's8701', rub: 95, all: 'no' },
  'slanted-straight-and-joined-yes': { plan: '8701', rub: 95, bent: 'No', all: 'yes' }, 'slanted-and-joined-yes': { plan: '8701', rub: 95, bent: 'Yes', all: 'yes' },
};
/** A strip of the drawing rubbed out from top to bottom, so that it falls apart into two pieces. */
function rub({ rgba, W, H }, wide) { let x0 = W, x1 = 0; for (let i = 0; i < W * H; i++) if (rgba[i * 4] < 90) { x0 = Math.min(x0, i % W); x1 = Math.max(x1, i % W); } const m = Math.round((x0 + x1) / 2); for (let y = 0; y < H; y++) rgba.fill(255, (y * W + m) * 4, (y * W + m + wide) * 4); }
const sha = (b) => createHash('sha256').update(b).digest('hex'), b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
for (const [name, c] of Object.entries(CASES)) {
  if (only.length && !only.includes(name)) continue; const k = +c.plan.replace('s', ''), s = sample(k); if (c.plan[0] !== 's') bend(s, k); if (c.rub) rub(s.pic, c.rub); const dir = `${OUT}/${name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const log = { case: name, plan: c.plan, steps: [], calls: [] }, say = (v) => log.steps.push(v), file = dir + '/plan.png'; fs.writeFileSync(file, png(s.pic.rgba, s.pic.W, s.pic.H));
  const ctx = await b.newContext({ viewport: { width: 1100, height: 1000 } }), p = await ctx.newPage(); p.setDefaultTimeout(60000); p.on('pageerror', (e) => say('PAGE ERROR ' + e.message));
  await ctx.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (u.hostname === '127.0.0.1' || ['blob:', 'data:'].includes(u.protocol)) return r.continue(); const at = u.pathname.indexOf('/hnm/'); if (at < 0) return r.abort(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    const body = q.postDataBuffer(), path = u.pathname.slice(at), post = q.method() === 'POST', call = { path: path + u.search, method: q.method(), bytes: body ? body.length : 0, sha256: body ? sha(body) : '', headers: Object.fromEntries(Object.entries(q.headers()).filter(([n]) => /^(content-type|x-)/.test(n))) };
    if (post) { fs.writeFileSync(`${dir}/${path.endsWith('/leads') ? 'request.json' : 'plan-sent.pdf'}`, body); }
    let status = 200, text; if (SERVICE) { const a = await r.fetch({ url: SERVICE + (process.env.HNM ?? '/hnm') + path.slice(4) + u.search, headers: { ...q.headers(), 'x-forwarded-for': '10.0.0.' + (Object.keys(CASES).indexOf(name) + 1) } }); status = a.status(); text = await a.text(); } else text = JSON.stringify(path.endsWith('/plans') ? { ok: true, planId: 'fedcba9876543210' } : path.endsWith('/leads') ? { ok: true, ref: JSON.parse(body).ref } : { state: 'checking', version: 1 });
    call.answer = { status, text: text.slice(0, 4000) }; if (post || !log.calls.some((v) => v.path === call.path && v.answer.text === call.answer.text)) log.calls.push(call); return r.fulfill({ status, body: text, contentType: 'application/json', headers: h });
  });
  const seen = (q) => p.locator(q).isVisible(), shot = (n) => p.screenshot({ path: `${dir}/${n}.png`, fullPage: true }), calm = async () => { for (let i = 0; i < 6;) { await p.waitForTimeout(250); i = (await seen('#busy')) ? 0 : i + 1; } };
  const drag = async () => { const q = await p.locator('#sheet').boundingBox(); await p.mouse.move(q.x + 4, q.y + 4); await p.mouse.down(); await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 4 }); await p.mouse.move(q.x + q.width - 4, q.y + q.height - 4, { steps: 4 }); await p.mouse.up(); await calm(); };
  const team = async () => { await p.click((await seen('#unsureTeam')) ? '#unsureTeam' : '#toTeam'); await p.waitForURL(/check/); };
  try {
    await p.goto(B + 'upload.html'); await p.setInputFiles('#plan', file); await p.fill('#name', 'Test ' + name); await p.fill('#wa', '90000000'); await p.fill('#email', 'test@example.com'); await p.waitForTimeout(400); await p.click('#go'); await p.waitForURL(/style/); await p.click('.pick >> nth=0'); await p.click('#go'); await p.waitForURL(/themes/); await p.click('#go'); await p.waitForURL(/instant/);
    await p.click(`#sizes label:has-text("${(String(s.flat.type).match(/\d-room|Exec/i) || ['5-room'])[0]}")`); await p.waitForFunction(() => ['rooms', 'pick'].some((n) => !document.querySelector(`[data-stage="${n}"]`).hidden) && document.getElementById('busy').hidden, null, { timeout: 90000 }); await calm();
    if (!(await seen('#build'))) {
      const whole = await seen('#allOfIt'), n = await p.locator('#boxes button').count(); say(`PAGE: ${await p.textContent('#pickLead')} (${n} pieces marked${whole ? ', button "' + (await p.textContent('#allOfIt')).trim() + '"' : ''})`); await shot('1-which-plan');
      if (c.all === 'yes') { say('CUSTOMER presses "The whole drawing is my flat"'); await p.click('#allOfIt button'); await calm(); } else if (c.all === 'no') { say('CUSTOMER does not press it, and taps the first piece'); await p.locator('#boxes button').first().click(); await calm(); } else { say('CUSTOMER drags a box around the drawing'); await drag(); }
    }
    let gone = false, designer = false; if (!(await seen('#build'))) { say(`PAGE: ${await p.textContent('#pickLead')}`); await shot('2-refused'); say('CUSTOMER presses "Let our designer read my plan"'); await team(); designer = true; }
    for (let n = 0; !designer && n < 30 && await seen('#unsure'); n++) {
      const text = (await p.textContent('#unsureText')).replace(/ \(\d+ things to check\)/, ''), yes = await p.textContent('#unsureYes'), no = (await seen('#unsureNo')) ? await p.textContent('#unsureNo') : '', what = /slanted or round/.test(text) ? 'bent' : /do not fit a whole flat/.test(text) ? 'part' : '';
      say(`PAGE: ${text} [${yes}] [${no}]${(await seen('#unsureTeam')) ? ' [designer]' : ''}`); if (!what) { say('CUSTOMER: ' + yes); await p.click('#unsureYes'); await p.waitForTimeout(150); continue; }
      if (!gone) { await p.click('#build'); await p.waitForTimeout(300); gone = true; say(`CUSTOMER tries to go on without an answer: ${(await seen('#build')) && (await seen('#unsure')) ? 'the page stays and asks' : 'WENT ON'}`); } await p.locator('#unsure').scrollIntoViewIfNeeded(); await shot('2-question-' + what);
      const pick = c[what] || 'Team'; say('CUSTOMER: ' + (pick === 'Yes' ? yes : pick === 'No' ? no : 'asks our designer'));
      if (pick === 'Team') { await team(); designer = true; } else if (pick === 'Yes') await p.click('#unsureYes'); else { await p.click('#unsureNo'); if (what === 'part') { await calm(); await shot('3-after-no'); say('PAGE: ' + await p.textContent('#pickLead')); say('CUSTOMER drags a box around the same drawing again'); await drag(); c.part = 'Team'; } } await p.waitForTimeout(300);
    }
    if (!designer) {
      await shot('4-rooms'); log.flat = await p.evaluate(() => JSON.parse(sessionStorage.getItem('hnm_instant_v1')).flat); await p.click('#build'); await p.waitForTimeout(400); for (let n = 0; n < 15 && await p.locator('#review button:has-text("Yes, right")').count(); n++) { await p.locator('#review button:has-text("Yes, right")').first().click(); await p.waitForTimeout(120); } if (await seen('#doorYes')) await p.click('#doorYes');
      if (!(await p.waitForSelector('#send', { state: 'visible', timeout: 60000 }).catch(() => null))) { await shot('5-stopped'); say('STOPPED: ' + await p.textContent('#need')); say('CUSTOMER presses "Let our designer read my plan"'); await team(); designer = true; }
      else { for (let n = 0; n < 25; n++) { await p.waitForTimeout(1000); if ((await p.locator('#view').screenshot()).length > 60000) break; } await p.waitForTimeout(1000); await p.locator('#view').screenshot({ path: dir + '/5-3d.png' }); log.flat = await p.evaluate(() => JSON.parse(sessionStorage.getItem('hnm_instant_v1')).flat); await p.click('#send'); await p.waitForURL(/check/); }
    }
    await p.waitForTimeout(400); log.check = { rooms: await p.textContent('#vRooms'), lead: await p.textContent('#lead'), next: (await p.locator('#nextSteps li').allTextContents()) }; await shot('6-check'); await p.check('#consent'); await p.click('#go'); await p.waitForURL(/preparing|sent/); await p.waitForTimeout(2500); log.after = { page: new URL(p.url()).pathname, head: await p.textContent('h1'), text: (await p.locator('main').innerText()).slice(0, 900) }; await shot('7-after-send');
    log.sent = JSON.parse(fs.readFileSync(dir + '/request.json')); log.end = 'request caught';
    // what the service does when the rooms are NOT held back: straight to the copy, never from a page
    if (SERVICE && process.env.RAW && log.flat) {
      const { confirmed } = await import(R + 'journey/instant/confirmed.js'), rooms = confirmed(log.flat), ref = log.sent.ref.slice(0, -2) + 'ZZ', at = SERVICE + (process.env.HNM ?? '/hnm'), from = { origin: 'http://127.0.0.1:' + process.env.PORT, 'x-forwarded-for': '10.9.9.' + (Object.keys(CASES).indexOf(name) + 1) };
      if (JSON.stringify(rooms) !== JSON.stringify(log.sent.rooms)) {
        const plan = await (await fetch(at + '/v1/plans', { method: 'POST', headers: { ...from, 'content-type': 'application/pdf', 'x-plan-filename': 'plan.pdf', 'x-lead-ref': ref }, body: fs.readFileSync(dir + '/plan-sent.pdf') })).json(), body = JSON.stringify({ ...log.sent, ref, planId: plan.planId, rooms });
        fs.writeFileSync(dir + '/raw-request.json', body); const a = await fetch(at + '/v1/leads', { method: 'POST', headers: { ...from, 'content-type': 'application/json' }, body }); log.raw = { ref, format: rooms.format, keys: Object.keys(rooms), status: a.status, text: (await a.text()).slice(0, 2000) };
      }
    }
  } catch (e) { log.end = 'FAILED ' + e.message.split('\n')[0]; await shot('x').catch(() => {}); }
  fs.writeFileSync(dir + '/log.json', JSON.stringify(log, null, 1)); console.log(name, log.end, '|', log.check && log.check.rooms, '|', log.sent && (log.sent.rooms ? log.sent.rooms.rooms.length + ' rooms ' + log.sent.rooms.format : 'no rooms'), '|', log.sent && log.sent.notes.split('reviews it first.')[1]); await ctx.close();
}
await b.close();
