import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../journey/send.js', import.meta.url), 'utf8');
const file = { name: 'Flat #7 & 8.pdf', type: 'application/pdf', size: 2048 };
const details = {
  ref: 'HNM-260203-ABCD2345', name: '  Mei & Jo  ', wa: ' +65 9123 4567 ', email: ' mei+home@example.sg ',
  styleId: 'warm-wood', styleName: 'Warm Wood', themeNo: 4, themeName: 'Light + shade', planName: file.name,
};
const planId = 'fedcba9876543210';
const reply = (body, status = 200) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const unreadable = { ok: true, async json() { throw new SyntaxError('Invalid JSON'); } };

function sender({ plan = reply({ ok: true, planId }), lead = reply({ ok: true }), tester = null } = {}) {
  const sent = [];
  const sandbox = {
    window: {}, AbortController, setTimeout: () => 0, clearTimeout() {},
    sessionStorage: { getItem: (key) => key === 'hnm_tester' ? tester : null },
    async fetch(url, opts) {
      sent.push({ url, ...opts });
      const answer = url === sandbox.window.HNM_SEND.PLAN_ENDPOINT ? plan : lead;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  vm.runInNewContext(source, sandbox);
  return { S: sandbox.window.HNM_SEND, sent, sandbox };
}

test('a missing plan and a file with the wrong type give different instructions', () => {
  const { S } = sender();
  assert.match(S.planProblem(), /add your floor plan/i);
  assert.match(S.planProblem({ ...file, type: 'text/plain' }), /use the PDF/i);
});

test('an empty or generic file type needs a PDF extension at the end of the name', () => {
  const { S } = sender();
  for (const type of ['', 'application/octet-stream']) {
    assert.equal(S.planProblem({ ...file, name: 'flat.PdF', type }), '');
    assert.match(S.planProblem({ ...file, name: 'flat.pdf.zip', type }), /PDF/);
  }
});

test('a plan can be exactly 10 MB but cannot be one byte larger', () => {
  const { S } = sender();
  const limit = 10 * 1024 * 1024;
  assert.equal(S.planProblem({ ...file, size: limit }), '');
  assert.match(S.planProblem({ ...file, size: limit + 1 }), /over 10 MB/);
});

test('a name needs at least one character after trimming', () => {
  const { S } = sender();
  assert.ok(S.nameProblem(null));
  assert.ok(S.nameProblem('\t\n '));
  assert.equal(S.nameProblem('  王  '), '');
});

test('a phone number needs 8 through 15 digits regardless of punctuation', () => {
  const { S } = sender();
  assert.match(S.phoneProblem('+ ( ) -'), /add/i);
  assert.ok(S.phoneProblem('912-3456'));
  assert.equal(S.phoneProblem('(9123) 4567'), '');
  assert.equal(S.phoneProblem('+123 4567 8901 2345'), '');
  assert.ok(S.phoneProblem('+123 4567 8901 23456'));
});

test('email accepts outer spaces and requires a name, one at sign and a dotted domain', () => {
  const { S } = sender();
  assert.match(S.emailProblem(' \t '), /add/i);
  assert.equal(S.emailProblem(details.email), '');
  for (const bad of ['@b.sg', 'a@@b.sg', 'a@b', 'a@.sg', 'a@b.', 'a b@c.sg', 'a@b. sg']) {
    assert.ok(S.emailProblem(bad), bad);
  }
});

test('a new reference uses the padded local date and eight unambiguous letters or digits', () => {
  const { S, sandbox } = sender();
  sandbox.Date = class extends Date { constructor() { super(2026, 1, 3, 12); } };
  sandbox.window.crypto = { getRandomValues(bytes) { bytes.set([0, 7, 8, 12, 13, 23, 24, 31]); return bytes; } };
  assert.equal(S.newRef(), 'HNM-260203-AHJNPZ29');
});

test('the enquiry waits for the plan and sends its identifier under the same reference', async () => {
  let finishUpload;
  const plan = new Promise((resolve) => { finishUpload = resolve; });
  const { S, sent } = sender({ plan });
  const pdf = { ...file, type: '' };
  const pending = S.send(details, pdf);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sent.map((r) => r.url), [S.PLAN_ENDPOINT]);
  assert.equal(sent[0].body, pdf);
  assert.deepEqual({ ...sent[0].headers }, {
    'Content-Type': 'application/pdf', 'X-Plan-Filename': 'Flat%20%237%20%26%208.pdf', 'X-Lead-Ref': details.ref,
  });

  finishUpload(reply({ ok: true, planId }));
  const result = await pending;
  assert.deepEqual(sent.map((r) => r.url), [S.PLAN_ENDPOINT, S.LEAD_ENDPOINT]);
  for (const request of sent) {
    assert.equal(request.method, 'POST');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.cache, 'no-store');
    assert.equal(request.mode, 'cors');
  }
  assert.equal(sent[1].headers['Content-Type'], 'application/json');
  const lead = JSON.parse(sent[1].body);
  assert.equal(lead.ref, details.ref);
  assert.equal(lead.planId, planId);
  assert.equal(lead.planFilename, file.name);
  assert.equal(lead.name, 'Mei & Jo');
  assert.equal(lead.phone, '+65 9123 4567');
  assert.equal(lead.email, 'mei+home@example.sg');
  assert.equal(lead.consent, true);
  assert.equal(lead.consentVersion, S.CONSENT_VERSION);
  assert.deepEqual({ ...result }, { ok: true, ref: details.ref, planAttached: true, planId });
});

for (const [reason, plan] of [
  ['the service refuses the upload', reply({ planId }, 413)],
  ['the upload loses its connection', new Error('offline')],
  ['the upload response is unreadable', unreadable],
  ['the upload returns no plan identifier', reply({ ok: true })],
]) {
  test('the enquiry still goes without an attachment when ' + reason, async () => {
    const { S, sent } = sender({ plan });
    const result = await S.send(details, file);
    assert.deepEqual(sent.map((r) => r.url), [S.PLAN_ENDPOINT, S.LEAD_ENDPOINT]);
    const lead = JSON.parse(sent[1].body);
    assert.equal(lead.ref, details.ref);
    assert.equal(lead.planId, '');
    assert.deepEqual({ ...result }, { ok: true, ref: details.ref, planAttached: false, planId: '' });
  });
}

for (const [reason, lead] of [
  ['the enquiry service returns HTTP 422', reply({ ok: true }, 422)],
  ['the service declines the enquiry in its reply', reply({ ok: false })],
  ['the network fails during the enquiry', new Error('offline')],
  ['the enquiry response is unreadable', unreadable],
]) {
  test('sending returns a failed result and keeps the uploaded plan when ' + reason, async () => {
    const { S, sent } = sender({ lead });
    const result = await S.send(details, file);
    assert.deepEqual(sent.map((r) => r.url), [S.PLAN_ENDPOINT, S.LEAD_ENDPOINT]);
    assert.deepEqual({ ...result }, { ok: false, ref: details.ref, planAttached: true, planId });
  });
}

test('styles keep the printed unit even when the theme is outside the four choices', async () => {
  for (const [themeNo, styles] of [
    [0, ['Warm Wood', 'unit:07-A']],
    [1, ['Warm Wood', 'theme:1', 'unit:07-A']],
    [4, ['Warm Wood', 'theme:4', 'unit:07-A']],
    [5, ['Warm Wood', 'unit:07-A']],
  ]) {
    const { S, sent } = sender();
    await S.send({ ...details, styleId: '', themeNo, planUnit: ' #07-a ' }, file);
    assert.deepEqual(JSON.parse(sent[1].body).styles, styles, 'theme ' + themeNo);
  }
});

test('only the upload receives a valid tester key of 16 through 128 characters', async () => {
  const shortest = 'Ab_-0123456789xy';
  for (const [tester, valid] of [
    [shortest, true], [shortest.repeat(8), true],
    [shortest.slice(1), false], [shortest.repeat(8) + 'x', false], [shortest + '/', false],
  ]) {
    const { S, sent } = sender({ tester });
    await S.send(details, file);
    const [upload, enquiry] = sent;
    assert.equal(upload.headers['X-Tester-Key'], valid ? tester : undefined, tester);
    assert.equal(upload.url, S.PLAN_ENDPOINT);
    assert.equal(enquiry.headers['X-Tester-Key'], undefined);
    assert.ok(!JSON.stringify(enquiry).includes(tester));
  }
});

test('blocked session storage leaves the tester key out and lets the upload proceed', async () => {
  const { S, sandbox, sent } = sender();
  sandbox.sessionStorage.getItem = () => { throw new Error('Storage blocked'); };
  const result = await S.send(details, file);
  assert.equal(sent[0].headers['X-Tester-Key'], undefined);
  assert.equal(result.planAttached, true);
  assert.equal(result.ok, true);
});

test('without a plan the enquiry keeps the tester key private and uses the reference the service returns', async () => {
  const tester = 'test_only_key_1234';
  const ref = 'HNM-260203-WXYZ6789';
  const { S, sent } = sender({ tester, lead: reply({ ok: true, ref }) });
  const result = await S.send({ ...details, noPlan: true, planName: '' }, null);
  assert.deepEqual(sent.map((r) => r.url), [S.LEAD_ENDPOINT]);
  assert.ok(!JSON.stringify(sent).includes(tester));
  assert.deepEqual({ ...result }, { ok: true, ref, planAttached: false, planId: '' });
});

test('the WhatsApp message offers to send the floor plan only when there is one', () => {
  const { S } = sender();
  const { ref, ...customer } = details;
  const message = [
    'Hello Home & Me, I would like my free design.',
    'Reference: ' + ref,
    'Name: Mei & Jo',
    'Design: Warm Wood',
    'Theme 4: Light + shade',
  ].join('\n');
  for (const noPlan of [false, true]) {
    const link = new URL(S.whatsappLink({ ...customer, noPlan }, ref));
    assert.equal(link.origin + link.pathname, 'https://wa.me/' + S.WHATSAPP);
    const expected = noPlan ? message : message + '\nI will send my floor plan in this chat.';
    assert.deepEqual([...link.searchParams], [['text', expected]]);
  }
});
