/**
 * Smoke: clear storage, demo-login each role, assert sectioned sidebar.
 * Usage: node scripts/smoke-roles.mjs
 * Requires: npx playwright, server on PHOENIX_URL (default http://127.0.0.1:8765)
 */
import { chromium } from 'playwright';
import fs from 'fs';

const BASE = process.env.PHOENIX_URL || 'http://127.0.0.1:8765';

// DEMO list order in public.js — click by pid
const ROLES = [
  { role: 'P', pid: 'p1', expectSec: ['Orient', 'Work', 'Discover', 'Records', 'Always available'], mustNav: ['Pathway', 'Projects', 'Circles', 'Match Briefs', 'Evidence', 'Repository', 'Learning Harvests', 'Profile', 'Explore board', 'My collaborations'] },
  { role: 'M', pid: 'p3', expectSec: ['Work', 'Discover', 'Records', 'Always available'], mustNav: ['My people & requests', 'Shared pathways', 'Profile'] },
  { role: 'F', pid: 'p2', expectSec: ['Work', 'Records', 'Always available'], mustNav: ['Circles', 'Review inbox', 'Match Briefs', 'Learning Harvests', 'Evidence review'], banSec: ['Discover'] },
  { role: 'C', pid: 'p4', expectSec: ['Work', 'Discover', 'Records', 'Always available'], mustNav: ['Organisation & mandate', 'Opportunities', 'Match Briefs'] },
  { role: 'O', pid: 'p5', expectSec: ['Organisation', 'Always available'], mustNav: ['People & cohorts', 'Programme progress'] },
  { role: 'S', pid: 'p6', expectSec: ['Sponsorship', 'Always available'], mustNav: ['My projects', 'Applications', 'Approved evidence'], banNav: [/pitch/i, /tranche/i, /seat utilisation/i, /approved initiatives/i, /funder-safe reports/i, /invoices/i] },
  { role: 'A', pid: 'p7', expectSec: ['Administration', 'Always available'], mustNav: ['Approval inbox', 'Users & roles', 'Template library'] },
  { role: 'T', pid: 'p8', expectSec: [], mustNav: ['System health', 'Contexts & tenants', 'Audit & logs'] },
];

async function demoLogin(page, pid) {
  await page.goto(BASE + '/index.html');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await page.waitForSelector(`button.demo-acc[data-pid="${pid}"], details.auth-demo`, { timeout: 10000 });
  // open demo list if collapsed
  const summary = page.locator('details.auth-demo summary');
  if (await summary.count()) {
    const open = await page.locator('details.auth-demo[open]').count();
    if (!open) await summary.click();
  }
  await page.click(`button.demo-acc[data-pid="${pid}"]`);
  await page.waitForSelector('aside.side .side-nav, aside.side nav', { timeout: 10000 });
}

async function main() {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const page = await browser.newPage();
  const fails = [];
  const ok = [];

  for (const r of ROLES) {
    try {
      await demoLogin(page, r.pid);
      const secs = await page.locator('.navsec span').allTextContents();
      const navText = await page.locator('aside.side a.nav .t').allTextContents();
      const missingSec = (r.expectSec || []).filter((s) => !secs.includes(s));
      if (missingSec.length) fails.push(`${r.role}: missing sections ${missingSec.join(', ')} (got: ${secs.join(' | ') || '(none)'})`);
      else ok.push(`${r.role}: sections [${secs.join(' → ') || '—'}] · ${navText.length} items`);
      // Section headers must appear once each (no Work → Discover → Work)
      const dup = secs.filter((s, i) => secs.indexOf(s) !== i);
      if (dup.length) fails.push(`${r.role}: duplicated sections ${[...new Set(dup)].join(', ')} in [${secs.join(' → ')}]`);
      for (const ban of r.banSec || []) {
        if (secs.includes(ban)) fails.push(`${r.role}: must not show section “${ban}”`);
      }

      for (const must of r.mustNav || []) {
        if (!navText.includes(must)) fails.push(`${r.role}: nav missing “${must}” (got: ${navText.join(', ')})`);
      }
      for (const ban of r.banNav || []) {
        if (navText.some((t) => ban.test(t))) fails.push(`${r.role}: banned nav matched ${ban}`);
      }

      const journey = await page.locator('section.journey').count();
      if (!journey) fails.push(`${r.role}: role journey rail missing on home`);
      else {
        const jlabels = await page.locator('section.journey .jlabel').allTextContents();
        ok.push(`${r.role} journey: ${jlabels.map((x) => x.trim()).filter(Boolean).join(' → ')}`);
      }
      // JF-90: four labelled metric layers, no composite score, outcome indicators complete, pilot-learning label.
      if (r.role === 'A') {
        const pilot = 'Pilot learning, not impact proof';
        const homeTxt = await page.locator('main').innerText();
        if (!homeTxt.includes(pilot)) fails.push('A: home metrics card missing the pilot-learning label');
        const reg = await page.evaluate(() => ({
          live: metricRegistryProblems(),
          unlayered: S.metrics.filter((m) => !['workflow', 'evidence', 'outputs'].includes(m.layer)).map((m) => m.name),
          composite: metricRegistryProblems([{ name: 'Programme coherence', layer: 'workflow', def: 'Weighted blend of all metrics' }]).length,
          combined: metricRegistryProblems([{ name: 'Blend', layer: 'workflow', def: 'x', combines: ['m1', 'm7'] }]).length,
          derivedOutcome: metricRegistryProblems([{ name: 'Outcome from activity', layer: 'outcomes', def: 'x' }]).length,
          incomplete: outcomeMissing({ name: 'x', def: 'y' }).length,
        }));
        if (reg.live.length) fails.push('A: metric registry breaks the no-composite rule: ' + reg.live.join('; '));
        if (reg.unlayered.length) fails.push('A: metrics without a derived layer: ' + reg.unlayered.join(', '));
        if (!reg.composite || !reg.combined || !reg.derivedOutcome) fails.push('A: no-composite check did not reject a composite, combined or activity-derived outcome metric');
        if (reg.incomplete !== 7) fails.push('A: outcome completeness check expected 7 missing fields, got ' + reg.incomplete);
        await page.click('aside.side a.nav[data-r="metrics"]');
        await page.waitForSelector('.adm-report', { timeout: 5000 });
        const rep = await page.locator('main').innerText();
        const layers = ['1 · Workflow activity', '2 · Evidence confidence and review', '3 · Project outputs and visible wins', '4 · Real-world outcomes'];
        const miss = layers.filter((l) => !rep.includes(l));
        if (miss.length) fails.push('A: reports missing layers ' + miss.join(', '));
        if (!rep.includes(pilot)) fails.push('A: reports missing the pilot-learning label');
        if (/composite score:|coherence score:|impact score:/i.test(rep)) fails.push('A: reports show a composite score');
        // the outcome form refuses an indicator with missing fields
        const before = await page.evaluate(() => S.outcomes.length);
        await page.click('[data-a="ocNew"]');
        await page.click('form[data-f="oc"] button[type="submit"]');
        const errs = await page.locator('form[data-f="oc"] .emsg').count();
        const after = await page.evaluate(() => S.outcomes.length);
        if (errs < 9 || after !== before) fails.push(`A: outcome form accepted an incomplete indicator (errors ${errs}, saved ${after - before})`);
        else ok.push('A: four metric layers shown, pilot label present, no composite score, incomplete outcome refused');
      }
      if (r.role === 'S') {
        // Seat utilisation, approved initiatives, funder-safe reports and invoices are removed from the Sponsor home.
        const homeTxt = await page.locator('main').innerText();
        const gone = ['Seat utilisation', 'Approved initiatives', 'Funder-safe reports', 'Invoices and receipts'].filter((t) => homeTxt.includes(t));
        if (gone.length) fails.push('S: home still shows removed modules: ' + gone.join(', '));
        else ok.push('S: removed modules absent from sidebar and home');
      }
      if (r.role === 'P') {
        await page.click('aside.side a.nav[data-r="board"]');
        await page.waitForSelector('#board-feed', { timeout: 5000 });
        const board = await page.locator('main').innerText();
        if (/How items get onto this board|Sponsor’s name not shown/.test(board)) fails.push('P: Explore board still shows the removed guidance text');
        else ok.push('P: Explore board clean (no guidance rail, no sponsor-name note)');
      }
    } catch (e) {
      fails.push(`${r.role} (pid ${r.pid}): ${e.message}`);
    }
  }

  try {
    await stepTypesSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-25 step types and statuses: ' + e.message);
  }
  try {
    await introRoutesSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-44 introduction routes: ' + e.message);
  }
  try {
    await nextStepSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-27 deterministic next step: ' + e.message);
  }
  try {
    await priorEvidenceSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-26 prior evidence: ' + e.message);
  }
  try {
    await profileEvolutionSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-28 profile evolution: ' + e.message);
  }
  try {
    await spaceLinkSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-35 space links: ' + e.message);
  }
  try {
    await taskAcceptanceSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-48 task acceptance: ' + e.message);
  }
  try {
    await chatPromoteSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-54 chat attachment promotion: ' + e.message);
  }
  try {
    await evidenceDimsSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-55 evidence dimensions: ' + e.message);
  }
  try {
    await releaseGateSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-58 release gate: ' + e.message);
  }
  try {
    await releaseRecordSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-60 release record: ' + e.message);
  }
  try {
    await releaseAuthoritySmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-61 release authority: ' + e.message);
  }
  try {
    await protectedContentSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-62 protected content: ' + e.message);
  }
  try {
    await exportControlSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-63 export controls: ' + e.message);
  }
  try {
    await audienceSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-64 audiences: ' + e.message);
  }
  try {
    await correctionSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-91 correction propagation: ' + e.message);
  }
  try {
    await learningReuseSmoke(page, fails, ok);
  } catch (e) {
    fails.push('JF-92 learning reuse: ' + e.message);
  }

  await browser.close();
  console.log(ok.join('\n'));
  if (fails.length) {
    console.error('\nFAILS:\n' + fails.join('\n'));
    process.exit(1);
  }
  console.log('\nAll role sidebar smokes passed.');
}

// JF-25 (CAP-03 / CAP-20) acceptance matrix. Demo pathway pw5 (Daniel Kim, p9): 1 Orientation (Mandatory, Completed),
// 2 Facilitation fundamentals (Mandatory, prior-evidence eligible, Pending review), 3 AI support module (Optional,
// Skipped), 4 Safeguarding (Conditional on "work involves minors", Governance / Safety), 5 Facilitate one Circle
// (Mandatory, needs 1, 2 and 4, available from 15 Nov 2026, Reviewer checks it).
//   M1 Type is stored separately from status; status is always derived.
//   M2 Mandatory cannot be skipped.            M3 Optional may be skipped (and the skip undone).
//   M4 Governance / Safety cannot be skipped, and cannot be made Optional in the editor.
//   M5 Conditional applies only when its rule is true (unanswered → Blocked with the question; No → Not applicable).
//   M6 Blocked shows a reason and a next action, on screen.
//   M7 Skipped and replaced steps remain in history when a changed version replaces the pathway.
async function stepTypesSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-25: ' + m);
  await demoLogin(page, 'p9'); // fresh demo data; the participant

  let r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const runtime = Object.values(PW_S);
    return {
      types: p.steps.every((s) => PW_TYPES.includes(s.type)),
      noStoredStatus: p.steps.every((s) => !runtime.includes(s.type) && (!s.st || ['Skipped', 'Satisfied by prior evidence', 'Not applicable'].includes(s.st))),
      derived: p.steps.map((s, i) => pwStepState(p, i).st),
    };
  });
  chk(r.types && r.noStoredStatus && r.derived.every((x) => !!x), 'M1 step type is stored separately; status is derived (' + r.derived.join(' · ') + ')');

  r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const g = G.pwStepSet({ id: 'pw5', i: 4, v: 'skip' });
    A.pwStepSet({ id: 'pw5', i: 4, v: 'skip' });
    return { g, st: p.steps[4].st || '', btn: /data-v="skip"/.test(pwStepActs(p, 4)) || /data-v="skip"/.test(pwStepActs(p, 3)), optBtn: /data-v="undo"/.test(pwStepActs(p, 2)) };
  });
  chk(/only an open Optional step/.test(r.g) && !r.st && !r.btn && r.optBtn, 'M2 Mandatory (and Governance / Safety) step cannot be skipped: guard, action and no Skip button');

  r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const undo = G.pwStepSet({ id: 'pw5', i: 2, v: 'undo' });
    A.pwStepSet({ id: 'pw5', i: 2, v: 'undo' });
    const open = pwStepState(p, 2).st;
    const skip = G.pwStepSet({ id: 'pw5', i: 2, v: 'skip' });
    A.pwStepSet({ id: 'pw5', i: 2, v: 'skip' });
    return { undo, open, skip, st: pwStepState(p, 2).st, log: p.activity.some((a) => /Skipped optional step 3/.test(a.t)) && p.activity.some((a) => /Re-opened step 3/.test(a.t)) };
  });
  chk(r.undo === true && r.open !== 'Skipped – allowed' && r.skip === true && r.st === 'Skipped – allowed' && r.log, 'M3 Optional step may be skipped and re-opened; both are logged');

  r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const s = p.steps[3];
    const was = s.type;
    s.type = 'Optional'; // even if data were wrong, the guard refuses
    const g = G.pwStepSet({ id: 'pw5', i: 3, v: 'skip' });
    A.pwStepSet({ id: 'pw5', i: 3, v: 'skip' });
    const st = s.st || '';
    s.type = was;
    const d = { name: 'x', ...pwStepsToForm(pwStepsFromTpl(byId('templates', 't5'))) };
    d.s3ty = 'Optional';
    const valid = validate('tple', d, pwStepRules(d));
    const e = (UI.err.tple || {}).s3ty || '';
    clearF('tple');
    save();
    return { g, st, valid, e };
  });
  chk(/Governance \/ Safety/.test(r.g) && r.st === '' && !r.valid && /never be skipped/.test(r.e), 'M4 Governance / Safety step cannot be skipped, nor made Optional in the editor');

  r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const un = pwStepState(p, 3);
    A.pwFact({ id: 'pw5', i: 3, v: 'no' });
    const no = pwStepState(p, 3).st;
    const noReq = pwRequired(p, 3);
    A.pwFact({ id: 'pw5', i: 3, v: 'clear' });
    A.pwFact({ id: 'pw5', i: 3, v: 'yes' });
    const yes = pwStepState(p, 3).st;
    const yesReq = pwRequired(p, 3);
    A.pwFact({ id: 'pw5', i: 3, v: 'clear' });
    return { un, no, noReq, yes, yesReq, after: pwStepState(p, 3).st };
  });
  chk(
    r.un.st === 'Blocked' && /minors/.test(r.un.why) && r.no === 'Not applicable' && !r.noReq && r.yes !== 'Not applicable' && r.yesReq && r.after === 'Blocked',
    'M5 Conditional step applies only when its rule is true (unanswered Blocked → No Not applicable → Yes required)',
  );

  // The demo participant is held at the Agreement v3 re-acceptance gate, so check the step list the Pathway page renders.
  r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const x = pwStepState(p, 4);
    const el = document.createElement('div');
    el.innerHTML = pwStepsList(p, true);
    const ui = [...el.querySelectorAll('.pw-block')].map((n) => n.textContent).join('\n');
    return { st: x.st, why: x.why, next: x.next, ui };
  });
  chk(r.st === 'Blocked' && !!r.why && !!r.next && /Reason:/.test(r.ui) && /Next action:/.test(r.ui), 'M6 Blocked step shows reason and next action on screen');

  // M7: the recommending Facilitator proposes a materially changed version; the participant accepts it.
  await switchTo(page, 'p2');
  const nid = await page.evaluate(() => {
    const d = { id: 'pw5', why: 'Add a short reflection after the first session', ...pwStepsToForm(byId('pathways', 'pw5').steps) };
    d.s4r = 'Session recorded and a short reflection; a Reviewer checks it';
    F.pwnv(d);
    const n = S.pathways.find((x) => x.prev === 'pw5');
    return n && n.state === PW_REC ? n.id : '';
  });
  await switchTo(page, 'p9');
  r = await page.evaluate((id) => {
    A.pwAccept({ id });
    const o = byId('pathways', 'pw5');
    const n = byId('pathways', id);
    return {
      old: o.state,
      st: o.steps.map((s, i) => pwStepState(o, i).st),
      why: pwStepState(o, 1).why,
      kept: o.steps[0].done && o.steps[2].st === 'Skipped',
      log: o.activity.some((a) => /replaced step 2 .*Pending review/.test(a.t)),
      listed: S.pathways.filter((x) => x.pid === 'p9').map((x) => x.id).includes('pw5'),
      cur: n.state,
      carried: pwStepState(n, 0).st === 'Completed' && pwStepState(n, 2).st === 'Skipped – allowed',
    };
  }, nid);
  chk(
    !!nid &&
      r.old === 'Superseded' &&
      r.st.join('|') === 'Completed|Replaced|Skipped – allowed|Replaced|Replaced' &&
      /continues as step 2/.test(r.why) &&
      r.kept &&
      r.log &&
      r.listed &&
      r.cur === 'Current' &&
      r.carried,
    'M7 skipped and replaced steps remain in history (' + (r.st || []).join(' · ') + ')',
  );
}

// JF-44 (CAP-01 / CAP-05 / CAP-12) P0 acceptance: no contact details before both parties consent, on either route.
//   A1 Route A: approval needs the steward's relevance and mandate checks (recorded).
//   A2 Route A: before both consent neither party sees the other's email; after both consent, name + email only.
//   B1 "Same approved programme" is no longer an authority basis.
//   B2 Route B, all five checks pass (Facilitator → Mentor who share a Rope Team): invitation sent, no contact shown.
//   B3 Invitation rights: a participant who leads nothing has none.
//   B4 Route B, a check fails (mentor → participant whose participation is paused): a Match Brief is created for the
//      steward, the participant is not contacted, no direct invitation exists.
//   B5 Restrictions: an open concern between the two, or an earlier decline, stops a direct invitation; a concern
//      raised after the invitation stops its acceptance.
async function introRoutesSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-44: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data; Dr Asha Rao, Facilitator and steward of mb1

  // A1: a new brief (Ana's interest in the GIS card); approval is refused until both checks are confirmed.
  let r = await page.evaluate(() => {
    const m = makeBrief('p10', 'p4', byId('cards', 'oc2'), 'Expression of interest');
    m.blockers = []; // the checks under test, not consent blockers
    m.steward = 'p2';
    const before = G.mbState({ id: m.id, v: 'Awaiting consent' }) === true;
    A.mbState({ id: m.id, v: 'Awaiting consent' });
    const refused = m.status === 'In steward review';
    const v1 = validate('mbap', { id: m.id }, { rel: [['req', 'x']], man: [['req', 'x']] });
    clearF('mbap');
    F.mbap({ id: m.id, rel: 'yes', man: 'yes' });
    return { before, refused, v1, st: m.status, checks: m.stewardChecks, id: m.id };
  });
  chk(r.before && r.refused && !r.v1 && r.st === 'Awaiting consent' && r.checks && r.checks.relevance && r.checks.mandate && r.checks.by === 'p2', 'A1 Route A approval needs the steward’s relevance and mandate checks, recorded with who and when');

  // A2: the brief just approved (Ana ↔ Leah). Leah views it before any consent, after her own, and after both.
  const mbId = r.id;
  await switchTo(page, 'p4');
  await page.evaluate((id) => go('match', { id }), mbId);
  await page.waitForSelector('main h1');
  let txt = await page.locator('main').innerText();
  const mary = await page.evaluate(() => P('p10').email); // the other party (Ana)
  const leah = await page.evaluate(() => P('p4').email);
  const noneBefore = !txt.includes(mary);
  await page.evaluate((id) => A.mbConsent({ id, v: 'Consented' }), mbId);
  await page.evaluate((id) => go('match', { id }), mbId);
  txt = await page.locator('main').innerText();
  const noneAfterOne = !txt.includes(mary);
  await signInAs(page, 'p10');
  await page.evaluate((id) => A.mbConsent({ id, v: 'Consented' }), mbId);
  await switchTo(page, 'p4');
  await page.evaluate((id) => go('match', { id }), mbId);
  await page.waitForSelector('main h1');
  txt = await page.locator('main').innerText();
  chk(noneBefore && noneAfterOne && txt.includes(mary) && txt.includes(leah) && /name and email address only/.test(txt), 'A2 no email before both consent (not even after one); afterwards name and email only');

  // B1–B3
  await switchTo(page, 'p2');
  r = await page.evaluate(() => ({
    noProg: !rbSources().some(([k]) => k === 'programme') && rbAuthority('programme', 'p2', 'p3', 'c1') === null,
    pass: rbChecks('p2', 'p3', 'c1', 'space', null, byId('cards', 'oc2')),
    noRight: rbInviteRight('p9', 'c1'),
  }));
  chk(r.noProg, 'B1 “same approved programme” is no longer an authority basis');
  chk(r.pass.length === 5 && r.pass.every((x) => x.ok) && r.pass.map((x) => x.l).join('|') === 'Valid context|Role or mandate|Invitation rights|Other-party consent|No restriction', 'B2 five checks in order, all passing for Facilitator → Mentor who share a Rope Team');
  chk(r.noRight === '', 'B3 a participant who leads nothing has no invitation rights');
  r = await page.evaluate(() => {
    const cd = byId('cards', 'oc2');
    const n = (cd.proposals || []).length;
    F.rb({ id: 'oc2', pid: 'p3', auth: 'space' });
    const pp = cd.proposals[n];
    return { pp: pp && pp.status, checks: pp && pp.checks.every((x) => x.ok), id: pp && pp.id };
  });
  const ppId = r.id;
  await switchTo(page, 'p3');
  await page.evaluate(() => go('card', { id: 'oc2' }));
  await page.waitForSelector('main h1');
  txt = await page.locator('main').innerText();
  const asha = await page.evaluate(() => P('p2').email);
  chk(r.pp === 'Awaiting consent' && r.checks && /Direct collaboration \(Route B\)/.test(txt) && !txt.includes(asha), 'B2 direct invitation sent; the invited mentor sees the record but no contact details');

  // B5 (acceptance re-check): a concern raised after the invitation stops its acceptance, without naming it to the
  // invited person; closing it allows acceptance.
  r = await page.evaluate((id) => {
    S.incidents.push({ id: 'inJF44', by: 'p2', about: 'p3', ctx: 'c1', where: 'x', kind: 'Conduct concern', desc: 'x', state: 'Reported', timeline: [] });
    const g1 = G.rbDecide({ c: 'oc2', id, v: 'Accepted' });
    byId('incidents', 'inJF44').state = 'Closed';
    const g2 = G.rbDecide({ c: 'oc2', id, v: 'Accepted' });
    return { g1, g2 };
  }, ppId);
  chk(/restriction now applies/.test(r.g1) && !/concern/i.test(r.g1) && r.g2 === true, 'B5 a concern raised after the invitation stops its acceptance (the reason is not shown to the invited person); once closed, it can be accepted');

  // B4: the mentor invites Mary (shared Rope Team) while her participation is paused → Match Brief, Mary not contacted.
  r = await page.evaluate(() => {
    const cd = byId('cards', 'oc2');
    const n = (cd.proposals || []).length;
    const nb = S.matches.length;
    const nn = S.notifs.filter((x) => x.to === 'p1' || x.pid === 'p1').length;
    F.rb({ id: 'oc2', pid: 'p1', auth: 'space' });
    const m = S.matches[nb];
    return {
      direct: (cd.proposals || []).length - n,
      brief: m && m.a === 'p3' && m.b === 'p1' && m.status === 'In steward review',
      why: m && m.directFail && m.directFail.checks.filter((x) => !x.ok).map((x) => x.l + ': ' + x.why).join('; '),
      notifiedMary: S.notifs.filter((x) => x.to === 'p1' || x.pid === 'p1').length - nn,
      hash: UI.route || location.hash,
    };
  });
  chk(r.direct === 0 && r.brief && /No restriction: .*paused/.test(r.why) && r.notifiedMary === 0, 'B4 a failed check creates a Match Brief for the steward; no direct invitation, the participant is not contacted (' + r.why + ')');

  // B6: the restriction reason is private. The steward sees it on the brief; the inviter (a party) sees only the
  // failed check's name, even once the brief is approved and visible to them.
  const fbId = await page.evaluate(() => {
    const m = S.matches.slice(-1)[0];
    m.steward = 'p2';
    m.blockers = [];
    save();
    return m.id;
  });
  await switchTo(page, 'p2');
  await page.evaluate((id) => go('match', { id }), fbId);
  await page.waitForSelector('main h1');
  const stewardTxt = await page.locator('main').innerText();
  await page.evaluate((id) => F.mbap({ id, rel: 'yes', man: 'yes' }), fbId);
  await switchTo(page, 'p3');
  await page.evaluate((id) => go('match', { id }), fbId);
  await page.waitForSelector('main h1');
  const partyTxt = await page.locator('main').innerText();
  chk(/paused/.test(stewardTxt) && /No restriction/.test(partyTxt) && !/paused/.test(partyTxt), 'B6 restriction reasons are shown to the steward only; the inviting party sees just “No restriction”');

  // B5: an open concern between them, and an earlier decline, each stop a new direct invitation.
  r = await page.evaluate(() => {
    const cd = byId('cards', 'oc2');
    S.incidents.push({ id: 'inJF44b', by: 'p2', about: 'p3', ctx: 'c1', where: 'x', kind: 'Conduct concern', desc: 'x', state: 'Under review', timeline: [] });
    const a = rbChecks('p2', 'p3', 'c1', 'space', null, cd).find((x) => x.k === 'res');
    byId('incidents', 'inJF44b').state = 'Closed';
    cd.proposals.push({ id: 'ppJF44', from: 'p2', to: 'p3', ctx: 'c1', status: 'Declined' });
    const b = rbChecks('p2', 'p3', 'c1', 'space', null, cd).find((x) => x.k === 'res');
    cd.proposals = cd.proposals.filter((x) => x.id !== 'ppJF44');
    return { a: !a.ok && a.why, b: !b.ok && b.why };
  });
  chk(/open concern/.test(r.a) && /already declined/.test(r.b), 'B5 an open concern between them, or an earlier decline, stops a direct invitation');
}

// JF-27 (CAP-03 / CAP-20): the participant's Next Action is chosen by a fixed rule chain, never by AI.
//   N1 Tier order on the demo data: safety / blocker → earliest due task → pending decision → pathway step → optional.
//   N2 Tie rule: earliest due → earliest created/assigned → lowest ID; an undated task comes after every dated one.
//   N3 With AI disabled (provider off and AI permission declined), Step 1 completed on the Pathway page →
//      My PHOENIX shows Step 2 as the Next Action, with no AI call and no network request.
async function nextStepSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-27: ' + m);
  await demoLogin(page, 'p1'); // Mary Ellis, fresh demo data

  let r = await page.evaluate(() => {
    const c = naCandidates('p1');
    const before = { tiers: c.map((x) => x.tier), first: nextAction()[0], rule: naParticipant('p1').rule };
    // A step blocked by its condition question AND earlier steps is not a Tier 1 item; once the earlier steps are
    // done, the question is the only blocker and becomes the Next Action (Tier 1).
    const p = S.pathways.find((x) => x.pid === 'p1' && x.state === 'Current');
    const q = p.steps.findIndex((s) => s.type === 'Conditional' && s.when === 'ask');
    const saved = JSON.stringify(p.steps);
    p.steps.forEach((s, i) => i !== q && !pwClosed(s) && Object.assign(s, { done: true, doneBy: 'p1', doneAt: now() }));
    const after = { tiers: naCandidates('p1').map((x) => x.tier), first: nextAction()[0], rule: naParticipant('p1').rule, only: pwStepState(p, q).all.map((b) => b.code).join() };
    p.steps = JSON.parse(saved);
    return { before, after };
  });
  const sorted = (a) => a.every((t, i) => !i || a[i - 1] <= t);
  chk(
    sorted(r.before.tiers) && [2, 3, 4, 5].every((t) => r.before.tiers.includes(t)) && !r.before.tiers.includes(1) && r.before.rule === 'Earliest due required task' &&
      sorted(r.after.tiers) && r.after.tiers[0] === 1 && r.after.only === 'cond' && r.after.rule === 'Safety / blocker' && /Answer a question/.test(r.after.first),
    'N1 tier order safety/blocker → due task → decision → pathway step → optional (' + r.after.tiers.join(' ') + '; before prerequisites: ' + r.before.tiers.join(' ') + ')',
  );

  r = await page.evaluate(() => {
    const { x } = myTasks('p1')[0];
    const base = { owner: 'p1', status: 'To do', prio: 'Low', desc: '', by: 'p10' };
    const mk = (id, due, at, t) => ({ ...base, id, key: 900, t, due, log: [{ at, by: 'p10', t: 'Created' }] });
    const before = x.tasks.slice();
    // all four share an early due date except the undated one; times and IDs decide the rest
    x.tasks.push(mk('tkZ9', '2026-01-01', '2026-01-01T08:00', 'Tie A earliest time'), mk('tkZ1', '2026-01-01', '2026-01-01T09:00', 'Tie B later time, lower ID'), mk('tkZ5', '2026-01-01', '2026-01-01T09:00', 'Tie C same time, higher ID'), mk('tkZ0', '', '2025-01-01T08:00', 'Undated'));
    const t2 = naCandidates('p1').filter((c) => c.tier === 2).map((c) => c.id);
    x.tasks = before;
    return t2;
  });
  const iA = r.indexOf('tkZ9'), iB = r.indexOf('tkZ1'), iC = r.indexOf('tkZ5'), iU = r.indexOf('tkZ0');
  chk(iA === 0 && iB === 1 && iC === 2 && iU === r.length - 1, 'N2 tie rule: due date → created time → record ID; undated last (' + r.join(' ') + ')');

  // N3: a clean, accepted pathway (template “Climate project foundations”: step 2 needs step 1); AI disabled.
  r = await page.evaluate(() => {
    const pid = 'p1';
    window.__ai = 0;
    window.__net = 0;
    const ac = adapterCall;
    adapterCall = (id, o) => (id === 'ai' && window.__ai++, ac(id, o));
    const fe = window.fetch;
    window.fetch = (...a) => (window.__net++, fe(...a));
    adapter('ai').status = 'Unavailable';
    S.settings.aiAvailable = false;
    S.consents[pid] = S.consents[pid] || { history: [] };
    S.consents[pid].ai = 'Declined';
    // keep only the scenario: no other higher-tier items for Mary
    S.pathways.filter((p) => p.pid === pid).forEach((p) => (p.state = 'Declined'));
    S.matches = S.matches.filter((m) => m.a !== pid && m.b !== pid);
    S.releases = [];
    S.candidates = S.candidates.filter((c) => c.pid !== pid);
    S.rooms.forEach((x) => (x.tasks || []).forEach((k) => k.owner === pid && (k.status = 'Done')));
    S.circles.forEach((c) => (c.polls || []).forEach((p) => (p.status = 'Closed')));
    S.ropes.forEach((rt) => (rt.reviews || []).forEach((v) => v.by === pid && (v.status = 'Addressed')));
    S.projects.forEach((p) => p.owner === pid && p.status === 'Clarification requested' && (p.status = 'Submitted'));
    S.projects.forEach((p) => isSpP(p) && spSide(p) && (p.sponsor = null)); // no sponsor-project decisions (Tier 3)
    const left = naCandidates(pid).filter((c) => c.tier < 4).map((c) => c.act[0]);
    if (left.length) throw new Error('N3 setup left higher-tier items: ' + left.join('; '));
    const tpl = byId('templates', 't1');
    S.pathways.push({ id: 'pwJF27', pid, ctx: ctxId(), name: tpl.name, tpl: 't1', tplVer: 1, ver: 1, mode: '1 · Pre-approved template', state: 'Current', by: 'p2', byRole: 'Facilitator', proposedAt: now(), acceptedAt: now(), acceptedBy: pid, facts: {}, steps: pwStepsFromTpl(tpl), activity: [] });
    save();
    return { ai: purposeOn('ai', pid) || adapterUp('ai'), first: nextAction()[0] };
  });
  chk(r.ai === false && r.first === 'Complete step 1 of your pathway', 'N3 setup: AI disabled; Next Action is step 1');
  // Mary's demo account is held at the Agreement v3 re-acceptance gate: she accepts it first, as a participant would.
  await page.evaluate(() => go('pathway'));
  if (await page.locator('form[data-f="agr"]').count()) {
    await page.check('form[data-f="agr"] input[name="a1"]');
    await page.click('form[data-f="agr"] button[type="submit"]');
    await page.evaluate(() => go('pathway'));
  }
  await page.click('button[data-a="pwStep"][data-id="pwJF27"][data-i="0"]');
  await page.waitForSelector('form[data-f="pws"]');
  await page.fill('form[data-f="pws"] textarea[name="note"]', 'Joined the Ward 7 Circle.');
  await page.click('form[data-f="pws"] button[type="submit"]');
  await page.evaluate(() => go('home'));
  await page.waitForSelector('#hm-next-t');
  r = await page.evaluate(() => ({
    done: !!byId('pathways', 'pwJF27').steps[0].done,
    st2: pwStepState(byId('pathways', 'pwJF27'), 1).st,
    title: document.querySelector('#hm-next-t').textContent,
    body: document.querySelector('.hm-next').textContent,
    rule: naParticipant('p1').rule,
    ai: window.__ai,
    net: window.__net,
  }));
  chk(
    r.done && r.st2 === 'Available' && r.title === 'Complete step 2 of your pathway' && r.body.includes('Define and submit a project') && r.rule === 'Accepted pathway step' && r.ai === 0 && r.net === 0,
    `N3 step 1 complete → My PHOENIX shows step 2 with AI disabled (AI calls ${r.ai}, network ${r.net})`,
  );
}

// JF-26 (CAP-03 / CAP-08): prior approved evidence satisfies a step only where the template permits it and a Reviewer
// validates source, relevance, status and permissions. It never satisfies a Governance / Safety prerequisite, and
// unapproved evidence is refused. Tests one permitted reuse and the refused bypasses.
async function switchTo(page, pid) {
  await page.evaluate(() => {
    S.session = null;
    save();
  });
  await page.reload();
  const summary = page.locator('details.auth-demo summary');
  if ((await summary.count()) && !(await page.locator('details.auth-demo[open]').count())) await summary.click();
  await page.click(`button.demo-acc[data-pid="${pid}"]`);
  await page.waitForSelector('aside.side', { timeout: 10000 });
}
async function priorEvidenceSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-26: ' + m);
  await demoLogin(page, 'p2'); // Facilitator with the Reviewer bundle, fresh demo data

  // Permitted reuse: the 2025 certificate (ev6) for "Facilitation fundamentals" (pw5 step 2), through the Reviewer form.
  await page.evaluate(() => go('pathway'));
  await page.click('button[data-a="pwStepRev"][data-id="pw5"][data-i="1"][data-v="ok"]');
  await page.waitForSelector('form[data-f="pwpv"]', { timeout: 5000 });
  const form = await page.locator('form[data-f="pwpv"]').innerText();
  chk(['Source', 'Relevance', 'Status', 'Permissions'].every((x) => form.includes(x)), 'Reviewer form shows source, relevance, status and permissions');
  await page.click('form[data-f="pwpv"] button[type="submit"]');
  const errs = await page.locator('form[data-f="pwpv"] .emsg').count();
  let s = await page.evaluate(() => byId('pathways', 'pw5').steps[1]);
  chk(errs === 4 && s.pend && !s.st, 'approval without the four checks is refused');
  for (const k of ['vsrc', 'vrel', 'vst', 'vperm']) await page.check(`form[data-f="pwpv"] input[name="${k}"]`);
  await page.click('form[data-f="pwpv"] button[type="submit"]');
  s = await page.evaluate(() => byId('pathways', 'pw5').steps[1]);
  chk(s.st === 'Satisfied by prior evidence' && s.priorEv === 'ev6' && s.priorOk === 'p2' && !!s.priorChecks, 'permitted reuse: certificate satisfies “Facilitation fundamentals” after validation');

  // Refused bypass: prior evidence on the Safeguarding step (pw5 step 4), by every route, even if prior were set on it.
  let r = await page.evaluate(() => {
    const p = byId('pathways', 'pw5');
    const st = p.steps[3];
    const before = JSON.stringify(st);
    const out = { gov: !!st.gov, apply: G.pwPrior({ id: 'pw5', i: 3 }) };
    F.pwpe({ id: 'pw5', i: '3', ev: 'ev6', why: 'Certificate covers it', vsrc: 'yes', vrel: 'yes', vst: 'yes', vperm: 'yes' });
    st.prior = true;
    out.withPrior = [G.pwPrior({ id: 'pw5', i: 3 }), G.pwUseEv({ id: 'pw5', i: 3 }), pwApplyPrior(p, 3, byId('evidence', 'ev6'), 'p2', 'p2', 'x')];
    delete st.prior;
    st.pend = { kind: 'prior', ev: 'ev6', by: 'p9', at: now(), why: 'x' };
    out.pending = [G.pwStepRev({ id: 'pw5', i: 3, v: 'ok' }), G.pwpv({ id: 'pw5', i: 3 })];
    out.canReturn = G.pwStepRev({ id: 'pw5', i: 3, v: 'return' });
    delete st.pend;
    out.unchanged = before === JSON.stringify(st);
    return out;
  });
  const gov = (x) => /Governance \/ Safety/.test(String(x));
  chk(r.gov && gov(r.apply) && r.withPrior.every(gov) && r.pending.every(gov) && r.canReturn === true && r.unchanged, 'refused bypass: prior evidence never satisfies the Safeguarding step');

  // Refused unapproved evidence: Reviewer approval and direct apply.
  r = await page.evaluate(() => {
    const st = byId('pathways', 'pw5').steps[1];
    ['st', 'priorEv', 'priorBy', 'priorOk', 'priorAt', 'priorWhy', 'priorChecks'].forEach((k) => delete st[k]);
    const ev = byId('evidence', 'ev6');
    st.pend = { kind: 'prior', ev: 'ev6', by: 'p9', at: now(), why: 'x' };
    ev.review = 'Needs Revision';
    const a = G.pwpv({ id: 'pw5', i: 1 });
    ev.review = 'Approved';
    ev.lifecycle = 'Withdrawn';
    const b = G.pwpv({ id: 'pw5', i: 1 });
    ev.lifecycle = 'Active';
    delete st.pend;
    ev.review = 'Submitted';
    F.pwpe({ id: 'pw5', i: '1', ev: 'ev6', why: 'Certificate covers it', vsrc: 'yes', vrel: 'yes', vst: 'yes', vperm: 'yes' });
    const c = st.st || (st.pend ? 'pending' : '');
    ev.review = 'Approved';
    save();
    return { a, b, c };
  });
  chk(/not approved/.test(r.a) && /withdrawn/.test(r.b) && !r.c, 'unapproved or withdrawn evidence is refused by the Reviewer routes');

  // Mentor links approved evidence where the template allows; refused elsewhere; participant cannot accept it once unapproved.
  await switchTo(page, 'p3');
  r = await page.evaluate(() => [G.pwPrior({ id: 'pw5', i: 1 }), G.pwPrior({ id: 'pw5', i: 0 }), G.pwPrior({ id: 'pw5', i: 3 })]);
  chk(r[0] === true && /does not permit/.test(r[1]) && gov(r[2]), 'mentor links evidence only where the template permits it, never on Safeguarding');
  await page.evaluate(() => F.pwpe({ id: 'pw5', i: '1', ev: 'ev6', why: 'Your 2025 certificate covers it' }));
  await page.evaluate(() => {
    byId('evidence', 'ev6').review = 'Rejected';
    save();
  });
  await switchTo(page, 'p9');
  r = await page.evaluate(() => {
    const g = G.pwPriorDecide({ id: 'pw5', i: 1, v: 'accept' });
    A.pwPriorDecide({ id: 'pw5', i: 1, v: 'accept' });
    const st = byId('pathways', 'pw5').steps[1];
    return { g, moved: !!st.pend || !!st.st, decline: G.pwPriorDecide({ id: 'pw5', i: 1, v: 'decline' }) };
  });
  chk(/not approved/.test(r.g) && !r.moved && r.decline === true, 'participant cannot accept a suggestion whose evidence is no longer approved');

  // Template author cannot permit prior evidence on a Governance / Safety step.
  await switchTo(page, 'p7');
  r = await page.evaluate(() => {
    const d = { name: 'x', ...pwStepsToForm(pwStepsFromTpl(byId('templates', 't5'))) };
    d.s3pe = 'yes';
    const valid = validate('tple', d, pwStepRules(d));
    const e = (UI.err.tple || {}).s3pe || '';
    clearF('tple');
    return { valid, e, marked: d.s3gv === 'yes' };
  });
  chk(r.marked && !r.valid && gov(r.e), 'template editor refuses prior evidence on a Governance / Safety step');
}

// JF-28 (CAP-03 / CAP-09): a profile change is a candidate. Each shows source, rationale, field, proposed text,
// visibility and uncertainty; the participant accepts, edits or rejects; original, edit and final version are kept;
// rejection leaves evidence unchanged and records no score. Example: a Harvest suggests facilitation.
async function profileEvolutionSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-28: ' + m);
  await demoLogin(page, 'p1'); // fresh demo data
  await page.evaluate(() => go('profile', { tab: 'cand' }));
  await page.waitForSelector('button[data-a="candDlg"][data-id="cd3"]', { timeout: 5000 });
  let txt = await page.locator('main').innerText();
  chk(['Source:', 'Rationale:', 'Uncertainty:', 'Visibility if accepted:'].every((x) => txt.includes(x)), 'each candidate shows source, rationale, uncertainty and visibility');

  // Edit, then accept
  await page.click('button[data-a="candDlg"][data-id="cd3"][data-edit="1"]');
  await page.waitForSelector('form[data-f="ce"]');
  await page.fill('form[data-f="ce"] [name="value"]', 'Stakeholder mapping with residents');
  await page.click('form[data-f="ce"] button[type="submit"]');
  let r = await page.evaluate(() => {
    const c = byId('candidates', 'cd3');
    return { proposed: c.proposed, edited: c.edited, final: c.final, out: candOutcome(c) };
  });
  chk(r.proposed === 'Stakeholder mapping' && r.edited === 'Stakeholder mapping with residents' && r.final === r.edited && r.out === 'Accepted with edits', 'original proposal, participant edit and final version kept; “Accepted with edits”');

  // Reject: evidence unchanged, no claim, no score
  const before = await page.evaluate(() => ({ ev: JSON.stringify(byId('evidence', 'ev1')), keys: JSON.stringify(Object.keys(S)) }));
  await page.click('button[data-a="cand"][data-id="cd1"][data-v="Rejected"]');
  r = await page.evaluate(() => ({ st: byId('candidates', 'cd1').status, ev: JSON.stringify(byId('evidence', 'ev1')), keys: JSON.stringify(Object.keys(S)), claim: S.claims.some((c) => c.from === 'cd1') }));
  chk(r.st === 'Rejected' && r.ev === before.ev && r.keys === before.keys && !r.claim && !/score/i.test(r.keys), 'rejection leaves the profile and evidence unchanged and records no score');

  // Harvest suggests facilitation; the participant edits and accepts, or rejects
  r = await page.evaluate(() => {
    const room = S.rooms.find((x) => memberOf(x, 'p1'));
    const hv = { id: 'hvSmoke', subject: 'p1', scope: room ? room.id : null, scopeName: 'Smoke Harvest', state: 'Approved', ai: false, at: now(), sections: { skillsDem: 'Facilitation', interests: 'Community energy cooperatives', what: 'x', test: '' } };
    S.harvests.push(hv);
    const list = evoGenerate(hv);
    const sk = list.find((s) => s.field === 'Skills');
    const it = list.find((s) => s.field === 'Interests');
    const ev = JSON.stringify(S.evidence);
    UI.form.evoe = {};
    F.evoe({ id: sk.id, value: 'Facilitating small community workshops', aud: 'Only me' });
    A.evoDecide({ id: it.id, v: 'Rejected' });
    return { sk: { proposed: sk.proposed, edit: sk.edit, final: sk.final, lab: evoLab(sk), unc: sk.unc, reason: sk.reason }, rej: it.status, evSame: ev === JSON.stringify(S.evidence) };
  });
  chk(r.sk.proposed === 'Facilitation' && r.sk.unc && r.sk.reason && r.sk.edit === 'Facilitating small community workshops' && r.sk.final === r.sk.edit && r.sk.lab === 'Accepted with edits', 'Harvest suggestion keeps proposal, edit and final version, with rationale and uncertainty');
  chk(r.rej === 'Rejected' && r.evSame, 'rejecting a Harvest suggestion leaves evidence unchanged');
}

// JF-35 (CAP-02 / CAP-04 / CAP-13): a SpaceLink records source/destination, relationship, purpose, initiator,
// approving authority and decision, date, visibility, cycle and record references, and shares approved metadata by
// reference only. Example: an Action Room shares a released failure summary with a Circle; its evidence stays put.
async function signInAs(page, pid) {
  await page.goto(BASE + '/index.html');
  await page.evaluate(() => {
    // S is a script-level const, not a window property
    if (typeof S !== 'undefined' && S.session) {
      S.session = null;
      save();
    }
  });
  await page.reload();
  await page.waitForSelector('details.auth-demo, button.demo-acc', { timeout: 10000 });
  await page.evaluate((p) => startSession(P(p)), pid);
  await page.evaluate(() => {
    const st = agrState(asg());
    if (st && st.st !== AGR_OK) F.agr({ mode: 'update', g: st.g.id, a1: 'yes', a2: 'yes' });
  });
}
async function spaceLinkSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-35: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p10'); // lead of Action Room ar1
  await page.evaluate(() => {
    const base = { tpl: 2, scope: 'ar1', subject: 'p10', ai: false, ver: 1, by: 'p10', at: today(), contrib: [], dissent: [], approvedBy: 'p2', cycle: 1 };
    S.harvests.push({ ...base, id: 'hvSmokeF', scopeName: 'Ward 3 canopy — cycle 1 lessons', state: 'Released', cleared: [{ aud: 'Organisation report', at: today() }], sections: { negative: 'Survey forms were too long; residents stopped halfway.' } });
    S.harvests.push({ ...base, id: 'hvSmokeD', scopeName: 'Draft harvest', state: 'Draft', cleared: [], sections: { negative: 'draft only' } });
    save();
  });
  await page.evaluate(() => go('room', { id: 'ar1' }));
  await page.click('button[data-a="linkExisting"][data-id="ar1"]');
  await page.waitForSelector('form[data-f="lkx"]');
  const form = await page.locator('form[data-f="lkx"]').innerText();
  chk(['Approving authority', 'Purpose', 'Authorising decision', 'Visibility', 'Share records by reference'].every((x) => form.includes(x)) && !form.includes('Draft harvest'), 'link form records authority, purpose, decision, visibility and offers only approved/released Harvests');
  const before = await page.evaluate(() => JSON.stringify([byId('circles', 'ci1').members, byId('circles', 'ci1').docs, S.evidence, S.harvests.length]));
  await page.selectOption('form[data-f="lkx"] [name="to"]', 'ci1');
  await page.fill('form[data-f="lkx"] [name="purpose"]', 'Carry cycle 1 lessons into the Circle');
  await page.fill('form[data-f="lkx"] [name="decision"]', 'Room decision 14 Nov');
  await page.selectOption('form[data-f="lkx"] [name="vis"]', 'dest');
  await page.check('form[data-f="lkx"] [name="r_hvSmokeF"]');
  await page.click('form[data-f="lkx"] button[type="submit"]');
  const r = await page.evaluate(() => {
    const l = allLinks().find((x) => x.source_id === 'ar1' && x.target_id === 'ci1');
    return l && { l, refused: (() => { const n = allLinks().length; F.lkx({ k: 'rooms', id: 'ar1', to: 'ci1', type: 'related-to', purpose: 'p', decision: 'd', r_hvSmokeD: 'yes' }); return allLinks().length === n; })() };
  });
  const l = r && r.l;
  chk(l && l.target_type === 'circles' && l.link_type === 'related-to' && l.purpose && l.created_by === 'p10' && l.created_at && l.authority.by === 'p10' && /lead/i.test(l.authority.as) && l.decision === 'Room decision 14 Nov' && l.vis === 'dest' && l.cycle === 1 && l.refs.length === 1 && l.refs[0].id === 'hvSmokeF', 'SpaceLink stores every required field and the record reference');
  chk(r && r.refused, 'a draft Harvest cannot be referenced');
  const after = await page.evaluate(() => JSON.stringify([byId('circles', 'ci1').members, byId('circles', 'ci1').docs, S.evidence, S.harvests.length]));
  chk(before === after, 'reference only: no members, documents, evidence or Harvests copied');
  await signInAs(page, 'p9'); // Circle member outside the Action Room
  await page.evaluate(() => go('circle', { id: 'ci1', tab: 'about' }));
  await page.waitForSelector('main');
  const txt = await page.locator('main').innerText();
  const can = await page.evaluate(() => memberOf(byId('rooms', 'ar1')));
  chk(txt.includes('Shared with this space by reference') && txt.includes('Survey forms were too long') && !txt.includes('draft only') && !can, 'destination member sees approved metadata and the failure summary; the Harvest and its evidence stay in the room');
}

// JF-48 (CAP-07 / CAP-20): an assignment is an offer, not consent. Assigned → Accepted → In progress → Completed;
// alternative Declined → Reassigned / Cancelled. Self-assignment only where the project lead enables it, and it records
// explicit acceptance. Neither an admin nor AI moves a task to In progress for an unwilling assignee.
// Example: a mentor declines a task; the Lead sees a reassign action.
async function taskAcceptanceSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-48: ' + m);
  const task = (id) => page.evaluate((i) => JSON.parse(JSON.stringify(byId('rooms', 'ar1').tasks.find((t) => t.id === i || t.t === i) || null)), id);
  await demoLogin(page, 'p2'); // fresh demo data
  await page.evaluate(() => {
    byId('rooms', 'ar1').members.push({ pid: 'p3', role: 'Mentor', status: 'Active' }); // a mentor on the team
    save();
  });
  await signInAs(page, 'p10'); // project owner of ar1

  // Assigned: the lead cannot start a task the assignee has not accepted (tk3, Leah Park, awaiting acceptance).
  let r = await page.evaluate(() => {
    const x = byId('rooms', 'ar1');
    const k = x.tasks.find((t) => t.id === 'tk3');
    A.taskMove({ r: 'ar1', id: 'tk3', v: 'In progress' });
    return { g: G.taskMove({ r: 'ar1', id: 'tk3', v: 'In progress' }), st: k.status, targets: taskTargets(x, k) };
  });
  chk(r.g !== true && r.st === 'To do' && !r.targets.length, 'a task awaiting acceptance cannot be moved to In progress by the lead');

  // Created from the In progress column for someone else: held in To do until they accept.
  await page.evaluate(() => F.ri({ r: 'ar1', k: 'tasks', st: 'In progress', t: 'Mentor review of survey method', owner: 'p3', due: '2099-01-01', prio: 'Medium', req: 'yes' }));
  let k = await task('Mentor review of survey method');
  chk(k && k.status === 'To do' && k.acc === 'Pending', 'a task created in In progress for another person waits in To do as Assigned');

  // Lead self-assignment always allowed, but only with explicit acceptance.
  await page.evaluate(() => F.ri({ r: 'ar1', k: 'tasks', t: 'Lead own task', owner: 'p10', due: '2099-01-01', prio: 'Low' }));
  const noTick = await task('Lead own task');
  await page.evaluate(() => F.ri({ r: 'ar1', k: 'tasks', t: 'Lead own task', owner: 'p10', due: '2099-01-01', prio: 'Low', selfok: 'yes' }));
  k = await task('Lead own task');
  chk(!noTick && k && k.acc === 'Accepted' && k.self && k.accBy === 'p10' && k.log.some((l) => /self-assignment/.test(l.t)), 'self-assignment records explicit acceptance (refused without it)');

  // An admin cannot move the unaccepted task either.
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const id = byId('rooms', 'ar1').tasks.find((t) => t.t === 'Mentor review of survey method').id;
    return { g: G.taskMove({ r: 'ar1', id, v: 'In progress' }), acc: G.taskAccept({ r: 'ar1', id, v: 'Accepted' }) };
  });
  chk(r.g !== true && r.acc !== true, 'an Organization Admin can neither start nor accept a task for the assignee');

  // The mentor declines: a reason is required and the decline is recorded.
  await signInAs(page, 'p3');
  const mid = (await task('Mentor review of survey method')).id;
  await page.evaluate((id) => F.tkd({ r: 'ar1', id, why: '' }), mid);
  const blank = await task(mid);
  await page.evaluate((id) => F.tkd({ r: 'ar1', id, why: 'No capacity before the due date' }), mid);
  k = await task(mid);
  r = await page.evaluate((id) => G.taskMove({ r: 'ar1', id, v: 'In progress' }), mid);
  chk(blank.acc === 'Pending' && k.acc === 'Declined by assignee' && k.accNote === 'No capacity before the due date' && k.log.some((l) => /^Declined by the assignee/.test(l.t)) && r !== true, 'mentor declines with a recorded reason; the task cannot be started');

  // The Lead sees Reassign and Cancel on the declined task, and reassigns it; the new assignee must accept.
  await signInAs(page, 'p10');
  await page.evaluate(() => go('room', { id: 'ar1', tab: 'plan' }));
  await page.evaluate((id) => A.taskView({ r: 'ar1', id }), mid);
  const btns = await page.evaluate(() => [...document.querySelectorAll('.modal [data-a]')].map((b) => b.dataset.a));
  chk(btns.includes('taskReassignDlg') && btns.includes('taskCancelDlg'), 'the Lead sees Reassign and Cancel on the declined task');
  await page.evaluate((id) => F.tkra({ r: 'ar1', id, owner: 'p1' }), mid);
  k = await task(mid);
  chk(k.owner === 'p1' && k.acc === 'Pending' && !k.accNote && k.log.some((l) => /after they declined/.test(l.t)), 'reassignment is recorded and the new assignee must accept again');
  await signInAs(page, 'p1');
  await page.evaluate((id) => {
    A.taskAccept({ r: 'ar1', id, v: 'Accepted' });
    A.taskMove({ r: 'ar1', id, v: 'In progress' });
  }, mid);
  k = await task(mid);
  chk(k.acc === 'Accepted' && k.accBy === 'p1' && k.status === 'In progress', 'after acceptance the assignee starts the work');

  // Self-assignment is off by default for members; the lead enables it; the member must then accept explicitly.
  r = await page.evaluate(() => {
    const n = byId('rooms', 'ar1').tasks.length;
    F.ri({ r: 'ar1', k: 'tasks', t: 'Member self task', owner: 'p1', due: '2099-01-01', prio: 'Low', selfok: 'yes' });
    return { added: byId('rooms', 'ar1').tasks.length - n, toggle: G.taskSelfAssign({ r: 'ar1', v: 'on' }) };
  });
  chk(r.added === 0 && r.toggle !== true, 'members cannot self-assign while it is off, nor turn it on');
  await signInAs(page, 'p10');
  await page.evaluate(() => A.taskSelfAssign({ r: 'ar1', v: 'on' }));
  await signInAs(page, 'p1');
  await page.evaluate(() => F.ri({ r: 'ar1', k: 'tasks', t: 'Member self task', owner: 'p1', due: '2099-01-01', prio: 'Low' }));
  const noTick2 = await task('Member self task');
  await page.evaluate(() => F.ri({ r: 'ar1', k: 'tasks', t: 'Member self task', owner: 'p1', due: '2099-01-01', prio: 'Low', selfok: 'yes' }));
  k = await task('Member self task');
  chk(!noTick2 && k && k.status === 'Proposed' && k.acc === 'Accepted' && k.self, 'with self-assignment enabled, a member self-assigns with explicit acceptance');

  // Cancel: a second declined task is cancelled by the Lead and leaves the board.
  await signInAs(page, 'p10');
  await page.evaluate(() => F.ri({ r: 'ar1', k: 'tasks', t: 'Optional site photos', owner: 'p3', due: '2099-01-01', prio: 'Low' }));
  const cid = (await task('Optional site photos')).id;
  const early = await page.evaluate((id) => G.taskCancelDlg({ r: 'ar1', id }), cid);
  await signInAs(page, 'p3');
  await page.evaluate((id) => F.tkd({ r: 'ar1', id, why: 'Not my area' }), cid);
  await signInAs(page, 'p10');
  await page.evaluate((id) => F.tkc({ r: 'ar1', id, why: 'Not needed this cycle' }), cid);
  k = await task(cid);
  await page.evaluate(() => go('room', { id: 'ar1', tab: 'plan' }));
  const onBoard = await page.locator(`.kb-card[data-id="${cid}"]`).count();
  chk(early !== true && k.status === 'Cancelled' && k.cancelNote && !onBoard, 'Lead cancels only after a decline; the cancelled task leaves the board with its history kept');
}

// JF-54 (CAP-14 / CAP-15, retains and extends BF-23): a file posted in a conversation is a message attachment only.
// A deliberate Promote asks for title, owner, purpose, source, rights-to-share, classification, target object and
// audience; captures provenance; defaults to Not Cleared and goes to review. Example: a private Rope note may not be
// promoted into an Action Workspace without its rights/consent checks.
async function chatPromoteSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-54: ' + m);
  const base = { title: 'Survey plan v1', owner: 'p1', purpose: 'Project evidence', type: 'C · Action and deliverable', claim: 'Survey plan drafted', source: 'Chat attachment', conf: 'Programme', aud: 'Funder-safe' };
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p1');

  // Posting a file creates no evidence and no record.
  const r = await page.evaluate(() => {
    const ev = S.evidence.length, rc = S.records.length;
    UI.chat.open = { id: 'ci1', k: 'circles' };
    go('messages');
    return { ev, rc };
  });
  await page.evaluate(() => {
    const o = byId('circles', 'ci1');
    o.chat.push({ id: 'mSmk', by: 'p1', at: now(), t: 'New file', att: { n: 'heat-photos.zip', mb: 2 } });
    save();
    render();
  });
  let s = await page.evaluate(() => ({ ev: S.evidence.length, rc: S.records.length, txt: document.querySelector('#msg-mSmk')?.innerText || '', btn: !!document.querySelector('#msg-mSmk [data-a="msgPromote"]') }));
  chk(s.ev === r.ev && s.rc === r.rc && /Message attachment only/.test(s.txt) && s.btn, 'a posted file is a message attachment only, with a deliberate Promote action');

  // The form asks for every field; missing rights confirmation is refused.
  await page.click('#msg-mSmk [data-a="msgPromote"]');
  await page.waitForSelector('form[data-f="prm"]');
  const form = await page.locator('form[data-f="prm"]').innerText();
  chk(['Provenance', 'Title', 'Owner', 'Purpose', 'Source', 'Related object', 'Classification', 'Intended audience', 'Release state', 'Not cleared', 'right to share'].every((x) => form.includes(x)), 'Promote asks for title, owner, purpose, source, classification, target, audience and rights; shows provenance and Not cleared');
  s = await page.evaluate((b) => {
    const n = S.evidence.length;
    F.prm({ c: 'ci1', k: 'circles', id: 'm102', target: 'ci1', ...b });
    return S.evidence.length - n;
  }, base);
  chk(s === 0, 'promotion without confirming the right to share is refused');

  // Promoted: Submitted for review, Not cleared, provenance and rights recorded; the message keeps its attachment.
  s = await page.evaluate((b) => {
    F.prm({ c: 'ci1', k: 'circles', id: 'm102', target: 'ci1', rights: 'yes', ...b });
    const m = byId('circles', 'ci1').chat.find((x) => x.id === 'm102');
    const e = m.prom && byId('evidence', m.prom.ev);
    return { e: e && JSON.parse(JSON.stringify(e)), att: !!m.att, again: G.msgPromote({ c: 'ci1', k: 'circles', id: 'm102' }) };
  }, base);
  const e = s.e;
  chk(e && e.review === 'Submitted' && e.level === 'E0' && e.release === 'Not cleared' && !e.cleared.length && e.intendedAud === 'Funder-safe' && e.conf === 'Programme' && e.linked[0] === 'ci1' && e.owner === 'p1', 'promoted file is evidence in review, Not cleared, with classification, target and intended audience');
  chk(e && e.prov && e.prov.author === 'p1' && e.prov.msg === 'm102' && e.prov.space === 'ci1' && e.prov.by === 'p1' && e.rights && e.rights.by === 'p1' && s.att && s.again !== true, 'provenance and rights confirmation are recorded; the attachment stays in chat; it cannot be promoted twice');

  // A private Rope Team file (rt1, posted by Mary) cannot leave the Rope Team without the author and consent checks.
  await signInAs(page, 'p9'); // Rope Team member, not the author
  s = await page.evaluate((b) => {
    const n = S.evidence.length;
    F.prm({ c: 'rt1', k: 'ropes', id: 'm202', target: 'ci1', rights: 'yes', consent: 'yes', ...b, owner: 'p9' });
    return { added: S.evidence.length - n, err: (UI.err.prm || {}).target || '' };
  }, base);
  chk(s.added === 0 && /Only the person who posted/.test(s.err), 'a Rope member cannot move someone else’s private Rope file into another space');
  await signInAs(page, 'p1'); // the author
  s = await page.evaluate((b) => {
    const n = S.evidence.length;
    F.prm({ c: 'rt1', k: 'ropes', id: 'm202', target: 'ar1', rights: 'yes', ...b, conf: 'Restricted' });
    const noConsent = S.evidence.length - n;
    F.prm({ c: 'rt1', k: 'ropes', id: 'm202', target: 'ar1', rights: 'yes', consent: 'yes', ...b, conf: 'Restricted' });
    const m = byId('ropes', 'rt1').chat.find((x) => x.id === 'm202');
    const e = m.prom && byId('evidence', m.prom.ev);
    return { noConsent, e: e && { linked: e.linked, consent: e.rights.consent, rel: e.release, review: e.review } };
  }, base);
  chk(s.noConsent === 0 && s.e && s.e.linked[0] === 'ar1' && s.e.consent && s.e.rel === 'Not cleared' && s.e.review === 'Submitted', 'the author moves a private Rope file into an Action Workspace only with consent confirmed; it stays Not cleared and in review');

  // A mentor (no evidence submission) is not offered Promote.
  await signInAs(page, 'p3');
  s = await page.evaluate(() => G.msgPromote({ c: 'ci1', k: 'circles', id: 'm109' }));
  chk(s !== true, 'people who cannot submit evidence cannot promote');
}

// JF-55 (CAP-08, retains BF-04): five independent evidence dimensions — review outcome, Evidence Support Level,
// confidentiality, lifecycle/version and release — shown separately in the UI, the API record and exports, with
// invalid-combination tests. Restricted / Withdrawn are not review outcomes; Approved is not releasable by itself;
// the support level is never a person, team or project score.
async function evidenceDimsSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-55: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data; Facilitator with the Reviewer bundle

  // Every seeded record is valid, and the API record carries five separate fields.
  let r = await page.evaluate(() => ({
    bad: S.evidence.map((e) => [e.id, evDimProblems(e)]).filter(([, p]) => p.length),
    keys: Object.keys(evDimsOut(byId('evidence', 'ev1'))),
  }));
  chk(!r.bad.length && ['review_outcome', 'support_level', 'confidentiality', 'lifecycle', 'version', 'release'].every((k) => r.keys.includes(k)) && r.keys.length === 6, 'seeded evidence is valid; the API record has review, support, confidentiality, lifecycle + version and release as separate fields' + (r.bad.length ? ' — ' + JSON.stringify(r.bad) : ''));

  // Invalid combinations are detected.
  r = await page.evaluate(() => {
    const base = JSON.parse(JSON.stringify(byId('evidence', 'ev1')));
    const t = (ch) => evDimProblems({ ...base, ...ch }).join(' | ');
    return {
      restricted: t({ review: 'Restricted' }),
      withdrawn: t({ review: 'Withdrawn' }),
      confAsReview: t({ conf: 'Approved' }),
      lifeAsReview: t({ lifecycle: 'Approved' }),
      level: t({ level: 'E5' }),
      ver: t({ ver: 0 }),
      rel: t({ cleared: [], release: 'Cleared: Funder report' }),
      aud: t({ cleared: [{ aud: 'Everyone', at: today(), conf: 'Programme' }], release: 'Cleared: Everyone' }),
      score: t({ score: 87 }),
    };
  });
  chk(/confidentiality setting/.test(r.restricted) && /lifecycle state/.test(r.withdrawn) && /is a review outcome/.test(r.confAsReview) && /is a review outcome/.test(r.lifeAsReview) && /E0–E4/.test(r.level) && /version/.test(r.ver) && /does not match/.test(r.rel) && /unknown/.test(r.aud) && /not a person, team or project score/.test(r.score), 'invalid combinations are rejected: Restricted/Withdrawn as review, review values in other dimensions, bad level, version, release mismatch, unknown audience, a score');

  // Write paths refuse values from the wrong dimension and leave the record unchanged.
  r = await page.evaluate(() => {
    const e = byId('evidence', 'ev2');
    const before = JSON.stringify(evDimsOut(e));
    evApplyReview(e, 'Restricted', 'E2', 'x', '');
    evApplyReview(e, 'Withdrawn', 'E2', 'x', '');
    evApplyReview(e, 'In review', 'E9', 'x', '');
    F.evcf({ id: 'ev2', conf: 'Approved', why: 'x' });
    return before === JSON.stringify(evDimsOut(e));
  });
  chk(r, 'review, support level and confidentiality writes refuse values from another dimension');

  // Each dimension changes on its own: confidentiality, lifecycle, review.
  r = await page.evaluate(() => {
    const e = byId('evidence', 'ev5'); // Approved, owner Mary
    const a = evDimsOut(e);
    evSetConf(e, 'Restricted', 'smoke');
    const b = evDimsOut(e);
    return { reviewSame: a.review_outcome === b.review_outcome && a.support_level === b.support_level && a.lifecycle === b.lifecycle && a.release.state === b.release.state, conf: b.confidentiality };
  });
  chk(r.reviewSame && r.conf === 'Restricted', '“Restricted” changes visibility only: review, support, lifecycle and release are unchanged');

  // Approved is not releasable on its own.
  r = await page.evaluate(() => {
    const ap = S.evidence.filter((e) => e.review === 'Approved' && e.lifecycle === 'Active' && !(e.cleared || []).length);
    return { n: ap.length, released: ap.filter((e) => evReleasedTo('Funder-safe').includes(e) || evReleasedTo('Public').includes(e)).length };
  });
  chk(r.n > 0 && r.released === 0, 'approved evidence without a clearance is not released to any audience');

  // The UI shows the five fields separately on the record and in the list.
  await page.evaluate(() => go('evidence', { id: 'ev1' }));
  await page.waitForSelector('.ev-dims');
  const tiles = await page.locator('.ev-dims .lbl').allTextContents();
  const dimTxt = await page.locator('.ev-dims').innerText();
  chk(['Review status', 'Evidence Support', 'Confidentiality', 'Lifecycle / version', 'Release'].every((x) => tiles.includes(x)) && /not a score of a person or project/.test(dimTxt) && /v\d/.test(dimTxt), 'the record shows five labelled tiles, the version, and that support is not a person/project score');
  await signInAs(page, 'p1'); // owner of three items
  await page.evaluate(() => go('evidence'));
  await page.waitForSelector('main');
  const list = await page.locator('main').innerText();
  const rows = await page.evaluate(() => S.evidence.filter((e) => e.owner === 'p1').length);
  const n = (re) => (list.match(re) || []).length;
  chk(rows > 0 && [/Review\s+(Submitted|In review|Needs Revision|Approved|Rejected|Insufficient)/g, /Support\s+E[0-4]/g, /Confidentiality\s+(Programme|Restricted|Confidential)/g, /Lifecycle\s+(Active|Superseded|Withdrawn|Archived) · v\d/g, /Release\s+(Not cleared|Cleared)/g].every((re) => n(re) >= rows), 'the evidence list shows all five dimensions on each row');

  // The owner's edit makes a new version; withdrawing changes lifecycle only.
  r = await page.evaluate(() => {
    const e = byId('evidence', 'ev2');
    const v = evVer(e);
    const rev = e.review;
    F.eve({ id: 'ev2', title: e.title + ' (revised)', type: e.type, claim: e.claim, source: e.source, conf: e.conf });
    const v2 = evVer(e);
    A.evWithdraw({ id: 'ev2' });
    return { v, v2, life: e.lifecycle, rev: e.review === rev };
  });
  chk(r.v2 === r.v + 1 && r.life === 'Withdrawn' && r.rev, 'an owner edit creates a new version; withdrawing changes lifecycle only, not the review outcome');

  // Export carries the five fields separately, and no score anywhere.
  r = await page.evaluate(() => {
    const B0 = window.Blob;
    let out = null;
    window.Blob = function (parts, o) {
      out = parts[0];
      return new B0(parts, o);
    };
    try {
      A.exportMine();
    } finally {
      window.Blob = B0;
    }
    const d = JSON.parse(out);
    const scoreKeys = [...S.projects, ...S.people].flatMap((o) => Object.keys(o).filter((k) => /score/i.test(k)));
    return { ev: d.evidence[0], n: d.evidence.length, scoreKeys };
  });
  chk(r.n > 0 && r.ev && ['review_outcome', 'support_level', 'confidentiality', 'lifecycle', 'version', 'release'].every((k) => k in r.ev) && !r.scoreKeys.length, 'personal export carries the five dimensions separately; no person or project carries a score');
}

// JF-58 (CAP-02 / CAP-08 / CAP-11): Internal, Named audience, Funder-safe and Public are separate release grants tied
// to the exact evidence, version and purpose. A new audience or purpose is a separate request. Identifiable testimony
// needs the identified person's approval. An audience or version change reopens the check; nothing old is relabelled Public.
async function releaseGateSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-58: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data

  // Four separate states; old grants carried over by name and version, never relabelled Public.
  let r = await page.evaluate(() => {
    const e = byId('evidence', 'ev1');
    const legacy = { ...JSON.parse(JSON.stringify(e)), id: 'evLegacy', cleared: [{ aud: 'Public showcase', at: '2026-01-01', by: 'p7', conf: 'Programme' }, { aud: 'Funder report', at: '2026-01-01', by: 'p7', conf: 'Programme' }], history: [] };
    S.evidence.push(legacy);
    evMigrate();
    const L = byId('evidence', 'evLegacy');
    // ev4 was seeded with the old "Funder report" and "Organisation report" clearances
    const out = { aud: REL_AUD, ev1: byId('evidence', 'ev4').cleared.map((c) => c.aud + '|' + c.ver + '|' + !!c.purpose), legacy: L.cleared.map((c) => c.aud), note: L.history.some((x) => /not relabelled Public/.test(x.t)) };
    S.evidence = S.evidence.filter((x) => x.id !== 'evLegacy');
    save();
    return out;
  });
  chk(JSON.stringify(r.aud) === JSON.stringify(['Internal', 'Named audience', 'Funder-safe', 'Public']) && r.ev1.includes('Funder-safe|1|true') && r.ev1.includes('Internal|1|true') && JSON.stringify(r.legacy) === '["Funder-safe"]' && r.note, 'four separate release states; old grants keep their version and get a purpose; an old public clearance is not relabelled Public');

  // The owner (Mary) asks for releases of ev1: each audience, named recipient or purpose is its own request.
  await signInAs(page, 'p1');
  r = await page.evaluate(() => {
    A.consentChange({ k: 'public', v: 'Granted' });
    const n = () => S.releases.length;
    const n0 = n();
    const dup = 0;
    F.rel({ id: 'ev1', aud: 'Internal', purpose: 'Board briefing', ident: 'no', ok: 'yes' });
    F.rel({ id: 'ev1', aud: 'Internal', purpose: 'Board briefing', ident: 'no', ok: 'yes' }); // same again: refused
    const afterTwo = n() - n0;
    F.rel({ id: 'ev1', aud: 'Named audience', purpose: 'Residents’ meeting', ident: 'no', ok: 'yes' }); // no name: refused
    const noName = n() - n0;
    F.rel({ id: 'ev1', aud: 'Named audience', named: 'Ward 7 residents’ association', purpose: 'Residents’ meeting', ident: 'no', ok: 'yes' });
    const xs = S.releases.filter((x) => x.ev === 'ev1' && x.purpose && x.status === RR_REV);
    return { dup, afterTwo, noName, n: n() - n0, reqs: xs.map((x) => [x.aud, x.named || '', x.purpose, x.ver]) };
  });
  chk(r.dup === 0 && r.afterTwo === 1 && r.noName === 1 && r.n === 2 && r.reqs.some((x) => x[0] === 'Named audience' && x[1] && x[3] === 1), 'each new audience, named recipient or purpose is a separate request linked to the version; duplicates and an unnamed Named audience are refused');

  // Disclosure review grants exactly that audience; Internal approval is not a Funder-safe or Public grant.
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const ids = S.releases.filter((x) => x.ev === 'ev1' && x.status === RR_REV).map((x) => x.id);
    ids.forEach((id) => A.relDecide({ id, v: 'Released', cover: 'Programme' }));
    const e = byId('evidence', 'ev1');
    return { named: !!evClear(e, 'Named audience', 'Ward 7 residents’ association'), otherName: !!evClear(e, 'Named audience', 'Someone else'), board: e.cleared.some((c) => c.aud === 'Internal' && c.purpose === 'Board briefing' && c.ver === 1), pub: !!evClear(e, 'Public') };
  });
  chk(r.named && !r.otherName && r.board && !r.pub, 'disclosure review grants exactly the requested audience, recipient, purpose and version; no Public grant follows');
  r = await page.evaluate(() => {
    const e = { ...JSON.parse(JSON.stringify(byId('evidence', 'ev1'))), cleared: [{ aud: 'Internal', at: today(), by: 'p7', conf: 'Programme', ver: 1, purpose: 'x' }] };
    return { internal: !!evClear(e, 'Internal'), funder: !!evClear(e, 'Funder-safe'), pub: !!evClear(e, 'Public') };
  });
  chk(r.internal && !r.funder && !r.pub, 'an Internal grant does not allow Funder-safe or Public use');

  // A new version reopens the check: grants stop applying and an old request cannot be released.
  r = await page.evaluate(() => {
    const e = byId('evidence', 'ev1');
    const x = { id: 'rrSmk', ev: 'ev1', requester: 'p1', aud: 'Funder-safe', purpose: 'Q4 report', ver: 1, holders: [], status: RR_REV, at: today() };
    S.releases.push(x);
    e.ver = 2;
    const off = !evClear(e, 'Internal') && !evReleasedTo('Internal').includes(e);
    A.relDecide({ id: 'rrSmk', v: 'Released', cover: 'Programme' });
    const res = { off, stillOpen: x.status === RR_REV, noGrant: !e.cleared.some((c) => c.purpose === 'Q4 report') };
    e.ver = 1;
    save();
    return res;
  });
  chk(r.off && r.stillOpen && r.noGrant, 'a new version takes existing grants out of effect and an old request cannot release it');

  // Identifiable testimony (ev5) needs the identified person's approval before disclosure review.
  await signInAs(page, 'p1');
  r = await page.evaluate(() => {
    const n0 = S.releases.length;
    F.rel({ id: 'ev5', aud: 'Internal', purpose: 'Programme learning review', ok: 'yes' }); // nobody named: refused
    const refused = S.releases.length === n0;
    F.rel({ id: 'ev5', aud: 'Internal', purpose: 'Programme learning review', holders: ['p9'], ok: 'yes' });
    F.rel({ id: 'ev5', aud: 'Funder-safe', purpose: 'Funder story', holders: ['p9'], extName: 'Mrs K. Adams', extHow: 'Signed consent form, 3 Oct', ok: 'yes' });
    const xs = S.releases.filter((x) => x.ev === 'ev5' && x.status === RR_HOLD);
    return { refused, n: xs.length, ext: xs.some((x) => x.ext && x.ext.how) };
  });
  chk(r.refused && r.n === 2 && r.ext, 'testimony always identifies someone: a release needs the people it identifies (or a recorded outside rights-holder)');
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const x = S.releases.find((y) => y.ev === 'ev5' && y.aud === 'Internal' && y.status === RR_HOLD);
    A.relDecide({ id: x.id, v: 'Released', cover: 'Restricted' });
    return !byId('evidence', 'ev5').cleared.some((c) => c.rr === x.id);
  });
  chk(r, 'the Organization Admin cannot release before the identified person approves');
  await signInAs(page, 'p9');
  r = await page.evaluate(() => {
    const e = byId('evidence', 'ev5');
    const [a, b] = ['Internal', 'Funder-safe'].map((aud) => S.releases.find((y) => y.ev === 'ev5' && y.aud === aud && y.status === RR_HOLD));
    const see = evVisible(e);
    A.relHolder({ id: a.id, v: 'Approved' });
    A.relHolder({ id: b.id, v: 'Declined' });
    return { see, a: a.status, b: b.status, again: G.relHolder({ id: a.id, v: 'Approved' }) };
  });
  chk(r.see && r.a === 'Owner authorised — disclosure review' && r.b === 'Declined by rights-holder' && r.again !== true, 'the identified person sees the request and approves or declines it; a decline stops that release');
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const x = S.releases.find((y) => y.ev === 'ev5' && y.aud === 'Internal' && y.status === RR_REV);
    A.relDecide({ id: x.id, v: 'Released', cover: 'Restricted' });
    const e = byId('evidence', 'ev5');
    return { internal: e.cleared.some((c) => c.aud === 'Internal' && c.rr === x.id), funder: e.cleared.some((c) => c.aud === 'Funder-safe') };
  });
  chk(r.internal && !r.funder, 'after approval the Internal grant is released; the declined Funder-safe release is not');
}

// JF-91 (CAP-08 / CAP-09 / CAP-20): correcting or withdrawing an evidence item or a Learning Harvest creates a linked
// Correction/Supersession record (source version, affected claims, releases, exports, retrieval indexes), marks the
// derivatives corrected / superseded / review-required, notifies their owners, stops reuse and keeps all history.
// Example: a corrected pilot finding must not reappear unchanged in a new Match Brief.
async function correctionSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-91: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  // A released pilot Harvest about Mary, referenced from a Circle, cleared for funders.
  await signInAs(page, 'p10');
  await page.evaluate(() => {
    const hv = { id: 'hvPilot', subject: 'p1', by: 'p10', scope: 'ar1', scopeName: 'Bus-stop shade pilot', state: 'Released', ai: false, at: today(), ver: 1, versions: [], contrib: [], dissent: [], cleared: [{ aud: 'Funder report', at: today(), by: 'p7' }], sections: { skillsDem: 'Shade auditing', interests: 'Bus-stop cooling', what: 'Pilot found 12 of 12 stops lacked shade' } };
    S.harvests.push(hv);
    S.links = S.links || [];
    S.links.push({ id: 'lkPilot', source_id: 'ar1', source_type: 'rooms', target_id: 'ci1', target_type: 'circles', link_type: 'related-to', purpose: 'Share the pilot finding', created_by: 'p10', created_at: today(), vis: 'dest', refs: [{ kind: 'harvest', id: 'hvPilot', from: 'ar1', cycle: 1, by: 'p10', at: '2026-01-01', decision: 'x' }] });
    save();
  });
  await signInAs(page, 'p1');
  let r = await page.evaluate(() => {
    const list = evoGenerate(byId('harvests', 'hvPilot'));
    const sk = list.find((s) => s.field === 'Skills');
    UI.form.evoe = {};
    F.evoe({ id: sk.id, value: 'Shade auditing', aud: 'Authorised discovery' });
    const claim = S.claims.find((c) => c.from === sk.id);
    const pend = list.find((s) => s.status === 'Pending');
    const mb = makeBrief('p1', 'p9', byId('cards', 'oc1'), 'smoke');
    return { claim: claim && claim.state, pend: pend && pend.id, before: mb.fit.Capability };
  });
  chk(r.claim === 'Current' && /Shade auditing/.test(r.before), 'before correction: the pilot finding is a Current claim and appears in a Match Brief');
  const pendId = r.pend;

  // The Harvest's creator corrects it: a linked Correction/Supersession record marks every derivative.
  await signInAs(page, 'p10');
  const auditN = await page.evaluate(() => S.audit.length);
  r = await page.evaluate(() => {
    F.hvcr({ id: 'hvPilot', v: 'correct', why: 'The second survey found 7 of 12 stops lacked shade, not 12' });
    const hv = byId('harvests', 'hvPilot');
    const c = corrFor('harvest', 'hvPilot')[0];
    return { c: c && JSON.parse(JSON.stringify(c)), state: hv.state, ver: hv.ver, kept: hv.versions.some((v) => v.ver === 1 && /Superseded/.test(v.state)), grant: hv.cleared[0].corrState, ref: S.links.find((l) => l.id === 'lkPilot').refs[0].corr, funder: hvReleasedTo('Funder report').some((x) => x.id === 'hvPilot') };
  });
  const c = r.c;
  chk(c && c.action === 'Correction' && c.fromVer === 1 && c.toVer === 2 && c.affected.claims.length === 1 && c.affected.suggestions.length >= 1 && c.affected.releases.length === 1 && c.affected.links.length === 1 && /None in this prototype/.test(c.indexes), 'the Correction record names source version 1 → 2 and the affected claim, suggestions, release, space link and retrieval indexes');
  chk(r.state === 'Review' && r.ver === 2 && r.kept && /Superseded/.test(r.grant) && r.ref === c.id && !r.funder, 'the corrected Harvest is back in Review as v2; v1 is kept as Superseded; its release grant and link reference are marked and it leaves funder reports');
  chk(c && c.notified.includes('p1'), 'the owner of the affected claim is notified');

  // Stop reuse: the claim is Review required, the corrected finding is not in a new Match Brief, pending suggestions cannot be accepted.
  await signInAs(page, 'p1');
  r = await page.evaluate((pid) => {
    const cl = S.claims.find((x) => x.corr && x.pid === 'p1');
    const mb = makeBrief('p1', 'p9', byId('cards', 'oc1'), 'smoke');
    const before = S.claims.length;
    const g = G.evoDecide({ id: pid, v: 'Accepted' });
    A.evoDecide({ id: pid, v: 'Accepted' });
    return { st: cl.state, cap: mb.fit.Capability, g, added: S.claims.length - before, notif: S.notifs.some((n) => n.pid === 'p1' && /corrected/.test(n.t)) };
  }, pendId);
  chk(r.st === 'Review required' && !/Shade auditing/.test(r.cap) && r.g !== true && r.added === 0 && r.notif, 'the corrected pilot finding does not reappear in a new Match Brief; the claim is Review required and a withdrawn suggestion cannot be accepted');
  await page.evaluate(() => go('profile', { tab: 'claims' }));
  await page.waitForSelector('main');
  const prof = await page.locator('main').innerText();
  chk(/Review required/.test(prof) && /second survey/.test(prof), 'the profile shows the claim as Review required with the reason');

  // Evidence correction: past export and open release request are marked; the old version is Superseded.
  r = await page.evaluate(() => {
    const e = byId('evidence', 'ev1');
    const cd = candNew({ pid: 'p1', ev: 'ev1', field: 'Capability', value: 'Heat surveys of 40 streets', status: 'Accepted' });
    S.candidates.push(cd);
    S.claims.push({ id: 'clEv1', pid: 'p1', field: 'Capability', value: 'Heat surveys of 40 streets', prov: 'Evidence-linked', vis: 'Authorised discovery', state: 'Current', ver: 1, at: now(), from: cd.id });
    A.exportMine();
    F.rel({ id: 'ev1', aud: 'Internal', purpose: 'Board briefing', ident: 'no', ok: 'yes' });
    F.evcr({ id: 'ev1', why: 'The survey covered 25 streets, not 40', title: e.title, type: e.type, claim: 'Completed baseline heat survey of 25 streets', source: e.source });
    const c = corrFor('evidence', 'ev1')[0];
    const xp = S.exports.filter((x) => x.by === 'p1').slice(-1)[0];
    return { c: c && { claims: c.affected.claims.length, exports: c.affected.exports.length, reqs: c.affected.requests.length, from: c.fromVer, to: c.toVer }, ver: evVer(e), review: e.review, old: (e.versions || []).some((v) => v.ver === 1 && v.state === 'Superseded' && /40/.test(v.claim)), xp: xp.state, claim: byId('claims', 'clEv1').state, req: S.releases.find((x) => x.ev === 'ev1' && x.purpose === 'Board briefing').status };
  });
  chk(r.c && r.c.from === 1 && r.c.to === 2 && r.c.claims === 1 && r.c.exports >= 1 && r.c.reqs >= 1 && r.ver === 2 && r.review === 'Submitted' && r.old, 'correcting evidence makes v2 for review, keeps v1 as Superseded and records the affected claim, export and release request');
  chk(r.xp === 'Review required' && r.claim === 'Review required' && /Stopped/.test(r.req), 'the past export, the claim and the open release request are marked; reuse stops');
  await page.evaluate(() => go('privacy', { tab: 'data' }));
  await page.waitForSelector('main');
  const priv = await page.locator('main').innerText();
  chk(/Your past exports/.test(priv) && /Review required/.test(priv), 'My records shows the past export as Review required');

  // Withdrawal also creates a record; only the owner corrects; nothing in the audit trail is removed.
  r = await page.evaluate((n) => {
    S.claims.push({ id: 'clEv5', pid: 'p1', field: 'Capability', value: 'Resident diaries', prov: 'Evidence-linked', vis: 'Only me', state: 'Current', ver: 1, at: now(), ev: 'ev5' });
    A.evWithdraw({ id: 'ev5' });
    const w = corrFor('evidence', 'ev5')[0];
    return { w: w && w.action, claim: byId('claims', 'clEv5').state, life: byId('evidence', 'ev5').lifecycle, audit: S.audit.length >= n };
  }, auditN);
  chk(r.w === 'Withdrawal' && r.claim === 'Review required' && r.life === 'Withdrawn' && r.audit, 'withdrawing evidence creates a Withdrawal record and marks its claim; the audit trail only grows');
  await signInAs(page, 'p2');
  r = await page.evaluate(() => [G.evCorrect({ id: 'ev4' }), G.hvCorrect({ id: 'hvPilot', v: 'withdraw' })]);
  chk(r.every((x) => x !== true), 'only the owner corrects evidence; only the Harvest creator or an authorised completer corrects an approved Harvest');
}

// JF-92 (CAP-09 / CAP-10 / CAP-13): reuse a learning item only if it was expressly released to the receiving
// audience; store a LearningReference (original ID/version, limits, attribution, approved adaptation); AI may suggest,
// a person accepts; a successor cycle or project needs an explicit decision and new memberships. Shows permissioned
// reuse and a denied cross-tenant case.
async function learningReuseSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-92: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await page.evaluate(() => {
    // Ward 3 canopy (ar1, Excelsior University) released its cycle-1 learning to the organisation audience only.
    S.harvests.push({ id: 'hvReuse', tpl: 1, scope: 'ar1', scopeName: 'Ward 3 canopy — cycle 1', by: 'p10', state: 'Released', cycle: 1, ver: 1, versions: [], at: today(), approvedBy: 'p2', ai: false, trigger: 'Cycle end', contrib: [{ by: 'p1', t: 'PRIVATE contribution: residents on Elm Rd were hostile' }], dissent: [{ by: 'p4', kind: 'Dissent', t: 'PRIVATE dissent about sampling', at: today() }], cleared: [{ aud: 'Organisation report', at: today(), by: 'p7' }], sections: { Learning: 'Photograph streets from both ends at the same hour.', 'Forward movement': 'Repeat in Ward 4.' } });
    S.harvests.push({ id: 'hvApproved', tpl: 1, scope: 'ar1', scopeName: 'Ward 3 — approved, not released', by: 'p10', state: 'Approved', cycle: 1, ver: 1, versions: [], at: today(), contrib: [], dissent: [], cleared: [], sections: {} });
    // a space Ana leads in another organisation (Riverside Seva Trust)
    S.rooms.push({ id: 'arRiver', ctx: 'c2', name: 'Riverside cooling pilot', purpose: 'x', charter: 'x', lead: 'p10', origin: { type: 'Direct' }, related: [], state: 'Active', flags: [], members: [{ pid: 'p10', role: 'Project owner', status: 'Active' }], chat: [], joinReqs: [], tasks: [], milestones: [], decisions: [], risks: [], deps: [], resources: [], wins: [], changes: [], returns: [], links: [], docs: [] });
    save();
  });
  await signInAs(page, 'p10');

  // Same organisation: allowed (released to Organisation report). Another organisation: denied.
  let r = await page.evaluate(() => {
    const x = byId('harvests', 'hvReuse');
    return { same: lrGate(x, 'ar2'), cross: lrGate(x, 'arRiver'), notRel: G.lrNew({ hv: 'hvApproved' }) };
  });
  chk(r.same.ok && r.same.aud === 'Organisation report' && !r.cross.ok && r.cross.cross && /another organisation/.test(r.cross.why) && r.notRel !== true, 'reuse is allowed only where the release covers the receiving audience; approved-but-unreleased learning cannot be reused');

  // Denied cross-tenant case: refused, nothing stored, the refusal is audited.
  r = await page.evaluate(() => {
    const n = lrRefs().length;
    F.lr({ hv: 'hvReuse', to: 'arRiver', limits: 'x', attribution: 'x', ok: 'yes' });
    return { added: lrRefs().length - n, err: (UI.err.lr || {}).to || '', audited: S.audit.some((a) => a.a === 'Learning reuse refused' || /Learning reuse refused/.test(JSON.stringify(a))) };
  });
  chk(r.added === 0 && /Not allowed/.test(r.err) && r.audited, 'denied cross-tenant reuse: refused with the reason, nothing stored, refusal audited');

  // Permissioned cross-tenant reuse needs a Public release and cross-organisation sharing allowed by both organisations.
  r = await page.evaluate(() => {
    const x = byId('harvests', 'hvReuse');
    x.cleared.push({ aud: 'Public showcase', at: today(), by: 'p7' });
    scopeStore().tenant.o2 = { xorg: false };
    const blocked = lrGate(x, 'arRiver');
    scopeStore().tenant.o2 = {};
    const allowed = lrGate(x, 'arRiver');
    x.cleared = x.cleared.filter((c) => c.aud !== 'Public showcase');
    return { blocked, allowed };
  });
  chk(!r.blocked.ok && /cross-organisation sharing is not allowed/.test(r.blocked.why) && r.allowed.ok && r.allowed.aud === 'Public showcase', 'cross-tenant reuse is permitted only with a Public release and cross-organisation sharing allowed; otherwise denied');

  // Permissioned reuse in the same organisation: a person accepts it; a LearningReference keeps ID, version, limits,
  // attribution and adaptation, and nothing private, no members, no project.
  r = await page.evaluate(() => {
    const c = byId('rooms', 'ar2');
    const before = { members: JSON.stringify(c.members), projects: S.projects.length, state: c.state, rooms: S.rooms.length };
    const n = lrRefs().length;
    F.lr({ hv: 'hvReuse', to: 'ar2', limits: 'Ward 3 only; summer light', attribution: 'Ward 3 canopy — cycle 1, Excelsior University', ok: '' });
    const noTick = lrRefs().length - n;
    F.lr({ hv: 'hvReuse', to: 'ar2', limits: 'Ward 3 only; summer light', attribution: 'Ward 3 canopy — cycle 1, Excelsior University', adaptation: 'Use the same hour, but two volunteers per street', ok: 'yes' });
    const lr = lrRefs().find((x) => x.hv === 'hvReuse' && x.to === 'ar2');
    const json = JSON.stringify(lr);
    return { noTick, lr: lr && { ver: lr.ver, limits: lr.limits, attribution: lr.attribution, adaptation: lr.adaptation, adaptedBy: lr.adaptedBy, acceptedBy: lr.acceptedBy, aud: lr.aud }, priv: /PRIVATE|Photograph streets|sections|contrib|dissent/.test(json), same: JSON.stringify(c.members) === before.members && S.projects.length === before.projects && c.state === before.state && S.rooms.length === before.rooms };
  });
  chk(r.noTick === 0 && r.lr && r.lr.ver === 1 && r.lr.limits && r.lr.attribution && r.lr.adaptation && r.lr.adaptedBy === 'p10' && r.lr.acceptedBy === 'p10' && r.lr.aud === 'Organisation report', 'permissioned reuse: a person accepts it; the LearningReference keeps original ID/version, limits, attribution and approved adaptation');
  chk(!r.priv && r.same, 'the reference copies no sections, contributions, dissent or private notes, and creates no project, members or new space');

  // AI only suggests; nothing is reused until a person accepts. A closed space is never reopened.
  r = await page.evaluate(() => {
    const x = byId('harvests', 'hvReuse');
    const n = lrRefs().length;
    const sug = lrSuggest(x);
    const c = byId('rooms', 'ar2');
    const st = c.state;
    c.state = 'Closed';
    const closed = lrGate(x, 'ar2');
    const still = c.state;
    c.state = st;
    return { created: lrRefs().length - n, sugOk: sug.every(([, o]) => lrGate(x, o.id).ok), closed, still };
  });
  chk(r.created === 0 && r.sugOk && !r.closed.ok && r.still === 'Closed', 'AI suggestions create nothing and only name allowed spaces; reuse never reopens a closed space');

  // JF-35 link references go through the same gate.
  r = await page.evaluate(() => {
    const before = (S.links || []).length;
    F.lkx({ k: 'rooms', id: 'ar1', to: 'arRiver', type: 'related-to', purpose: 'p', decision: 'd', vis: 'dest', r_hvReuse: 'yes' });
    return (S.links || []).length - before;
  });
  chk(r === 0, 'sharing a Harvest by reference on a link into another organisation is refused when its release does not cover it');

  // A new project from reused learning is a new Draft needing its own approval.
  await page.evaluate(() => go('room', { id: 'ar2' }));
  r = await page.evaluate(() => {
    const lr = lrRefs().find((x) => x.hv === 'hvReuse' && x.to === 'ar2');
    UI.p.lr = lr.id;
    F.np({ type: 'Project idea', title: 'Ward 4 canopy survey', desc: 'Repeat the Ward 3 canopy survey in Ward 4 with the lessons we learned there.', country: COUNTRIES[0], go: 'save', lr: lr.id });
    const p = S.projects.find((x) => x.title === 'Ward 4 canopy survey');
    return { st: p && p.status, from: p && p.fromLearning === lr.id, use: (lr.uses || []).some((u) => p && u.project === p.id) };
  });
  chk(r.st === 'Draft' && r.from && r.use, 'starting a project from reused learning creates a Draft project that needs its own approval, and records the reference');

  // Successor cycle: explicit decision and basis; members re-invited, not carried over.
  r = await page.evaluate(() => {
    const x = byId('rooms', 'ar1');
    const c0 = x.cycle || 1;
    F.rcn({ r: 'ar1', decision: '', basis: '' });
    const refused = (x.cycle || 1) === c0;
    F.rcn({ r: 'ar1', decision: 'Team agreed a second survey round in Ward 4', basis: 'Ward council mandate renewed to March 2027', invite: ['p1'] });
    const st = Object.fromEntries(x.members.map((m) => [m.pid, m.status]));
    return { refused, cycle: x.cycle, rec: (x.cycles || []).slice(-1)[0], st, p1Member: memberOf(x, 'p1') };
  });
  chk(r.refused && r.cycle === 2 && r.rec && r.rec.decision && r.rec.basis && r.rec.hv && r.st.p10 === 'Active' && r.st.p1 === 'Invited' && r.st.p4 === 'Cycle ended' && !r.p1Member, 'a new cycle needs a recorded decision and basis; members are invited again, not carried over');
  await signInAs(page, 'p1');
  r = await page.evaluate(() => {
    A.roomInvite({ id: 'ar1', v: 'Active' });
    return memberOf(byId('rooms', 'ar1'), 'p1');
  });
  chk(r, 'an invited member joins the new cycle only by accepting');
}

// JF-60 (CAP-02 / CAP-13 / CAP-15, amends BF-21): a publication vote freezes the exact version, audience and purpose;
// publishing creates a Release record (object ID, version, audience, purpose, approval, consent references, date,
// state). Public Projects shows only the released version. Approval of one version cannot publish a later draft or
// its underlying records. Corrections supersede; withdrawal keeps the record.
async function releaseRecordSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-60: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p1'); // Mary owns the published seed project pr1 (accepts the current agreement)

  // The seeded publication carries a complete Release record, and its frozen version matches what was live at boot.
  let r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const x = pubRel(p);
    return { pub: pubPublished(p), x, ver: x && pubVerOf(p, x.ver), changed: pubChanged(p), v: pubVote(p) };
  });
  const x0 = r.x || {};
  chk(r.pub && x0.obj === 'pr1' && x0.ver === 1 && x0.hash && x0.aud && x0.purpose && x0.vote === 'pv1' && x0.approval && x0.consents.length >= 1 && x0.at && x0.state === 'Active' && r.ver && r.v.ver === 1 && r.v.aud && r.v.purpose && !r.changed, 'the seeded publication has a Release record with object ID, version, audience, purpose, approval, consent references, date and Active state; the vote froze the same version');

  // A vote on an unchanged published version is refused.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const n = p.pub.votes.length;
    F.pubv({ id: 'pr1', purpose: 'Again', closes: pollDefaultClose() });
    return { n: p.pub.votes.length - n, can: pubCanCorrect(p) };
  });
  chk(r.n === 0 && !r.can, 'the same published version cannot be put to a new vote');

  // Live changes after the release (new description, a file newly marked Public) do not reach Public Projects.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const desc0 = pubRelSnap(p).desc;
    p.desc = 'Draft B: a new summary written after the release.';
    const f = docIndex(p).find(d => !d.lock && !d.ev && d.h.docVis !== 'Public');
    if (f) Object.assign(f.h, { docVis: 'Public', pubCtl: { ident: false, holders: [], ext: null, fin: false, redVer: null, by: 'p1', at: now() } }); // declared (JF-62)
    save();
    go('publicproject', { id: 'pr1' });
    const txt = document.querySelector('main').innerText;
    return { key: f && f.key, inDocs: !!f && pubDocs(p).some(d => d.key === f.key), snapDesc: pubRelSnap(p).desc === desc0, pageHasDraft: txt.includes('Draft B'), changed: pubChanged(p), rec: /Release record/.test(txt) && txt.includes(pubRel(p).purpose) };
  });
  const newKey = r.key;
  chk(newKey && !r.inDocs && r.snapDesc && !r.pageHasDraft && r.changed && r.rec, 'changes and files marked Public after the release do not appear on the public page, which shows the Release record');

  // A corrected version needs a purpose, then the vote freezes v2 with audience and purpose.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const n = p.pub.votes.length;
    F.pubv({ id: 'pr1', purpose: '', closes: pollDefaultClose() });
    const noPurpose = p.pub.votes.length - n;
    F.pubv({ id: 'pr1', purpose: 'Share draft B with other programmes', closes: pollDefaultClose() });
    const v = pubVote(p);
    return { noPurpose, opened: p.pub.votes.length - n, v: { ver: v.ver, aud: v.aud, purpose: v.purpose, status: v.status, q: v.q }, stillPub: pubPublished(p) };
  });
  chk(r.noPurpose === 0 && r.opened === 1 && r.v.ver === 2 && r.v.aud && r.v.purpose === 'Share draft B with other programmes' && r.v.status === 'Open' && /v2/.test(r.v.q) && r.stillPub, 'a corrected-version vote needs a purpose and freezes v2, audience and purpose; v1 stays published while the team votes');

  // The project changes again during the vote (draft C). The team approves; the owner publishes: only v2 (draft B) is released.
  let st = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    p.desc = 'Draft C: written after the team voted.';
    const v = pubVote(p);
    v.eligibleSnap.forEach(pid => (v.votes[pid] = 0));
    pubClose(p, 'all', true);
    return pubState(p);
  });
  // JF-61: the independent Publication/Release Authority (Priya) passes the check before the owner can publish
  await signInAs(page, 'p7');
  await page.evaluate(() => F.prc({ id: 'pr1', ver: 'yes', consent: 'yes', privacy: 'yes', ip: 'yes', red: 'yes', dec: 'pass' }));
  await signInAs(page, 'p1');
  r = await page.evaluate(st => {
    const p = byId('projects', 'pr1');
    const v = pubVote(p);
    F.pubp({ id: 'pr1', ok: 'yes', req: 'yes', dec: 'yes', ev: 'yes' });
    const rels = pubRels(p);
    const a = pubRel(p);
    return { st, n: rels.length, ver: a.ver, desc: pubRelSnap(p).desc, purpose: a.purpose, vote: a.vote === v.id, supersedes: a.supersedes, old: rels[0].state, oldBy: rels[0].supersededBy === a.id };
  }, st);
  chk(r.st === 'chk' && r.n === 2 && r.ver === 2 && r.desc.startsWith('Draft B') && r.purpose === 'Share draft B with other programmes' && r.vote && r.supersedes === 'rel-pr1-1' && r.old === 'Superseded' && r.oldBy, 'approval of v2 publishes exactly v2 (not the later draft C); the new release supersedes the earlier one, which stays on record');

  // The file marked Public before the v2 vote is now released, pinned to its approved file version.
  r = await page.evaluate(k => {
    const p = byId('projects', 'pr1');
    const d = pubDocs(p).find(y => y.key === k);
    if (!d) return { has: false };
    const fl = fileGet(d.fid);
    const v0 = d.pinVer;
    if (fl) fileAddVersion(fl, { n: fl.n, mb: fl.mb, note: 'Later upload' });
    const d2 = pubDocs(p).find(y => y.key === k);
    return { has: true, pinned: !fl || (d2.pinVer === v0 && fl.ver === v0 + 1) };
  }, newKey);
  chk(r.has && r.pinned, 'a file in the released version is served at its approved file version, not a later upload');

  // Withdrawal: out of Public Projects, record kept as Withdrawn; the owner can publish the same approved version again.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    A.pubUnpublish({ id: 'pr1' });
    const w = pubRels(p).slice(-1)[0];
    const out = { pub: pubPublished(p), wState: w.state, wEnd: !!w.endedAt, n: pubRels(p).length, st: pubState(p) };
    F.pubp({ id: 'pr1', ok: 'yes', req: 'yes', dec: 'yes', ev: 'yes' });
    const a = pubRel(p);
    return { ...out, again: !!a && a.ver === 2 && a.id !== w.id && !a.supersedes, n2: pubRels(p).length, wKept: w.state === 'Withdrawn' };
  });
  chk(!r.pub && r.wState === 'Withdrawn' && r.wEnd && r.n === 2 && r.st === 'ok' && r.again && r.n2 === 3 && r.wKept, 'unpublishing marks the release Withdrawn and keeps it; republishing the same approval creates a new release of the same version');

  // Projects published before Release records existed get one on migration; an approval without a frozen version cannot publish.
  r = await page.evaluate(() => {
    const src = byId('projects', 'pr1');
    const v = { id: 'pvOld', q: 'Publish?', options: [...POLL_OPTIONS], votes: {}, eligibleSnap: [], rule: pollRule(null), opened: '2026-09-01T09:00', by: src.owner, closes: '2026-09-02T09:00', status: POLL_STATUS.pass, closedAt: '2026-09-02T09:00', result: 'Approved: legacy.' };
    const a = { ...JSON.parse(JSON.stringify(src)), id: 'prOldA', pub: { votes: [JSON.parse(JSON.stringify(v))], state: 'Published', publishedAt: '2026-09-03T09:00', publishedBy: src.owner, show: { req: true, dec: true, ev: true } } };
    const b = { ...JSON.parse(JSON.stringify(src)), id: 'prOldB', pub: { votes: [JSON.parse(JSON.stringify(v))] } };
    S.projects.push(a, b);
    pubMigrate();
    const A_ = byId('projects', 'prOldA');
    const B_ = byId('projects', 'prOldB');
    const ra = pubRel(A_);
    const out = { a: !!ra && ra.ver === 1 && !!ra.note && ra.at === '2026-09-03T09:00' && !('state' in A_.pub), bState: pubState(B_), bPub: pubPublished(B_) };
    S.projects = S.projects.filter(p => !['prOldA', 'prOldB'].includes(p.id));
    save();
    return out;
  });
  chk(r.a && r.bState === 'priv' && !r.bPub, 'earlier publications get a Release record marked as migrated; an approval that froze no version needs a new vote');

  // The project page shows the release record and history to the team.
  r = await page.evaluate(() => {
    go('project', { id: 'pr1' });
    const t = document.querySelector('main').innerText;
    return /Release record/.test(t) && /Earlier releases \(2\)/.test(t) && /Audience/.test(t) && /Purpose/.test(t);
  });
  chk(r, 'the project page shows the active Release record and earlier (superseded, withdrawn) releases');
}

// JF-61 (CAP-06 / CAP-13, amends BF-21): binding team decision plus a separately granted, dated, programme-scoped
// Publication/Release Authority check (consent, privacy, IP, redaction, exact version). The authority passes or returns
// for correction with reasons; it cannot change the decision or the version. Publish is refused until both pass.
async function releaseAuthoritySmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-61: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p1');

  // The seeded release predates the check and says so; Mary has no Release checks entry.
  let r = await page.evaluate(() => {
    const x = pubRel(byId('projects', 'pr1'));
    return { note: x.check === null && /before the Publication\/Release Authority check existed/.test(x.checkNote), nav: navItems().some(i => i[0] === 'relchecks') };
  });
  chk(r.note && !r.nav, 'the seeded release is marked as published before the check existed; people without the authority have no Release checks entry');

  // The team approves a corrected version: it waits for the check, and the owner's publish is refused.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    p.desc = 'Corrected summary for the release check.';
    save();
    F.pubv({ id: 'pr1', purpose: 'Share the corrected summary with other programmes', closes: pollDefaultClose() });
    const v = pubVote(p);
    v.eligibleSnap.forEach(pid => (v.votes[pid] = 0));
    pubClose(p, 'all', true);
    const st = pubState(p);
    const n = pubRels(p).length;
    F.pubp({ id: 'pr1', ok: 'yes', req: 'yes', dec: 'yes', ev: 'yes' });
    return { st, refused: pubRels(p).length === n, guard: G.pubPublish({ id: 'pr1' }) !== true, holders: raEligible(p, v), notified: S.notifs ? S.notifs.some(x => x.pid === 'p7' && x.route === 'relcheck') : null };
  });
  chk(r.st === 'chk' && r.refused && r.guard && r.holders.includes('p7') && !r.holders.includes('p1') && !r.holders.includes('p2'), 'after the binding team vote the release waits for the check; publish is refused until it passes; only independent holders are eligible');

  // Granting: the bundle needs dates and is audited; an Organization Admin grants it per programme.
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const a = byId('assign', 'a2');
    F.bund({ id: 'a2', b: ['Reviewer', 'Release Authority'], rvFrom: bundleWin(a, 'Reviewer') ? bundleWin(a, 'Reviewer').from : '2026-09-01', rvUntil: '2027-12-31' });
    const noDates = !a.bundles.includes('Release Authority');
    F.bund({ id: 'a2', b: ['Reviewer', 'Release Authority'], rvFrom: '2026-09-01', rvUntil: '2027-12-31', raFrom: '2026-11-01', raUntil: '2027-10-31' });
    return { noDates, granted: bundleActive(a, 'Release Authority'), audited: S.audit.some(x => /Publication\/Release Authority dates set/.test(x.a || x.action || x.t || '')) || JSON.stringify(S.audit).includes('Publication/Release Authority dates set'), nav: navItems().some(i => i[0] === 'relchecks') };
  });
  chk(r.noDates && r.granted && r.audited && r.nav, 'the authority is a granted bundle with an active window (no dates, no authority), the grant is audited, and holders get Release checks');

  // Recusal: Asha now holds the authority but stewards the project and could vote, so she cannot check it.
  await signInAs(page, 'p2');
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const v = pubVote(p);
    const n = (v.checks || []).length;
    F.prc({ id: 'pr1', ver: 'yes', consent: 'yes', privacy: 'yes', ip: 'yes', red: 'yes', dec: 'pass' });
    return { has: hasB('Release Authority'), can: raCan(p, v), why: raConflict(p, 'p2', v), n: (v.checks || []).length - n, st: pubState(p) };
  });
  chk(r.has && !r.can && /steward/.test(r.why) && r.n === 0 && r.st === 'chk', 'a holder who stewards (or could vote on) the project cannot check it');

  // Priya (independent holder): a return needs reasons; a pass needs every control; neither changes the decision.
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const v = pubVote(p);
    const before = JSON.stringify({ ver: v.ver, hash: v.hash, aud: v.aud, purpose: v.purpose, status: v.status, result: v.result, votes: v.votes });
    F.prc({ id: 'pr1', ver: 'yes', consent: 'yes', privacy: 'yes', ip: 'yes', dec: 'pass' }); // redaction not verified
    const partialPass = (v.checks || []).length;
    F.prc({ id: 'pr1', ver: 'yes', dec: 'return', reasons: '' });
    const noReason = (v.checks || []).length;
    F.prc({ id: 'pr1', ver: 'yes', privacy: 'yes', ip: 'yes', red: 'yes', dec: 'return', reasons: 'The residents’ summary names two residents; record their consent or redact the names.', purpose: 'Something else', aud: 'Open web' });
    const c = pubCheck(v);
    const after = JSON.stringify({ ver: v.ver, hash: v.hash, aud: v.aud, purpose: v.purpose, status: v.status, result: v.result, votes: v.votes });
    go('relchecks', {});
    const q = document.querySelector('main').innerText;
    return { partialPass, noReason, st: pubState(p), c: c && { status: c.status, consent: c.items.consent, by: c.by, ver: c.ver === v.ver }, same: before === after, queue: q.includes('Returned for correction') && q.includes(p.title) };
  });
  chk(r.partialPass === 0 && r.noReason === 0 && r.st === 'ret' && r.c && r.c.status === 'Returned' && r.c.consent === false && r.c.by === 'p7' && r.c.ver && r.same && r.queue, 'a pass needs every control and a return needs reasons; the return records the unverified control and leaves the decision, version, audience and purpose unchanged');

  // The owner cannot publish a returned release or re-vote an unchanged one; they resubmit with what was corrected.
  await signInAs(page, 'p1');
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const v = pubVote(p);
    const n = pubRels(p).length;
    const nv = p.pub.votes.length;
    F.pubp({ id: 'pr1', ok: 'yes', req: 'yes', dec: 'yes', ev: 'yes' });
    F.pubv({ id: 'pr1', purpose: 'x', closes: pollDefaultClose() });
    const refused = pubRels(p).length === n && p.pub.votes.length === nv;
    F.prs({ id: 'pr1', note: '' });
    const noNote = pubState(p);
    F.prs({ id: 'pr1', note: 'Both residents signed consent forms; recorded on the evidence item.' });
    go('project', { id: 'pr1' });
    const t = document.querySelector('main').innerText;
    return { refused, noNote, st: pubState(p), last: pubCheck(v).status, card: /Release check history/.test(t) && /Awaiting the release check/.test(t) };
  });
  chk(r.refused && r.noNote === 'ret' && r.st === 'chk' && r.last === 'Resubmitted' && r.card, 'a returned release cannot be published or re-voted unchanged; the owner resubmits it with what was corrected and the history shows on the project');

  // Expired authority grants nothing; with an active window Priya passes; then the owner publishes with the check on record.
  await signInAs(page, 'p7');
  r = await page.evaluate(() => {
    const a = byId('assign', 'a7');
    const keep = a.bundleDates['Release Authority'];
    a.bundleDates['Release Authority'] = { ...keep, until: '2026-01-31' };
    const expired = !hasB('Release Authority');
    const p = byId('projects', 'pr1');
    const n = pubVote(p).checks.length;
    F.prc({ id: 'pr1', ver: 'yes', consent: 'yes', privacy: 'yes', ip: 'yes', red: 'yes', dec: 'pass' });
    const blocked = pubVote(p).checks.length === n;
    a.bundleDates['Release Authority'] = keep;
    F.prc({ id: 'pr1', ver: 'yes', consent: 'yes', privacy: 'yes', ip: 'yes', red: 'yes', dec: 'pass' });
    return { expired, blocked, st: pubState(p) };
  });
  chk(r.expired && r.blocked && r.st === 'ok', 'an expired authority cannot check; an active, independent one passes the check');
  await signInAs(page, 'p1');
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    F.pubp({ id: 'pr1', ok: 'yes', req: 'yes', dec: 'yes', ev: 'yes' });
    const x = pubRel(p);
    go('publicproject', { id: 'pr1' });
    const t = document.querySelector('main').innerText;
    return { ver: x.ver, check: x.check && x.check.by === 'p7' && Object.values(x.check.items).every(Boolean), page: /Passed by Priya Nair/.test(t) };
  });
  chk(r.ver === 2 && r.check && r.page, 'once both have passed the owner publishes; the Release record and public page show the passed check');
}

// JF-62 (CAP-02 / CAP-11 / CAP-15): a majority vote cannot publish protected content without consent. Public files
// carry a declaration (identifies people / others' material; financial or confidential data). Named people consent;
// financial files are released only as a redacted version; testimony needs its Public grant; chat attachments are
// made Public only by their poster. A later decline or withdrawal removes the file from display; audit stays.
async function protectedContentSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-62: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p1');
  const voteCheckPublish = async (purpose, desc) => {
    await page.evaluate(([purpose, desc]) => {
      const p = byId('projects', 'pr1');
      p.desc = desc;
      save();
      F.pubv({ id: 'pr1', purpose, closes: pollDefaultClose() });
      const v = pubVote(p);
      v.eligibleSnap.forEach(pid => (v.votes[pid] = 0));
      pubClose(p, 'all', true);
    }, [purpose, desc]);
    await signInAs(page, 'p7');
    await page.evaluate(() => F.prc({ id: 'pr1', ver: 'yes', consent: 'yes', privacy: 'yes', ip: 'yes', red: 'yes', dec: 'pass' }));
    await signInAs(page, 'p1');
    await page.evaluate(() => F.pubp({ id: 'pr1', ok: 'yes', req: 'yes', dec: 'yes', ev: 'yes' }));
  };

  // Seeded release: declared files; the residents' summary carries its outside rights-holder consent as a reference.
  let r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const s = pubRelSnap(p);
    const res = s.files.find(f => /Residents-summary/.test(f.n));
    // evidence files keep their own release rules (JF-58); every other released file carries a declaration
    return { n: s.files.length, all: s.files.filter(f => !f.key.startsWith('ev:')).every(f => f.ctl), res: !!res && res.ctl.ident && !!res.ctl.ext, ref: pubRel(p).consents.some(c => /^File /.test(c.ref) && /residents’ association/.test(c.t)), changed: pubChanged(p) };
  });
  chk(r.n > 0 && r.all && r.res && r.ref && !r.changed, 'the seeded release carries each file’s declaration, and the rights-holder consent appears as a consent reference');

  // Chat attachments: only the poster makes them Public; the owner (a manager) no longer can.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const xs = docIndex(p).filter(d => d.src === 'Chat attachment' && !d.lock);
    const other = xs.find(d => d.by !== 'p1');
    const own = xs.find(d => d.by === 'p1');
    return { other: !!other, otherCan: other ? docCanVis(p, other) : null, ownCan: own ? docCanVis(p, own) : true };
  });
  chk(r.other && r.otherCan === false && r.ownCan, 'a chat attachment is made Public only by the person who posted it');

  // Making a file Public asks for the declaration; identified people must consent; financial data needs redaction.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const priv = docIndex(p).filter(d => !d.lock && !d.ev && d.h.docVis !== 'Public' && docCanVis(p, d));
    const a = priv[0];
    const b = priv[1];
    A.docVis({ id: 'pr1', k: a.key, v: 'Public' });
    const asked = !!UI.modal && /Publication declaration/.test(UI.modal.title) && a.h.docVis !== 'Public';
    UI.modal = null;
    F.dvd({ id: 'pr1', k: a.key, pub: 'yes', ident: 'yes', fin: 'no' }); // nobody named: refused
    const noHolder = a.h.docVis !== 'Public';
    F.dvd({ id: 'pr1', k: a.key, pub: 'yes', ident: 'yes', fin: 'no', holders: ['p10'] });
    F.dvd({ id: 'pr1', k: b.key, pub: 'yes', ident: 'no', fin: 'yes' });
    const A_ = docFind(p, a.key);
    const B_ = docFind(p, b.key);
    window.__jf62 = { a: a.key, b: b.key };
    return { asked, noHolder, aPub: A_.h.docVis === 'Public', aBlock: pcBlock(A_), bBlock: pcBlock(B_), excl: pubExcluded(p).map(x => x.d.key), notified: JSON.stringify(S).includes('asks your consent to publish') };
  });
  chk(r.asked && r.noHolder && r.aPub && r.aBlock === 'Awaiting consent' && r.bBlock === 'Needs a redacted version' && r.excl.length === 2 && r.notified, 'making a file Public asks for its declaration; a file identifying people waits for their consent and a financial file waits for a redacted version');
  const keys = await page.evaluate(() => window.__jf62);

  // Testimony evidence is left out without a Public release grant.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const e = pubEvidence(p)[0] || S.evidence.find(x => evProjects(x).includes(p) && x.docVis === 'Public');
    const t0 = e.type;
    e.type = 'I · Testimony / lived experience';
    const out = { inSnap: pubSnap(p).evidence.some(x => x.id === e.id), shown: pubShowable(p).some(d => d.ev === e.id) };
    e.type = t0;
    return { ...out, back: pubSnap(p).evidence.some(x => x.id === e.id) };
  });
  chk(!r.inSnap && !r.shown && r.back, 'testimony evidence is excluded from releases and public display without its Public release grant');

  // The team approves (unanimously) a new version: the protected files are not in it, even after check and publish.
  await voteCheckPublish('Share the updated summary', 'Summary v2');
  r = await page.evaluate(k => {
    const p = byId('projects', 'pr1');
    const s = pubRelSnap(p);
    return { ver: pubRel(p).ver, a: s.files.some(f => f.key === k.a), b: s.files.some(f => f.key === k.b), shownA: pubDocs(p).some(d => d.key === k.a) };
  }, keys);
  chk(r.ver === 2 && !r.a && !r.b && !r.shownA, 'a unanimous team vote, checked and published, still does not publish the file awaiting consent or the unredacted financial file');

  // Ana consents; a redacted version is uploaded. Both enter the next version — the financial file at its redacted version.
  await signInAs(page, 'p10');
  r = await page.evaluate(k => {
    go('fileconsent', {});
    const listed = document.querySelector('main').innerText.includes(docFind(byId('projects', 'pr1'), k.a).n);
    A.pcDecide({ id: 'pr1', k: k.a, v: 'ok' });
    return { listed, st: pcOf(docFind(byId('projects', 'pr1'), k.a)).holders[0].status };
  }, keys);
  chk(r.listed && r.st === 'Approved', 'the identified person sees the request under Publication consent and approves it');
  await signInAs(page, 'p1');
  r = await page.evaluate(k => {
    const p = byId('projects', 'pr1');
    const b = docFind(p, k.b);
    const fl = fileGet(b.fid);
    const v = fileAddVersion(fl, { n: 'redacted-' + fl.n, mb: fl.mb, note: 'Redacted' });
    Object.assign(b.h.pubCtl, { redVer: v.ver, redBy: 'p1', redAt: now() });
    save();
    return { a: pcBlock(docFind(p, k.a)), b: pcBlock(docFind(p, k.b)), red: v.ver, inV2: pubDocs(p).some(d => d.key === k.a) };
  }, keys);
  const red = r.red;
  chk(r.a === '' && r.b === '' && !r.inV2, 'after consent and redaction both files can be released, but only through a new version (not the published one)');
  await voteCheckPublish('Share the consented and redacted files', 'Summary v3');
  r = await page.evaluate(([k, red]) => {
    const p = byId('projects', 'pr1');
    const b = docFind(p, k.b);
    fileAddVersion(fileGet(b.fid), { n: 'unredacted-again.xlsx', mb: 1, note: 'Later unredacted upload' });
    const rel = pubRel(p);
    const fb = pubDocs(p).find(d => d.key === k.b);
    return { ver: rel.ver, a: pubDocs(p).some(d => d.key === k.a), bPin: fb && fb.pinVer === red, ref: rel.consents.some(c => /consent of Ana Lopez approved/.test(c.t)), redRef: rel.consents.some(c => /redacted version released/.test(c.t)), prev: pubRels(p).find(x => x.ver === 2).state };
  }, [keys, red]);
  chk(r.ver === 3 && r.a && r.bPin && r.ref && r.redRef && r.prev === 'Superseded', 'the corrected version supersedes the earlier one; the financial file is released only at its redacted version; consents are on the Release record');

  // Ana withdraws consent: the file leaves public display at once; the release, history and audit stay.
  await signInAs(page, 'p10');
  await page.evaluate(k => A.pcDecide({ id: 'pr1', k: k.a, v: 'wd' }), keys);
  await signInAs(page, 'p1');
  r = await page.evaluate(k => {
    const p = byId('projects', 'pr1');
    return { shown: pubDocs(p).some(d => d.key === k.a), active: pubRel(p).ver === 3, inSnap: pubRelSnap(p).files.some(f => f.key === k.a), hist: p.history.some(x => /taken off the public page/.test(x.t)), audit: JSON.stringify(S.audit).includes('Publication consent withdrawn') };
  }, keys);
  chk(!r.shown && r.active && r.inSnap && r.hist && r.audit, 'a later withdrawal of consent removes the file from public display straight away; the release record, history and audit remain');
}

// JF-64 (CAP-02 / CAP-05 / CAP-19): one audience list (Space, Project, Organization, Named Audience, All signed-in
// PHOENIX users; not the open web) across Documents, evidence, Harvests, wins and publication. Only released items
// reach the Explore board, and authorisation is checked before any title, count or snippet. Win approval and release
// are separate.
async function audienceSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-64: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p1');

  // One list, the same names everywhere; funder sharing is a Named Audience; nothing is the open web.
  let r = await page.evaluate(() => ({
    auds: AUDS,
    ev: REL_AUD.map(a => relGrantName({ aud: a, named: a === 'Named audience' ? 'Ward 7 residents’ association' : null })),
    hv: HV_AUD.map(hvAudLbl),
    pub: PUB_AUD,
    web: AUD_WEB,
  }));
  const okNames = s => /^(Space|Project|Organization|Named Audience|All signed-in PHOENIX users)\b/.test(s);
  chk(JSON.stringify(r.auds) === JSON.stringify(['Space', 'Project', 'Organization', 'Named Audience', 'All signed-in PHOENIX users']) && r.ev.every(okNames) && r.hv.every(okNames) && r.ev[0] === 'Organization' && /^Named Audience: the programme funder/.test(r.ev[2]) && r.ev[3] === 'All signed-in PHOENIX users' && /not the open web/i.test(r.pub) && /Not the open web/.test(r.web), 'one frozen audience list; evidence, Harvest and publication audiences all use it (funder = Named Audience; widest = all signed-in PHOENIX users, not the open web)');

  // Documents: explicit Space / Project / Organization; earlier Public files on the published project became Organization.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const rows = docIndex(p).filter(d => !d.ev && !d.lock && d.h.docVis === 'Public');
    const migrated = rows.length > 0 && rows.every(d => d.h.docAud === 'Organization'); // before this test changes one
    const f = docIndex(p).find(d => !d.lock && !d.ev && d.h.docVis === 'Public' && docCanVis(p, d));
    A.docVis({ id: 'pr1', k: f.key, v: 'Project' });
    window.__jf64 = f.key;
    return { migrated, set: docFind(p, f.key).h.docAud === 'Project' && docAudOf(docFind(p, f.key)) === 'Project', opts: DOC_AUD_OPTS.map(o => o[1].split(' — ')[0]) };
  });
  const fk = await page.evaluate(() => window.__jf64);
  chk(r.migrated && r.set && JSON.stringify(r.opts) === JSON.stringify(['Space', 'Project', 'Organization']), 'Documents offer Space, Project and Organization; files Public on the published project carried over as Organization');
  await signInAs(page, 'p11'); // in the programme, not on the project team
  r = await page.evaluate(k => {
    const p = byId('projects', 'pr1');
    const proj = docFind(p, k);
    const org = docIndex(p).find(d => !d.ev && !d.lock && d.h.docAud === 'Organization');
    return { team: docTeam(p), open: docCanOpen(p), proj: docSees(p, proj), org: !!org && docSees(p, org) };
  }, fk);
  chk(!r.team && r.open && !r.proj && r.org, 'a programme member outside the team sees Organization files but not Project files');

  // Wins: approval does not release. Release names an audience; the board shows it only to that audience.
  await signInAs(page, 'p1');
  r = await page.evaluate(() => {
    // a space Mary leads (approve and release are lead-only), and an onboarded programme member outside it
    const x = S.rooms.find(y => inCtx(y) && roomLead(y.id) === true);
    window.__jf64v = ['p3', 'p4', 'p13', 'p5'].find(pid => !memberOf(x, pid));
    x.wins = x.wins || [];
    x.wins.push({ t: 'Smoke win JF-64', status: 'Proposed', at: today(), release: null });
    A.winApprove({ r: x.id, t: 'Smoke win JF-64' });
    const w = x.wins.find(y => y.t === 'Smoke win JF-64');
    const approvedOnBoard = boardItems().some(i => i.t === 'Smoke win JF-64');
    F.wrel({ r: x.id, t: 'Smoke win JF-64', aud: 'Space' });
    save();
    window.__jf64r = x.id;
    return { status: w.status, approvedOnBoard, rel: w.rel && w.rel.aud, member: boardItems().some(i => i.t === 'Smoke win JF-64'), legacy: boardItems().some(i => i.k === 'win' && /Organization/.test(i.src)) };
  });
  const rid = await page.evaluate(() => window.__jf64r);
  const viewer = await page.evaluate(() => window.__jf64v);
  chk(r.status === 'Approved' && !r.approvedOnBoard && r.rel === 'Space' && r.member && r.legacy, 'approving a win does not release it; a release names its audience; earlier released wins count as Organization');
  await signInAs(page, viewer); // in the programme, not a member of that space
  r = await page.evaluate(rid => {
    const x = byId('rooms', rid);
    go('board', {});
    const all = boardItems();
    return { member: memberOf(x), inBoard: all.some(i => i.t === 'Smoke win JF-64'), inDom: document.querySelector('main').innerText.includes('Smoke win JF-64'), count: +(document.querySelector('[data-v="all"] .cnt') || {}).textContent === all.length };
  }, rid);
  chk(!r.member && !r.inBoard && !r.inDom && r.count, 'a Space-released win is not shown or counted for someone outside the space');
  await signInAs(page, 'p1');
  await page.evaluate(rid => {
    A.winRelOff({ r: rid, t: 'Smoke win JF-64' });
    F.wrel({ r: rid, t: 'Smoke win JF-64', aud: 'Named Audience', named: 'Ward council' });
  }, rid);
  await signInAs(page, viewer); // in the programme, not a member of that space
  const named = await page.evaluate(() => boardItems().some(i => i.t === 'Smoke win JF-64'));
  await signInAs(page, 'p1');
  r = await page.evaluate(rid => {
    A.winRelOff({ r: rid, t: 'Smoke win JF-64' });
    F.wrel({ r: rid, t: 'Smoke win JF-64', aud: 'Organization' });
    const w = byId('rooms', rid).wins.find(y => y.t === 'Smoke win JF-64');
    return { hist: (w.relHist || []).length, aud: w.rel.aud };
  }, rid);
  await signInAs(page, viewer); // in the programme, not a member of that space
  const orgSees = await page.evaluate(() => boardItems().some(i => i.t === 'Smoke win JF-64'));
  chk(!named && r.hist === 2 && r.aud === 'Organization' && orgSees, 'a Named Audience release never reaches the board; withdrawing keeps the history; an Organization release reaches the programme');

  // Released work on the board: published projects and All-users releases reach every programme; Organization releases
  // stay in their programme. Someone in another programme does not see this programme's Organization releases.
  r = await page.evaluate(() => {
    const items = boardItems();
    const orgEv = evReleasedTo('Internal').filter(e => evCtx(e) === ctxId() && !evReleasedTo('Public').includes(e));
    return { pub: items.some(i => i.k === 'rel' && i.t === pubRelSnap(byId('projects', 'pr1')).title), orgEv: orgEv.map(e => e.title), seen: orgEv.every(e => items.some(i => i.t === e.title)) };
  });
  const orgEvTitles = r.orgEv;
  chk(r.pub && r.seen, 'the board shows the published project and work released to the Organization in this programme');
  await signInAs(page, 'p18'); // another organisation's programme
  r = await page.evaluate(t => {
    const items = boardItems();
    return { pub: items.some(i => i.k === 'rel' && i.t === pubRelSnap(byId('projects', 'pr1')).title), leak: t.some(x => items.some(i => i.t === x)), win: items.some(i => i.t === 'Smoke win JF-64') };
  }, orgEvTitles);
  chk(r.pub && !r.leak && !r.win, 'in another programme the board shows work released to all signed-in PHOENIX users, but not this programme’s Organization releases');
}

// Reads a stored (uncompressed) ZIP, as the prototype writes it: { path: Buffer }.
function readZip(buf) {
  const out = {};
  let o = 0;
  while (o + 30 <= buf.length && buf.readUInt32LE(o) === 0x04034b50) {
    const sz = buf.readUInt32LE(o + 18);
    const nl = buf.readUInt16LE(o + 26);
    const xl = buf.readUInt16LE(o + 28);
    const name = buf.slice(o + 30, o + 30 + nl).toString('utf8');
    out[name] = buf.slice(o + 30 + nl + xl, o + 30 + nl + xl + sz);
    o += 30 + nl + xl + sz;
  }
  return out;
}
// JF-63 (CAP-15 / CAP-20; extends BF-22): exports show a preview of included objects/versions and what is left out,
// need a reason, recheck access and contents at generation, carry a manifest (text and Excel) with object, version and
// provenance, leave out unauthorised fields, and are logged with who/when/why/context.
async function exportControlSmoke(page, fails, ok) {
  const chk = (c, m) => (c ? ok : fails).push('JF-63: ' + m);
  await demoLogin(page, 'p2'); // fresh demo data
  await signInAs(page, 'p1');
  const grab = async (fn, arg) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate(fn, arg)]);
    return { name: dl.suggestedFilename(), zip: readZip(fs.readFileSync(await dl.path())) };
  };
  const wellFormed = async xmls => page.evaluate(xs => xs.every(x => !new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')), xmls);

  // Documents: the button opens a preview (nothing is downloaded yet) with object IDs, versions and provenance.
  let r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const nLog = () => (JSON.stringify(S.audit).match(/Export generated/g) || []).length;
    const a0 = nLog();
    A.docZip({ id: 'pr1' });
    const b = expBuild('docs', 'pr1');
    const unseen = docIndex(p).filter(d => (docVisOf(d) === 'Public' || d.h.docVis === 'Public') && !docSees(p, d));
    const txt = document.querySelector('.modal, [role=dialog]') ? document.querySelector('.modal, [role=dialog]').innerText : '';
    F.expx({ k: 'docs', id: 'pr1', sig: expSig(b), why: '' });
    return { title: UI.modal && UI.modal.title, txt: /Included \(\d+\)/.test(txt) && /Why are you exporting this/.test(txt), rows: b.rows.every(x => /^File |:/.test(x.obj) && /^v\d+/.test(x.ver) && x.prov), hidden: b.hidden === unseen.length && !unseen.some(u => b.rows.some(x => x.x && x.x.key === u.key)), noLog: nLog() === a0 };
  });
  chk(r.title === 'Export preview' && r.txt && r.rows && r.hidden && r.noLog, 'the export opens a preview of included objects with ID, version and provenance; files you cannot open are only counted; no reason, no export');

  // A change between preview and generation shows the preview again instead of exporting.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const sig = expSig(expBuild('docs', 'pr1'));
    const f = docIndex(p).find(d => !d.lock && !d.ev && d.h.docVis !== 'Public' && docSees(p, d));
    f.h.docVis = 'Public';
    save();
    const nLog = () => (JSON.stringify(S.audit).match(/Export generated/g) || []).length;
    const a0 = nLog();
    F.expx({ k: 'docs', id: 'pr1', sig, why: 'Sharing the survey files with the ward council' });
    const txt = document.querySelector('.modal, [role=dialog]').innerText;
    return { again: /changed since the preview/.test(txt), noLog: nLog() === a0 };
  });
  chk(r.again && r.noLog, 'contents are rebuilt at generation; if they changed since the preview, the preview is shown again and nothing is exported');

  // Generate: ZIP with the files, MANIFEST.txt and a valid MANIFEST.xlsx; logged with who/why/context.
  let g = await grab(() => {
    const b = expBuild('docs', 'pr1');
    F.expx({ k: 'docs', id: 'pr1', sig: expSig(b), why: 'Sharing the survey files with the ward council' });
  });
  let names = Object.keys(g.zip);
  let man = (g.zip[names.find(n => n.endsWith('/MANIFEST.txt'))] || '').toString();
  let xl = g.zip[names.find(n => n.endsWith('/MANIFEST.xlsx'))];
  let parts = xl ? readZip(xl) : {};
  let xmlOk = xl ? await wellFormed(Object.values(parts).map(b => b.toString())) : false;
  r = await page.evaluate(() => JSON.stringify(S.audit.filter(x => JSON.stringify(x).includes('Export generated'))));
  chk(/Export ID: ex/.test(man) && /Reason: Sharing the survey files/.test(man) && /Exported by: Mary Ellis/.test(man) && /Programme: /.test(man) && /Included \| File /.test(man) && ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].every(p => parts[p]) && xmlOk && parts['xl/worksheets/sheet1.xml'].toString().includes('Object ID') && names.length >= 3 && /Export generated/.test(r) && /reason: Sharing the survey files/.test(r) && /Mary Ellis/.test(r), 'the ZIP holds the files, MANIFEST.txt and a well-formed MANIFEST.xlsx with export ID, exporter, programme, reason, object IDs and versions; the export is logged with who and why');

  // Public Projects: only the released version; a file taken out of public view since release is left out, with the reason.
  r = await page.evaluate(() => {
    const p = byId('projects', 'pr1');
    const s = pubRelSnap(p);
    const f = docIndex(p).find(d => !d.ev && s.files.some(x => x.key === d.key));
    f.h.docVis = 'Private';
    save();
    const b = expBuild('pub', 'pr1');
    const out = b.rows.find(x => x.name === s.files.find(y => y.key === f.key).n && !x.inc);
    return { n: b.rows.length === s.files.length, out: !!out && /No longer shown publicly/.test(out.why), vers: b.rows.every(x => s.files.some(y => 'v' + y.ver === x.ver)), rel: /^Release rel-/.test(b.rel), fname: f.n, fexc: b.fields.exc.length > 0 };
  });
  const gone = r.fname;
  chk(r.n && r.out && r.vers && r.rel && r.fexc, 'the Public Projects export lists the released version only; files no longer public are left out with the reason; team-only fields are left out');
  g = await grab(() => {
    const b = expBuild('pub', 'pr1');
    F.expx({ k: 'pub', id: 'pr1', sig: expSig(b), why: 'Archiving the public release for the programme report' });
  });
  names = Object.keys(g.zip);
  man = (g.zip[names.find(n => n.endsWith('/MANIFEST.txt'))] || '').toString();
  chk(!names.some(n => n.endsWith('/' + gone)) && new RegExp('Left out \\| File .*' + gone.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(man) && /Version: Release rel-/.test(man), 'the generated Public Projects ZIP leaves the withdrawn file out and records it in the manifest with the release version');

  // Repository: a real export; content is left out where recording consent is missing; non-members cannot export.
  await signInAs(page, 'p2');
  g = await grab(() => {
    A.repoExport({ id: 'rc4' });
    const b = expBuild('rec', 'rc4');
    F.expx({ k: 'rec', id: 'rc4', sig: expSig(b), why: 'Records request from the programme lead' });
  });
  names = Object.keys(g.zip);
  man = (g.zip[names.find(n => n.endsWith('/MANIFEST.txt'))] || '').toString();
  xl = g.zip[names.find(n => n.endsWith('/MANIFEST.xlsx'))];
  parts = xl ? readZip(xl) : {};
  chk(names.some(n => n.endsWith('/record-metadata.txt')) && !names.some(n => n.endsWith('/record-content.txt')) && /Left out \| Record rc4 \| Record content/.test(man) && /recording consent is missing/.test(man) && !!parts['xl/worksheets/sheet2.xml'] && parts['xl/worksheets/sheet2.xml'].toString().includes('Retention'), 'the Repository export is real: authorised metadata in text and Excel, with the record content left out because recording consent is missing');
  await signInAs(page, 'p9');
  r = await page.evaluate(() => ({ sees: repoSees(byId('records', 'rc4')), deny: expBuild('rec', 'rc4').deny, guard: G.repoExport({ id: 'rc4' }) }));
  chk(!r.sees && !!r.deny && r.guard !== true, 'someone who cannot see a record cannot preview or generate its export');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
