// ---------- PUBLIC PROJECTS: publishing an approved project, after a team vote ----------
// 1. Only an accepted project is eligible. 2. Its owner or steward asks the project team to vote: one eligible
// member = one vote, with the programme's voting threshold, quorum and window (the same rules as Circle votes,
// frozen when the vote opens). 3. If the team approves, the project owner — and only the owner — publishes it.
// A published project is listed in Public Projects for every signed-in user, with only what was made public:
// its details, the parts the owner chose to show (requirements, decisions, evidence) and the files explicitly
// marked Public in Documents. Private files, Rope Team content (ROPE_TEAM_ONLY) and locked evidence never appear.
// Unpublishing withdraws the release; the approval stands, so the owner can publish the same approved version again.
// JF-60 (CAP-02 / CAP-13 / CAP-15, amends BF-21): the vote approves one exact version, for one audience and purpose.
// Opening the vote freezes the version: everything the public page can show (details, requirements, decisions,
// evidence, and each Public file pinned to its file version). Publishing creates a Release record (object ID,
// version, audience, purpose, the approving vote, consent references, date and state: Active, Withdrawn or
// Superseded) and Public Projects shows that frozen version, never the live project. Changes made after the vote
// need a new vote; a corrected version, once approved and published, supersedes the earlier release. Withdrawn and
// superseded releases stay on record.
// JF-61 (CAP-06 / CAP-13, amends BF-21): Binding decision plus Publication/Release Authority check. The team's binding
// vote decides whether to release the exact version; a separately granted, dated, programme-scoped Release Authority
// then checks consent, privacy, IP, redaction and the exact version. The authority passes the check or returns it for
// correction with reasons; it cannot change the decision, choose another version or overturn the vote. A holder never
// checks a project they own, steward or were eligible to vote on. Publish is refused until both have passed.
const PUB_ST = { na: 'Not eligible', priv: 'Private', vote: 'Team vote open', chk: 'Approved — awaiting release check', ret: 'Returned for correction', ok: 'Approved and checked — ready to publish', no: 'Not approved', pub: 'Published' };
const PUB_PILL = { na: 'p-grey', priv: 'p-grey', vote: 'p-amber', chk: 'p-amber', ret: 'p-red', ok: 'p-teal', no: 'p-red', pub: 'p-green' };
const RA = 'Release Authority';
// What the authority verifies. Each must be confirmed to pass; any can be the reason for a return.
const RA_ITEMS = [
  ['ver', 'Exact version', 'What will be released is the version the team approved, for the stated audience and purpose.'],
  ['consent', 'Consent', 'Participants and rights holders who are identifiable or whose material is used have consented where needed.'],
  ['privacy', 'Privacy', 'No personal or sensitive information goes beyond what consent and the audience allow.'],
  ['ip', 'Intellectual property', 'The team has the right to share the material, and third-party or community IP is respected.'],
  ['red', 'Redaction', 'Financial, personal and other restricted details are removed or redacted where needed.'],
];
const PUB_AUD = 'All signed-in PHOENIX users (Public Projects) — not the open web';
const REL_PILL = { Active: 'p-green', Withdrawn: 'p-grey', Superseded: 'p-amber' };
const PUB_SHOW = () => [
  ['req', 'Project requirements', 'The project summary and its sections: problem, objectives, requirements and scope, skills, risks, plan.'],
  ['dec', 'Decisions', 'Decisions recorded in its Circles and approved decisions in its ' + WL() + 's. Rope Team content is never shown.'],
  ['ev', 'Evidence', 'Evidence items marked Public in Documents.'],
];
const pubOf = p => (p && p.pub) || { votes: [] };
const pubVote = p => (pubOf(p).votes || []).slice(-1)[0] || null;
const pubOpen = p => {
  const v = pubVote(p);
  return v && v.status === 'Open' ? v : null;
};
const pubEligible = p => !!p && p.status === 'Accepted';
// JF-60: Release records and frozen versions
const pubRels = p => pubOf(p).releases || [];
const pubRel = p => pubRels(p).find(r => r.state === 'Active') || null;
const pubVerOf = (p, n) => (pubOf(p).versions || []).find(x => x.ver === n) || null;
const pubRelSnap = p => {
  const r = pubRel(p);
  const v = r && pubVerOf(p, r.ver);
  return v ? v.snap : null;
};
const pubPublished = p => !!p && pubEligible(p) && !!pubRelSnap(p);
const verLbl = x => (x && x.ver ? 'v' + x.ver + ' · ' + String(x.hash || '').slice(0, 6) : '—');
// An approval counts only if it froze a version (votes opened before JF-60 did not).
const pubApproved = v => !!v && v.status === POLL_STATUS.pass && !!v.ver;
// JF-61: the authority check on an approved vote. v.checks holds every step in order (Passed, Returned, Resubmitted);
// the last one is the current state. A check applies only to the version the vote froze.
const pubCheck = v => (v && (v.checks || []).slice(-1)[0]) || null;
const pubCheckPassed = v => {
  const c = pubCheck(v);
  return !!c && c.status === 'Passed' && c.ver === v.ver && c.hash === v.hash;
};
function pubState(p) {
  if (!pubEligible(p)) return 'na';
  const v = pubVote(p);
  if (v && v.status === 'Open') return 'vote';
  const live = pubPublished(p);
  // An approved version not yet released (a first release, a corrected version, or a re-release after withdrawal)
  // goes through the release check before the owner can publish it.
  if (pubApproved(v) && !(live && pubRels(p).some(r => r.vote === v.id))) {
    const c = pubCheck(v);
    return pubCheckPassed(v) ? 'ok' : c && c.status === 'Returned' ? 'ret' : 'chk';
  }
  if (live) return 'pub';
  if (!v) return 'priv';
  if (v.status === POLL_STATUS.pass) return 'priv'; // approved before versions were frozen (JF-60): needs a new vote
  return 'no';
}
const pubPill = p => {
  const s = pubPublished(p) ? 'pub' : pubState(p);
  return `<span class="pill ${PUB_PILL[s]} pub-pill">${ic(s === 'pub' ? 'globe' : s === 'vote' ? 'vote' : s === 'ok' ? 'check' : s === 'chk' || s === 'ret' ? 'alert' : 'lock', 12)}${PUB_ST[s]}</span>`;
};
// ---- JF-61: who may check. An active Release Authority in the project's programme, independent of the project.
const raConflict = (p, pid, v) => {
  if (!p) return 'no project';
  if (p.owner === pid) return 'you own this project';
  if ((p.stewards || []).includes(pid)) return 'you steward this project';
  if (v && (v.eligibleSnap || []).includes(pid)) return 'you were eligible to vote on this release';
  return '';
};
const raHolders = c => [...new Set(S.assign.filter(a => a.ctx === c && bundleActive(a, RA)).map(a => a.pid))];
const raCan = (p, v) => !!p && !!v && hasB(RA) && inCtx(p) && !raConflict(p, myId(), v);
// Holders who could check this project's approved vote (used for notifications and the "no one can check" warning).
const raEligible = (p, v) => raHolders(p.ctx).filter(pid => !raConflict(p, pid, v));
// A return: which controls were not verified, and why.
const raReasons = c => {
  const miss = RA_ITEMS.filter(([k]) => !(c.items || {})[k]).map(([, l]) => l);
  return (miss.length ? 'Not verified: ' + miss.join(', ') + '. ' : '') + 'Reasons: “' + h(c.reasons || '') + '”';
};
const raHist = v => {
  const cs = (v && v.checks) || [];
  return cs.length
    ? `<details class="pub-hist"><summary>Release check history (${cs.length})</summary>${cs
        .slice()
        .reverse()
        .map(c => `<p class="cap">${fmt(c.at)} · <b>${h(c.status)}</b> by ${nm(c.by)} · ${verLbl(c)}${c.status === 'Returned' ? ' · ' + raReasons(c) : c.status === 'Resubmitted' ? ' · “' + h(c.note) + '”' : ''}</p>`)
        .join('')}</details>`
    : '';
};
// After a return, a new vote makes sense only if the project changed from the version the team approved.
const pubRevote = p => {
  const v = pubVote(p);
  return pubState(p) === 'ret' && pubOpener(p) && !!v && pubHash(pubSnap(p)) !== v.hash;
};
// The project team that votes: the owner and the active members of its Circles, Rope Teams and Action Rooms.
// As in Circle votes, Observers, facilitators and members set as non-voting do not vote.
const pubVoters = p => {
  const sp = docSpaces(p);
  const out = new Set([p.owner]);
  [
    ['circles', sp.circles],
    ['ropes', sp.ropes],
    ['rooms', sp.rooms],
  ].forEach(([k, list]) =>
    list.forEach(o =>
      (o.members || []).forEach(m => {
        const r = spaceRole(k, o, m.pid);
        if (r && !['Observer', 'Facilitator'].includes(r) && !m.nonVoting) out.add(m.pid);
      }),
    ),
  );
  return [...out].filter(pid => byId('people', pid));
};
const PUB_MIN_VOTERS = 2;
const pubOpener = p => pubEligible(p) && inCtx(p) && (p.owner === myId() || (role() === 'F' && p.stewards.includes(myId())));
const pubCanVote = (p, v) => !!v && v.status === 'Open' && v.eligibleSnap.includes(myId());
const pubCanUnpublish = p => pubPublished(p) && inCtx(p) && (p.owner === myId() || (role() === 'F' && p.stewards.includes(myId())) || role() === 'A');
// Only files explicitly marked Public, never locked ones (Rope Team files, unapproved or sensitive evidence).
// JF-62: testimony / lived-experience evidence is public only with a Public release grant, which needs the approval
// of the people it identifies (JF-58).
const pubEvOk = e => !!e && (!relIdentFixed(e) || !!evClear(e, 'Public'));
const pubPublicDocs = p => docIndex(p).filter(d => !d.lock && d.h.docVis === 'Public');
// Files that can enter a release version now: declared, consented, and (financial data) redacted (documents.js pcBlock).
const pubLiveDocs = p => pubPublicDocs(p).filter(d => (d.ev ? pubEvOk(byId('evidence', d.ev)) : !pcBlock(d)));
// Public files left out of a new version, with the reason.
const pubExcluded = p => pubPublicDocs(p).map(d => ({ d, why: d.ev ? (pubEvOk(byId('evidence', d.ev)) ? '' : 'Testimony without a Public release grant') : pcBlock(d) })).filter(x => x.why);
const pubExclHtml = p => {
  const x = pubExcluded(p);
  return x.length ? banner('warn', x.length + ' Public file' + (x.length === 1 ? ' is' : 's are') + ' left out of the version', 'A team vote cannot publish protected content without consent. ' + x.map(y => '“' + h(y.d.n) + '”: ' + h(y.why.toLowerCase())).join('; ') + '.') : '';
};
// Still showable after release: Public, not locked, and no consent declined or withdrawn since (a release never widens).
const pubShowable = p => pubPublicDocs(p).filter(d => (d.ev ? pubEvOk(byId('evidence', d.ev)) : !pcPulled(d)));
// JF-60: the released files are the ones in the released version, each at its frozen file version. A file made
// Private, locked or removed since then drops out (a release never shows more than was approved, and never more
// than is Public now); a file marked Public after the vote never appears without a new vote.
const pubDocs = p => {
  const s = pubRelSnap(p);
  if (!s) return [];
  const live = new Map(pubShowable(p).map(d => [d.key, d]));
  return s.files.filter(f => live.has(f.key)).map(f => ({ ...live.get(f.key), n: f.n, mb: f.mb, pinVer: f.ver }));
};
const pubShow = (p, k) => ((pubRel(p) || {}).show || {})[k] !== false;
const pubEvidence = p => S.evidence.filter(e => evProjects(e).includes(p) && e.docVis === 'Public' && !evDocLock(e) && pubEvOk(e));
// Decisions from the project's Circles (all recorded decisions) and Action Rooms (approved ones). Never Rope Teams.
const pubDecisions = p => {
  const sp = docSpaces(p);
  return [...sp.circles.flatMap(c => (c.decisions || []).map(x => ({ t: x.t, at: x.at, by: x.by, sp: c }))), ...sp.rooms.flatMap(r => (r.decisions || []).filter(x => x.state === 'Approved').map(x => ({ t: x.t, at: x.at, by: x.owner ? 'Owner ' + P(x.owner).name : '', sp: r })))].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
};
// ---- JF-60: the exact version a vote approves
const pubNowIn = p => {
  const here = projHere(p);
  return p.stage === 'Closed' ? 'Closed' : p.stage === 'Final review' ? 'Final review' : here ? projRoomLabel(here) : '—';
};
// Everything the public page can show, as it is now. Each Public file is pinned to its stored file version (JF-53).
function pubSnap(p) {
  return {
    id: p.id,
    title: p.title,
    type: p.type,
    country: p.country || '',
    area: p.area || '',
    ctx: p.ctx,
    tags: [...(p.tags || [])],
    desc: p.desc || '',
    owner: p.owner,
    stewards: [...(p.stewards || [])],
    sections: (p.sections || []).map((s, i) => ({ i, text: ((s && s.text) || '').trim(), st: (s && s.st) || '' })).filter(s => s.text && s.st !== 'Rejected'),
    decisions: pubDecisions(p).map(x => ({ t: x.t, at: x.at || '', by: x.by || '', sp: x.sp.name })),
    evidence: pubEvidence(p).map(e => ({ id: e.id, title: e.title, type: e.type, owner: e.owner, review: e.review, ver: evVer(e) })),
    files: pubLiveDocs(p).map(pubSnapFile),
  };
}
// JF-62: a file with financial/confidential data is frozen at its redacted version; its consent declaration is frozen too.
function pubSnapFile(d) {
  const c = !d.ev && d.h.pubCtl;
  const fl = d.fid && fileGet(d.fid);
  const rv = c && c.fin && c.redVer && fl && fl.versions.find(x => x.ver === c.redVer);
  return {
    key: d.key,
    fid: d.fid || null,
    ver: rv ? rv.ver : d.ver || 1,
    n: rv ? rv.n : d.n,
    mb: rv ? (rv.mb == null ? null : rv.mb) : d.mb == null ? null : d.mb,
    by: d.by || null,
    at: d.at || '',
    ...(c ? { ctl: { ident: c.ident, holders: c.holders.map(y => ({ pid: y.pid, status: y.status, at: y.at })), ext: c.ext ? { ...c.ext } : null, fin: c.fin, redacted: !!rv } } : {}),
  };
}
// A short fingerprint of a version's content, so two versions with the same content share one version number.
const pubHash = s => {
  const t = JSON.stringify(s);
  let x = 5381;
  for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) >>> 0;
  return x.toString(16).padStart(8, '0');
};
const PUB_PARTS = [
  ['project details', s => [s.title, s.type, s.country, s.area, s.ctx, s.tags, s.desc, s.owner, s.stewards]],
  ['requirements', s => s.sections],
  ['decisions', s => s.decisions],
  ['evidence', s => s.evidence],
  ['Public files', s => s.files],
];
// What differs between two versions, by part of the public page.
const pubDiff = (a, b) => PUB_PARTS.filter(([, f]) => JSON.stringify(f(a)) !== JSON.stringify(f(b))).map(([l]) => l);
const pubSnapSum = s => [s.sections.length + ' requirement section' + (s.sections.length === 1 ? '' : 's'), s.decisions.length + ' decision' + (s.decisions.length === 1 ? '' : 's'), s.evidence.length + ' evidence item' + (s.evidence.length === 1 ? '' : 's'), s.files.length + ' Public file' + (s.files.length === 1 ? '' : 's')].join(' · ');
// The version number the project would get now: an existing one with the same content, else the next.
const pubNextVer = p => {
  const hash = pubHash(pubSnap(p));
  const vs = pubOf(p).versions || [];
  const x = vs.find(y => y.hash === hash);
  return { ver: x ? x.ver : vs.length + 1, hash };
};
// Freezes the current content as an immutable version (or returns the identical one already on record).
function pubFreeze(p, at, by) {
  const snap = pubSnap(p);
  const hash = pubHash(snap);
  p.pub = pubOf(p);
  const vs = (p.pub.versions = p.pub.versions || []);
  const x = vs.find(y => y.hash === hash);
  if (x) return x;
  const v = { ver: vs.length + 1, hash, at: at || now(), by: by || myId(), snap };
  vs.push(v);
  return v;
}
// The live project differs from the released version: a corrected version can be put to the team.
const pubChanged = p => {
  const r = pubRel(p);
  return !!r && pubHash(pubSnap(p)) !== r.hash;
};
const pubCanCorrect = p => pubState(p) === 'pub' && pubOpener(p) && pubChanged(p);
// Consent references held on the release, as recorded when it was made: the publisher's confirmation and, for each
// released evidence item, its right-to-share record and its Public release grant (JF-58), if any.
const pubConsents = (snap, by, at) => [
  { ref: 'Publisher', t: 'Confirmed that what is released may be shared outside the project team', by, at },
  ...snap.evidence.map(x => {
    const e = byId('evidence', x.id);
    const r = e && e.rights;
    const g = e && evClear(e, 'Public');
    return {
      ref: 'Evidence ' + x.id,
      t: '“' + x.title + '” v' + x.ver + ': ' + (r ? 'right to share confirmed by ' + P(r.by).name + ' on ' + fmt(r.at) + (r.consent ? '; consent of the people named or shown confirmed' : '') : 'no right-to-share record') + '; ' + (g ? 'Public release grant of ' + fmt(g.at) : 'no Public release grant'),
      by: r ? r.by : null,
      at: r ? r.at : null,
    };
  }),
  // JF-62: each released file's consent and redaction, as frozen in the version
  ...snap.files
    .filter(f => f.ctl && (f.ctl.ident || f.ctl.fin))
    .map(f => ({
      ref: 'File ' + (f.fid || f.key),
      t: '“' + f.n + '” v' + f.ver + ': ' + [f.ctl.ident ? [...f.ctl.holders.map(y => 'consent of ' + P(y.pid).name + ' ' + String(y.status).toLowerCase() + (y.at ? ' ' + fmt(y.at) : '')), f.ctl.ext ? 'outside rights-holder ' + f.ctl.ext.name + ', written consent: ' + f.ctl.ext.how : ''].filter(Boolean).join('; ') : '', f.ctl.fin ? 'redacted version released' : ''].filter(Boolean).join('; '),
      by: null,
      at: null,
    })),
];
const relStateLine = r =>
  r.state === 'Active' ? 'Active since ' + fmt(r.at) : r.state === 'Withdrawn' ? 'Withdrawn ' + fmt(r.endedAt) + ' by ' + nm(r.endedBy) : 'Superseded by ' + h(r.supersededBy) + ' on ' + fmt(r.endedAt);
// The Release record, as a definition list.
const relDl = (p, r) =>
  dl([
    ['Release', h(r.id) + ' ' + `<span class="pill ${REL_PILL[r.state]}">${h(r.state)}</span>`],
    ['Object', 'Project ' + h(r.obj)],
    ['Version', verLbl(r) + ' (frozen ' + fmt((pubVerOf(p, r.ver) || {}).at) + ')'],
    ['Audience', h(r.aud)],
    ['Purpose', h(r.purpose)],
    ['Approval', 'Team vote ' + h(r.vote) + ' · ' + h(r.approval)],
    ['Consent references', `<ul class="pub-cons">${r.consents.map(c => `<li><b>${h(c.ref)}</b>: ${h(c.t)}${c.ref === 'Publisher' ? ' — ' + nm(c.by) + ', ' + fmt(c.at) : ''}</li>`).join('')}</ul>`],
    ['Release check', r.check ? 'Passed by ' + nm(r.check.by) + ' (Publication/Release Authority) on ' + fmt(r.check.at) + ' · verified: ' + RA_ITEMS.map(([, l]) => l).join(', ') : h(r.checkNote || 'None')],
    ['Released', fmt(r.at) + ' by ' + nm(r.by) + (r.supersedes ? ' · supersedes ' + h(r.supersedes) : '')],
    ['State', relStateLine(r)],
    ...(r.note ? [['Note', h(r.note)]] : []),
  ]);
const pubTeamNotify = (p, t, r = 'project', prm) =>
  [...new Set([p.owner, ...p.stewards, ...pubVoters(p)])].filter(x => x !== myId()).forEach(x => notify(x, t, r, prm || { id: p.id }));

// ---- the "Public sharing" card on the project page
function pubCard(p, force) {
  if (!p || p.status === 'Draft' || !(force || projParty(p) || pubVoters(p).includes(myId()))) return '';
  const s = pubState(p);
  const v = pubVote(p);
  const own = p.owner === myId();
  const steps = [
    ['Team vote', s === 'vote' ? 'cur' : ['chk', 'ret', 'ok', 'pub'].includes(s) ? 'done' : 'todo'],
    ['Release check', ['chk', 'ret'].includes(s) ? 'cur' : ['ok', 'pub'].includes(s) ? 'done' : 'todo'],
    ['Owner publishes', s === 'pub' ? 'done' : s === 'ok' ? 'cur' : 'todo'],
    ['In Public Projects', s === 'pub' ? 'done' : 'todo'],
  ];
  const track = `<ol class="pub-steps">${steps.map(([t, st], i) => `<li class="is-${st}"><span class="n">${st === 'done' ? ic('check', 12) : i + 1}</span>${t}</li>`).join('')}</ol>`;
  let body = '';
  let act = '';
  const rel = pubRel(p);
  // JF-60: what the vote froze — version, audience and purpose
  const frozen = x => (x && x.ver ? dl([['Version', verLbl(x) + ' · ' + pubSnapSum(pubVerOf(p, x.ver).snap)], ['Audience', h(x.aud)], ['Purpose', h(x.purpose)]]) : '');
  const since = (x, tail) => {
    const vr = x && pubVerOf(p, x.ver);
    const d = vr ? pubDiff(vr.snap, pubSnap(p)) : [];
    return d.length ? banner('info', 'Changed since ' + verLbl(x) + ' was approved', 'The ' + d.join(', ') + ' changed after the vote. Those changes are not part of ' + verLbl(x) + '; ' + (tail || 'publishing them needs a new vote') + '.') : '';
  };
  if (s === 'na') body = '<p class="cap">Public sharing opens once the project is accepted.</p>';
  if (s === 'priv' || s === 'no') {
    const n = pubVoters(p).length;
    const legacy = v && v.status === POLL_STATUS.pass && !v.ver;
    body =
      (s === 'no' ? banner('warn', 'The team did not approve publication', h(v.result) + ' You can open a new vote, for example after changing what is marked Public.') : legacy ? banner('info', 'A new vote is needed', 'The earlier approval did not freeze an exact version, audience and purpose, so it cannot be used to publish.') : '<p class="cap">Only the project team sees this project. To list it in Public Projects, the team approves an exact version for a stated audience and purpose by vote, then the owner publishes that version.</p>') +
      (n < PUB_MIN_VOTERS ? banner('info', 'Not enough voters yet', 'A team vote needs at least ' + PUB_MIN_VOTERS + ' eligible members. Invite people to the project’s Circle, Rope Team or ' + WL() + ' first.') : '');
    if (pubOpener(p)) act = `<button type="button" class="btn btn-p btn-sm" data-a="pubVoteNew" data-id="${p.id}" ${n < PUB_MIN_VOTERS ? 'disabled' : ''}>${ic('vote', 14)}${s === 'no' || legacy ? 'Open a new vote' : 'Ask the team to vote'}</button>`;
  }
  if (s === 'vote') {
    const tl = tally(null, v);
    const mine = v.votes[myId()];
    body =
      (rel ? banner('info', verLbl(rel) + ' stays published', 'This vote is on a corrected version. Release ' + h(rel.id) + ' stays in Public Projects until a corrected version is approved and published.') : '') +
      `<div class="pub-vote"><b>${h(v.q)}</b>${v.desc ? `<p class="cap">${h(v.desc)}</p>` : ''}${frozen(v)}<p class="cap">Opened by ${nm(v.by)} · closes ${fmt(v.closes)} · ${tl.voted} of ${tl.eligible} eligible voted · needs ${tl.threshold}% “${h(v.options[0])}” with ${tl.quorum}% quorum</p>` +
      (pubCanVote(p, v) ? `<div class="pub-opts" role="group" aria-label="Your vote">${v.options.map((o, i) => `<button type="button" class="btn btn-sm ${mine === i ? 'btn-p' : 'btn-s'}" data-a="pubCast" data-id="${p.id}" data-i="${i}" aria-pressed="${mine === i}">${mine === i ? ic('check', 14) : ''}${h(o)}</button>`).join('')}</div><span class="cap">${mine != null ? 'You voted “' + h(v.options[mine]) + '”. You can change it until the vote closes.' : 'You have one vote.'}</span>` : '<span class="cap">You are not an eligible voter on this vote.</span>') +
      `</div>`;
    if (pubOpener(p)) act = CB('Close the vote now', 'pubCloseNow', { id: p.id }, 'Close the vote now? It is decided on the votes cast so far (' + tl.voted + ' of ' + tl.eligible + ').', 'btn-s btn-sm', 'Close vote');
  }
  // JF-61: approved by the team, waiting for (or returned by) the Publication/Release Authority
  if (s === 'chk' || s === 'ret') {
    const c = pubCheck(v);
    const elig = raEligible(p, v);
    body =
      banner('ok', 'The team approved ' + verLbl(v) + (rel ? ', a corrected version' : ''), h(v.result)) +
      frozen(v) +
      (s === 'chk'
        ? banner('info', 'Awaiting the release check', 'A Publication/Release Authority now checks consent, privacy, IP, redaction and the exact version. They can pass the check or return it for correction with reasons; they cannot change the team decision or the version.' + (c && c.status === 'Resubmitted' ? ' Resubmitted by ' + nm(c.by) + ' on ' + fmt(c.at) + ': “' + h(c.note) + '”.' : '') + (elig.length ? '' : ' No one in this programme can check it yet: an Organization Admin grants the Release Authority to someone outside the project team.'))
        : banner('warn', 'Returned for correction by ' + nm(c.by) + ' on ' + fmt(c.at), raReasons(c) + '. Correct it, then resubmit it for the check. If the correction changes the project, the team votes on the corrected version instead.')) +
      (rel ? '<p class="cap">' + verLbl(rel) + ' stays published until this version is checked and published.</p>' : '') +
      since(v) +
      raHist(v);
    if (raCan(p, v)) act = L(ic('check', 14) + 'Do the release check', 'relcheck', { id: p.id }, 'btn btn-p btn-sm');
    else if (s === 'ret' && pubOpener(p)) {
      const n = pubVoters(p).length;
      act = B('Resubmit for the release check', 'pubResub', { id: p.id }, 'btn-p btn-sm') + (pubRevote(p) ? `<button type="button" class="btn btn-s btn-sm" data-a="pubVoteNew" data-id="${p.id}" ${n < PUB_MIN_VOTERS ? 'disabled' : ''}>${ic('vote', 14)}Ask the team to approve the corrected version</button>` : '');
    }
  }
  if (s === 'ok') {
    const c = pubCheck(v);
    body =
      banner('ok', 'The team approved ' + verLbl(v) + (rel ? ', a corrected version' : ''), h(v.result)) +
      banner('ok', 'Release check passed', 'Checked by ' + nm(c.by) + ' (Publication/Release Authority) on ' + fmt(c.at) + ': ' + RA_ITEMS.map(([, l]) => l).join(', ') + ' verified.') +
      frozen(v) +
      (rel ? '<p class="cap">Publishing it supersedes release ' + h(rel.id) + ' (' + verLbl(rel) + '), which stays on record.</p>' : '') +
      since(v) +
      raHist(v) +
      (own ? '' : '<p class="cap">Waiting for ' + nm(p.owner) + ', the project owner, to publish it.</p>');
    if (own) act = B(ic('globe', 14) + 'Publish ' + verLbl(v), 'pubPublish', { id: p.id }, 'btn-p btn-sm');
  }
  if (s === 'pub') {
    const n = pubVoters(p).length;
    body =
      `<p class="cap">Public Projects shows ${verLbl(rel)} as released ${fmt(rel.at)} by ${nm(rel.by)}. ${pubDocs(p).length} Public file${pubDocs(p).length === 1 ? '' : 's'} shared.</p>` +
      `<details class="pub-hist" open><summary>Release record ${h(rel.id)}</summary>${relDl(p, rel)}</details>` +
      (pubChanged(p) ? since(rel, 'to publish them, ask the team to approve a corrected version') : '');
    act =
      L(ic('globe', 14) + 'View public page', 'publicproject', { id: p.id }, 'btn btn-s btn-sm') +
      (pubCanCorrect(p) ? `<button type="button" class="btn btn-s btn-sm" data-a="pubVoteNew" data-id="${p.id}" ${n < PUB_MIN_VOTERS ? 'disabled' : ''}>${ic('vote', 14)}Ask the team to approve a corrected version</button>` : '') +
      (pubCanUnpublish(p) ? CB('Unpublish', 'pubUnpublish', { id: p.id }, 'Take “' + p.title + '” out of Public Projects? Release ' + rel.id + ' is marked Withdrawn and stays on record. The team’s approval stands, so the owner can publish the same version again later.', 'btn-g btn-sm', 'Unpublish') : '');
  }
  const past = (pubOf(p).votes || []).filter(x => x.status !== 'Open');
  const rels = pubRels(p).filter(r => r !== rel);
  const hist =
    (past.length ? `<details class="pub-hist"><summary>Earlier votes (${past.length})</summary>${past.slice().reverse().map(x => `<p class="cap">${fmt(x.closedAt)} · ${pill(x.status)} ${x.ver ? verLbl(x) + ' · ' : ''}${h(x.result)}</p>`).join('')}</details>` : '') +
    (rels.length ? `<details class="pub-hist"><summary>Earlier releases (${rels.length})</summary>${rels.slice().reverse().map(r => `<details class="pub-hist"><summary>${h(r.id)} · ${verLbl(r)} · ${h(r.state)}</summary>${relDl(p, r)}</details>`).join('')}</details>` : '');
  if (rel && s !== 'pub') act += L(ic('globe', 14) + 'View public page (' + verLbl(rel) + ')', 'publicproject', { id: p.id }, 'btn btn-s btn-sm');
  return card('Public sharing', pubPill(p), track + body + hist, act ? `<div class="row wrap" style="gap:8px">${act}</div>` : '', 'prj-panel pub-card');
}

// The vote on its own page, for every eligible voter — some team members (a Rope Team mentor, for example) cannot
// open the project page in their role, but they still vote on publication.
route('pubvote', 'any', () => {
  const p = byId('projects', UI.p.id);
  const v = p && pubVote(p);
  if (!p || !(projParty(p) || pubVoters(p).includes(myId()) || (v && v.eligibleSnap.includes(myId()))))
    return empty('lock', 'Not available', 'Only the project team sees its publication vote.', L('Public projects', 'publicprojects', {}, 'btn btn-s btn-sm'));
  const canProj = p.owner === myId() || (role() !== 'P' && can('projects'));
  return (
    head('Publication vote', h(p.title), canProj ? L('Open the project', 'project', { id: p.id }, 'btn btn-s btn-sm') : '') +
    `<div class="g12"><div class="c8 col">${pubCard(p, true)}</div><aside class="c4 col">${card('If it is published', '', dl([['Version', 'Only the version frozen when the vote opened, for the stated audience and purpose'], ['Shown','Title, type, country, location, owner, steward; and the requirements, decisions and evidence the owner chooses'], ['Documents', pubDocsPreview(p)], ['Never shown', 'Private files, Rope Team content and evidence that is not approved or is sensitive']]))}</aside></div>`
  );
});
// ---- JF-61: the release check (Publication/Release Authority)
// The check page: the exact release the team approved, read-only, and the five controls. The authority can pass the
// check or return it for correction with reasons. Nothing on this page changes the decision, version, audience or purpose.
route('relcheck', 'any', () => {
  const p = byId('projects', UI.p.id);
  const v = p && pubVote(p);
  const back = L(ic('chevl', 14) + 'Release checks', 'relchecks', {}, 'btn btn-g btn-sm');
  if (!p || !hasB(RA) || !inCtx(p)) return empty('lock', 'Not available', 'Only an active Publication/Release Authority in this programme checks releases.', back);
  if (!['chk', 'ret', 'ok'].includes(pubState(p))) return empty('check', 'Nothing to check', 'This project has no approved release waiting for a check.', back);
  const why = raConflict(p, myId(), v);
  const x = pubVerOf(p, v.ver);
  const s = x.snap;
  const intact = x.hash === v.hash && pubHash(s) === v.hash;
  const later = pubDiff(s, pubSnap(p));
  const st = pubState(p);
  // JF-62: each file's consent and redaction, as frozen in the version
  const ctlTxt = c => (!c ? '' : [c.ident ? 'identifies ' + [...c.holders.map(y => nm(y.pid) + ' (' + h(y.status) + ')'), c.ext ? h(c.ext.name) + ' — written consent: ' + h(c.ext.how) : ''].filter(Boolean).join(', ') : 'identifies no one', c.fin ? (c.redacted ? 'redacted version' : 'financial data, not redacted') : ''].filter(Boolean).join(' · '));
  const files = s.files.map(f => lrow(docIcon(f.n), h(f.n), ['file v' + f.ver, docSize(f.mb), f.by ? 'shared by ' + nm(f.by) : '', ctlTxt(f.ctl)].filter(Boolean).join(' · '))).join('') || '<p class="cap">No Public files.</p>';
  const evs = s.evidence.map(e => lrow('award', h(e.title), h(e.type) + ' · v' + e.ver + ' · ' + nm(e.owner), pill(e.review))).join('') || '<p class="cap">No evidence.</p>';
  const cons = pubConsents(s, p.owner, now()).slice(1);
  const form = why
    ? banner('warn', 'You cannot check this release', 'You are not independent of this project: ' + why + '. Another Release Authority in this programme checks it.')
    : st !== 'chk'
      ? banner('info', st === 'ok' ? 'Check passed' : 'Returned for correction', st === 'ok' ? 'This version has passed the release check. The owner publishes it.' : 'Waiting for the project team to correct and resubmit it.')
      : `<form data-f="prc" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}"><fieldset class="np-fs col" style="gap:10px"><legend class="lbl">Controls verified</legend>${RA_ITEMS.map(([k, l, help]) => `<label class="row pub-chk"><input class="chk" type="checkbox" name="${k}" value="yes" ${fv('prc', k) === 'yes' ? 'checked' : ''} ${k === 'ver' && !intact ? 'disabled' : ''}><span class="col"><b>${l}</b><span class="cap">${help}</span></span></label>`).join('')}</fieldset>${fi('prc', 'dec', 'Outcome', { type: 'select', req: true, ph: 'Select', opts: [['pass', 'Pass — all controls verified'], ['return', 'Return for correction']] })}${fi('prc', 'reasons', 'Reasons (required to return; shared with the project team)', { type: 'textarea', rows: 3, max: 800, ph: 'e.g. Residents-summary-draft.docx names two residents; no consent is recorded. Redact the names or record their consent.' })}${banner('info', 'What this check cannot do', 'You verify the controls on the version the team approved. You cannot change the team decision, choose a different version or overturn the vote. A return goes back to the team with your reasons.')}<div class="actions"><span></span><button class="btn btn-p" type="submit">Record the check</button></div></form>`;
  return (
    crumbsHtml([['Release checks', 'relchecks'], [h(p.title)]]) +
    head('Release check', h(p.title) + ' · ' + verLbl(v), pubPill(p)) +
    `<div class="g12"><div class="c8 col">` +
    card('The release the team approved', 'Read-only: the team decision and frozen version', dl([['Object', 'Project ' + h(p.id)], ['Version', verLbl(v) + ' · ' + pubSnapSum(s) + (intact ? ' · fingerprint verified' : ' · <b>fingerprint does not match: cannot pass</b>')], ['Audience', h(v.aud)], ['Purpose', h(v.purpose)], ['Team decision', 'Vote ' + h(v.id) + ' · ' + h(v.result)], ['Owner', nm(p.owner)]]) + (later.length ? banner('info', 'The live project changed after the vote', 'The ' + later.join(', ') + ' changed. Those changes are not part of ' + verLbl(v) + ' and are not released under this decision.') : '')) +
    card('Evidence in this version', s.evidence.length + ' item' + (s.evidence.length === 1 ? '' : 's'), evs) +
    card('Public files in this version', s.files.length + ' file' + (s.files.length === 1 ? '' : 's') + ', each at its approved file version. Files awaiting consent, a declaration or a redacted version were left out when the vote opened.', files, '', 'rec-list') +
    `</div><aside class="c4 col">` +
    card('Consent references on record', '', cons.length ? `<ul class="pub-cons">${cons.map(c => `<li><b>${h(c.ref)}</b>: ${h(c.t)}</li>`).join('')}</ul>` : '<p class="cap">No evidence in this version, so no evidence consent records. Check identifiable people and rights holders in the files and requirements.</p>') +
    card('Your check', '', form + raHist(v)) +
    `</aside></div>`
  );
});
F.prc = d => {
  const p = byId('projects', d.id);
  const v = pubVote(p);
  if (!raCan(p, v) || pubState(p) !== 'chk') return deny('only an independent Publication/Release Authority checks an approved release that is waiting for its check');
  const x = pubVerOf(p, v.ver);
  const intact = !!x && x.hash === v.hash && pubHash(x.snap) === v.hash;
  const items = Object.fromEntries(RA_ITEMS.map(([k]) => [k, d[k] === 'yes' && (k !== 'ver' || intact)]));
  const all = RA_ITEMS.every(([k]) => items[k]);
  const rules = { dec: [['req', 'Choose pass or return.'], ['fn', { f: x => x !== 'pass' || all, m: 'Every control must be verified to pass' + (intact ? '' : ' (the version fingerprint does not match, so it cannot pass)') + '. Otherwise return it for correction.' }]] };
  if (d.dec === 'return') rules.reasons = [['req', 'Give the reasons for the return.'], ['fn', { f: t => String(t || '').trim().length >= 10, m: 'Say what needs correcting.' }]];
  if (!validate('prc', d, rules)) return render();
  const c = { id: uid('rc'), status: d.dec === 'pass' ? 'Passed' : 'Returned', ver: v.ver, hash: v.hash, items, reasons: d.dec === 'return' ? d.reasons.trim() : '', by: myId(), at: now() };
  v.checks = [...(v.checks || []), c];
  p.history.push({ at: c.at, by: myId(), t: 'Release check on ' + verLbl(v) + ': ' + c.status + ' by ' + me().name + ' (Publication/Release Authority)' + (c.reasons ? ' — ' + c.reasons : '') });
  pubTeamNotify(p, 'Release check on “' + p.title + '” ' + verLbl(v) + ': ' + (c.status === 'Passed' ? 'passed. The owner can publish it.' : 'returned for correction. ' + c.reasons), 'project');
  audit('Release check ' + c.status.toLowerCase(), p.id, 'check ' + c.id + ' · vote ' + v.id + ' · ' + verLbl(v) + ' · verified: ' + (RA_ITEMS.filter(([k]) => items[k]).map(([, l]) => l).join(', ') || 'none') + (c.reasons ? ' · reasons: ' + c.reasons : ''));
  clearF('prc');
  toast(c.status === 'Passed' ? 'Check passed. The owner can publish ' + verLbl(v) + '.' : 'Returned to the project team with your reasons.');
  ok();
};
// The authority's queue: approved releases in this programme waiting for a check, and recent outcomes.
route('relchecks', 'any', () => {
  if (!hasB(RA)) return empty('lock', 'Not available', 'Release checks are for an active Publication/Release Authority in this programme. An Organization Admin grants it, with dates.', '');
  const list = S.projects.filter(p => inCtx(p) && ['chk', 'ret', 'ok'].includes(pubState(p)));
  const row = p => {
    const v = pubVote(p);
    const why = raConflict(p, myId(), v);
    return lrow('check', L(h(p.title), 'relcheck', { id: p.id }), [verLbl(v), 'approved ' + fmt(v.closedAt), why ? 'You cannot check it: ' + why : ''].filter(Boolean).join(' · '), pubPill(p));
  };
  const by = k => list.filter(p => pubState(p) === k);
  return (
    head('Release checks', 'Approved project releases in ' + h(ctxName(ctxId())) + '. You verify consent, privacy, IP, redaction and the exact version; you cannot change the team decision.') +
    card('Waiting for a check', by('chk').length + '', by('chk').map(row).join('') || '<p class="cap">Nothing is waiting.</p>', '', 'rec-list') +
    card('Returned for correction', by('ret').length + '', by('ret').map(row).join('') || '<p class="cap">None.</p>', '', 'rec-list') +
    card('Passed, waiting for the owner to publish', by('ok').length + '', by('ok').map(row).join('') || '<p class="cap">None.</p>', '', 'rec-list')
  );
});
// After a return, the owner or steward resubmits the same approved version with what was corrected (for example a
// consent record added). The version, audience and purpose do not change; if the project itself changed, the team
// votes on the corrected version instead.
A.pubResub = d => {
  const p = byId('projects', d.id);
  clearF('prs');
  modal('Resubmit for the release check', () => `<form data-f="prs" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}">${banner('warn', 'Returned for correction', raReasons(pubCheck(pubVote(p))))}${fi('prs', 'note', 'What was corrected', { type: 'textarea', rows: 3, max: 600, req: true, ph: 'e.g. Both residents signed consent forms; the forms are recorded on the evidence item.' })}<p class="cap">The same approved version (${verLbl(pubVote(p))}) goes back to the check. If you changed the project itself, ask the team to approve the corrected version instead.</p><div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit">Resubmit</button></div></form>`);
};
F.prs = d => {
  const p = byId('projects', d.id);
  if (!validate('prs', d, { note: [['req', 'Say what was corrected.']] })) return render();
  if (pubState(p) !== 'ret' || !pubOpener(p)) return deny('only the project owner or its steward resubmits a returned release');
  const v = pubVote(p);
  v.checks.push({ id: uid('rc'), status: 'Resubmitted', ver: v.ver, hash: v.hash, note: d.note.trim(), by: myId(), at: now() });
  p.history.push({ at: now(), by: myId(), t: 'Resubmitted ' + verLbl(v) + ' for the release check: ' + d.note.trim() });
  raEligible(p, v).forEach(x => notify(x, 'Release check needed again: ' + verLbl(v) + ' of “' + p.title + '” was resubmitted.', 'relcheck', { id: p.id }));
  audit('Release resubmitted for check', p.id, verLbl(v) + ' · ' + d.note.trim());
  UI.modal = null;
  clearF('prs');
  toast('Resubmitted for the release check.');
  ok();
};

// ---- open a team vote
A.pubVoteNew = d => {
  const p = byId('projects', d.id);
  clearF('pubv');
  UI.form.pubv = { closes: pollDefaultClose() };
  const voters = pubVoters(p);
  const V = voteSettings();
  const nx = pubNextVer(p);
  const rel = pubRel(p);
  modal(rel ? 'Ask the team to approve a corrected version' : 'Ask the team to approve publication', () =>
    `<form data-f="pubv" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}">${dl([
      ['Question', h(pubQ(p, nx))],
      ['Version', verLbl(nx) + ' · ' + pubSnapSum(pubSnap(p)) + (rel ? ' · replaces ' + verLbl(rel) + ' (changed: ' + h(pubDiff(pubVerOf(p, rel.ver).snap, pubSnap(p)).join(', ')) + ')' : '')],
      ['Audience', h(PUB_AUD)],
      ['Options', POLL_OPTIONS.map(h).join(' · ')],
      ['Eligible voters (' + voters.length + ')', voters.map(nm).join(', ')],
      ['Will be shared', pubDocsPreview(p)],
    ])}${pubExclHtml(p)}${fi('pubv', 'purpose', 'Purpose of the publication', { type: 'textarea', rows: 2, max: 300, req: true, ph: 'e.g. Share the cooling map method and findings with other programmes on PHOENIX.', help: 'Frozen in the decision with the version and audience.' })}${fi('pubv', 'desc', 'What the team should consider (optional)', { type: 'textarea', rows: 2, max: 600, ph: 'e.g. The report and survey summary are marked Public; resident names are not.' })}${fi('pubv', 'closes', 'Closes on (date and time)', { type: 'datetime-local', req: true, help: 'Defaults to the programme’s ' + (V.windowDays || 7) + '-day voting window.' })}${banner('info', 'What the team approves', 'Opening the vote freezes ' + verLbl(nx) + ': the project details, requirements, decisions, evidence and each Public file at its current file version. Only that version can be published under this vote, for this audience and purpose. Anything changed or marked Public later needs a new vote.')}${banner('info', 'How it is decided', 'One eligible member = one vote. “' + h(POLL_OPTIONS[0]) + '” must reach ' + (V.threshold || 0) + '% of eligible voters with a ' + (V.quorum || 0) + '% quorum. The vote closes when everyone has voted or at the closing time. If approved, only the project owner can publish.')}<div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit">Open the vote</button></div></form>`,
  );
};
const pubQ = (p, x) => 'Publish ' + verLbl(x) + ' of “' + p.title + '” in Public Projects?';
// What would be public right now, before anyone votes.
const pubDocsPreview = p => {
  const f = pubPublicDocs(p);
  const out = pubExcluded(p).length;
  return f.length + ' file' + (f.length === 1 ? '' : 's') + ' marked Public' + (out ? ' · ' + (f.length - out) + ' can be released, ' + out + ' left out (consent, declaration or redaction)' : '') + (docCanOpen(p) && DOC_ROLES.includes(role()) ? ' · ' + L('Review in Documents', 'documents', { id: p.id }) : '');
};
F.pubv = d => {
  const p = byId('projects', d.id);
  if (!validate('pubv', d, { purpose: [['req', 'Say what the publication is for.']], closes: ['req', ['fn', { f: v => v > now().slice(0, 16), m: 'Choose a closing date and time in the future.' }]] })) return render();
  const voters = pubVoters(p);
  if (voters.length < PUB_MIN_VOTERS) {
    toast('A team vote needs at least ' + PUB_MIN_VOTERS + ' eligible members.', 'warn');
    return render();
  }
  if (pubOpen(p)) return deny('a vote is already open on this project');
  if (pubPublished(p) && !pubChanged(p)) return deny('this version is already published; change the project first, then ask for a corrected version');
  if (pubState(p) === 'ret' && !pubRevote(p)) return deny('the project has not changed since the team approved it; resubmit it for the release check instead');
  // JF-60: the decision freezes the exact version, audience and purpose
  const x = pubFreeze(p);
  p.pub.votes = p.pub.votes || [];
  const v = { id: uid('pv'), q: pubQ(p, x), desc: (d.desc || '').trim(), ver: x.ver, hash: x.hash, aud: PUB_AUD, purpose: d.purpose.trim(), options: [...POLL_OPTIONS], votes: {}, eligibleSnap: voters, rule: pollRule(null), opened: now(), by: myId(), closes: d.closes, status: 'Open' };
  p.pub.votes.push(v);
  p.history.push({ at: now(), by: myId(), t: 'Team vote on publishing ' + verLbl(x) + ' opened by ' + me().name + ' · ' + voters.length + ' eligible voters · purpose: ' + v.purpose });
  voters.filter(y => y !== myId()).forEach(y => notify(y, 'Vote: publish ' + verLbl(x) + ' of “' + p.title + '” in Public Projects? You have one vote.', 'pubvote', { id: p.id }));
  audit('Publication vote opened', p.id, verLbl(x) + ' · audience ' + PUB_AUD + ' · purpose ' + v.purpose + ' · ' + voters.length + ' eligible · threshold ' + v.rule.threshold + '% · quorum ' + v.rule.quorum + '%');
  UI.modal = null;
  clearF('pubv');
  toast('Vote opened. The team has been told.');
  ok();
};
A.pubCast = d => {
  const p = byId('projects', d.id);
  const v = pubOpen(p);
  if (!pubCanVote(p, v)) return deny('not an eligible voter on this vote');
  const i = +d.i;
  if (!(i >= 0 && i < v.options.length)) return render();
  v.votes[myId()] = i;
  audit('Publication vote cast', p.id, 'one vote');
  const tl = tally(null, v);
  if (tl.voted === tl.eligible) return pubClose(p, 'all');
  toast('Vote recorded.');
  ok();
};
A.pubCloseNow = d => pubClose(byId('projects', d.id), '');
// Decided like a Circle vote: only option 1 ("Approve") passing approves; anything else is recorded as not approved.
function pubClose(p, why, silent) {
  const v = pubOpen(p);
  if (!v) return silent ? undefined : ok();
  const tl = tally(null, v);
  const line = voteLine(v, tl);
  v.status = tl.outcome === 'pass' && tl.best === 0 ? POLL_STATUS.pass : tl.outcome === 'pass' ? POLL_STATUS.fail : POLL_STATUS[tl.outcome];
  v.closedAt = now();
  v.result = (v.status === POLL_STATUS.pass ? 'Approved: ' : 'Not approved: ') + line + '.';
  p.history.push({ at: now(), by: myId(), t: 'Publication vote closed' + (why === 'due' ? ' at its closing time' : why === 'all' ? ' (everyone voted)' : '') + ': ' + v.status.replace('Closed — ', '') });
  pubTeamNotify(p, 'Publication vote on “' + p.title + '”: ' + v.status.replace('Closed — ', '') + (v.status === POLL_STATUS.pass ? '. Next: the release check by the Publication/Release Authority, then the owner publishes.' : ''));
  audit('Publication vote closed', p.id, v.status + ' · ' + line);
  // JF-61: an approved version goes to the Publication/Release Authority before the owner can publish it
  if (pubApproved(v)) raEligible(p, v).forEach(x => notify(x, 'Release check needed: ' + verLbl(v) + ' of “' + p.title + '”, approved by its team.', 'relcheck', { id: p.id }));
  if (silent) return save();
  toast(v.status === POLL_STATUS.pass ? 'Approved by the team. It now goes to the release check.' : v.status);
  ok();
}
// Run before every render (tick() in journey.js): a vote closes at its closing time.
function pubTick() {
  const t = now().slice(0, 16);
  S.projects.forEach(p => {
    const v = pubOpen(p);
    if (v && v.closes && v.closes < t) pubClose(p, 'due', true);
  });
}

// ---- publish and unpublish (owner publishes; owner, steward or Organization Admin unpublishes)
A.pubPublish = d => {
  const p = byId('projects', d.id);
  clearF('pubp');
  UI.form.pubp = Object.fromEntries(PUB_SHOW().map(([k]) => [k, 'yes']));
  modal(
    'Publish to Public Projects',
    () => {
      const v = pubVote(p);
      const x = pubVerOf(p, v.ver);
      const rel = pubRel(p);
      const files = x.snap.files;
      const later = pubDiff(x.snap, pubSnap(p));
      return `<form data-f="pubp" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}">${banner('ok', 'Approved by the team', h(v.result))}${dl([
        ['Object', 'Project ' + h(p.id)],
        ['Version', verLbl(x) + ' · ' + pubSnapSum(x.snap)],
        ['Audience', h(v.aud)],
        ['Purpose', h(v.purpose)],
        ['Approval', 'Team vote ' + h(v.id) + ', closed ' + fmt(v.closedAt)],
        ['Release check', pubCheckPassed(v) ? 'Passed by ' + nm(pubCheck(v).by) + ' (Publication/Release Authority) on ' + fmt(pubCheck(v).at) : 'Not passed'],
        ['Consent references', pubConsents(x.snap, myId(), now()).length + ' recorded on the release: your confirmation below and, for each released evidence item, its right-to-share record and Public release grant'],
      ])}${rel ? banner('info', 'This supersedes release ' + h(rel.id), verLbl(rel) + ' is marked Superseded and stays on record.') : ''}${later.length ? banner('warn', 'Changes after the vote are not included', 'The ' + later.join(', ') + ' changed after the team approved ' + verLbl(x) + '. Only ' + verLbl(x) + ' is published. To publish the changes, ask the team to approve a corrected version afterwards.') : ''}<fieldset class="np-fs col" style="gap:10px"><legend class="lbl">Show on the public page</legend><p class="cap" style="margin:0">Always shown, as approved in ${verLbl(x)}: title, type, country, location, areas, owner and steward.</p>${PUB_SHOW().map(([k, l, help]) => `<label class="row pub-chk"><input class="chk" type="checkbox" name="${k}" value="yes" ${fv('pubp', k) === 'yes' ? 'checked' : ''}><span class="col"><b>${l}</b><span class="cap">${help}</span></span></label>`).join('')}</fieldset><div class="field"><span class="lbl">Documents</span><span>${files.length} Public file${files.length === 1 ? '' : 's'} in ${verLbl(x)}, each at its approved file version, will be listed and downloadable, also as one ZIP. Private files stay private.${docCanOpen(p) ? ' ' + L('Review in Documents', 'documents', { id: p.id }) : ''}</span></div>${fi('pubp', 'ok', 'I confirm that what is released can be shared outside the project team.', { type: 'checkbox', req: true })}<div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit">${ic('globe', 14)}Publish ${verLbl(x)}</button></div></form>`;
    },
    true,
  );
};
F.pubp = d => {
  const p = byId('projects', d.id);
  if (!validate('pubp', d, { ok: [['req', 'Confirm what may be shared.']] })) return render();
  if (pubState(p) !== 'ok' || p.owner !== myId()) return deny('only the project owner publishes, after the team approves it');
  const v = pubVote(p);
  const x = pubVerOf(p, v.ver);
  // JF-60: only the exact version the vote approved can be released
  if (!x || x.hash !== v.hash) return deny('the version the team approved is not on record; open a new vote');
  // JF-61: refused until both the team decision and the release check have passed, on this exact version
  if (!pubCheckPassed(v)) return deny('the release check by the Publication/Release Authority has not passed for this version');
  const ck = pubCheck(v);
  const prev = pubRel(p);
  const t = now();
  const r = {
    id: uid('rel'),
    obj: p.id,
    objType: 'Project',
    ver: x.ver,
    hash: x.hash,
    aud: v.aud,
    purpose: v.purpose,
    vote: v.id,
    approval: v.result,
    approvedAt: v.closedAt,
    consents: pubConsents(x.snap, myId(), t),
    check: { id: ck.id, by: ck.by, at: ck.at, items: { ...ck.items } },
    show: Object.fromEntries(PUB_SHOW().map(([k]) => [k, d[k] === 'yes'])),
    nowIn: pubNowIn(p),
    at: t,
    by: myId(),
    state: 'Active',
    supersedes: prev ? prev.id : null,
  };
  if (prev) Object.assign(prev, { state: 'Superseded', supersededBy: r.id, endedAt: t, endedBy: myId() });
  p.pub.releases = [...pubRels(p), r];
  p.history.push({ at: t, by: myId(), t: 'Released ' + verLbl(x) + ' to Public Projects by ' + me().name + ' (release ' + r.id + (prev ? ', supersedes ' + prev.id : '') + ')' });
  pubTeamNotify(p, '“' + p.title + '” ' + verLbl(x) + ' is now in Public Projects', 'publicproject');
  audit('Project published', p.id, 'release ' + r.id + ' · ' + verLbl(x) + ' · audience ' + r.aud + ' · purpose ' + r.purpose + ' · vote ' + v.id + ' · release check ' + ck.id + ' by ' + P(ck.by).name + ' · ' + r.consents.length + ' consent references · ' + pubDocs(p).length + ' public files · show ' + PUB_SHOW().filter(([k]) => d[k] === 'yes').map(([, l]) => l).join(', ') + (prev ? ' · supersedes ' + prev.id : ''));
  UI.modal = null;
  clearF('pubp');
  toast('Published. ' + verLbl(x) + ' of “' + p.title + '” is in Public Projects.');
  ok();
};
A.pubUnpublish = d => {
  const p = byId('projects', d.id);
  const r = pubRel(p);
  if (!r) return ok();
  Object.assign(r, { state: 'Withdrawn', endedAt: now(), endedBy: myId() });
  p.history.push({ at: now(), by: myId(), t: 'Release ' + r.id + ' (' + verLbl(r) + ') withdrawn from Public Projects by ' + me().name });
  pubTeamNotify(p, '“' + p.title + '” was taken out of Public Projects');
  audit('Project unpublished', p.id, 'release ' + r.id + ' withdrawn · ' + verLbl(r));
  UI.modal = null;
  toast('Unpublished. Release ' + r.id + ' is marked Withdrawn; the owner can publish the same approved version again.');
  ok();
};

// ---- Public Projects: every published project, from every programme, for every signed-in user
const pubList = () => S.projects.filter(pubPublished);
route('publicprojects', 'any', () => {
  const list = pubList();
  return (
    head('Public projects', 'Projects their teams approved for public sharing, with the information and documents made public.') +
    card(
      'Published projects',
      list.length + ' project' + (list.length === 1 ? '' : 's') + ' · only Public information and files are shown',
      dataView('pub:list', {
        label: 'projects',
        items: list,
        // JF-60: what is listed is the released version, not the live project
        search: p => {
          const s = pubRelSnap(p);
          return [s.title, s.type, s.country, s.area, P(s.owner).name, ctxName(s.ctx), ...s.tags].join(' ');
        },
        filters: [
          dvOpts(list, p => pubRelSnap(p).country).length > 1 && { key: 'country', label: 'Country', options: dvOpts(list, p => pubRelSnap(p).country), test: (p, v) => pubRelSnap(p).country === v },
          dvOpts(list, p => pubRelSnap(p).ctx).length > 1 && { key: 'ctx', label: 'Programme', options: dvOpts(list, p => pubRelSnap(p).ctx, ctxName), test: (p, v) => pubRelSnap(p).ctx === v },
          dvOpts(list, p => pubRelSnap(p).tags).length && { key: 'area', label: 'Area of interest', options: dvOpts(list, p => pubRelSnap(p).tags), test: (p, v) => pubRelSnap(p).tags.includes(v) },
        ].filter(Boolean),
        sorts: [
          ['pub', 'Newest', (a, b) => String(pubRel(b).at).localeCompare(String(pubRel(a).at))],
          ['title', 'Title', (a, b) => pubRelSnap(a).title.localeCompare(pubRelSnap(b).title)],
        ],
        defaultSort: 'pub',
        row: p => ({
          lead: `<span class="tile t-navy" aria-hidden="true">${ic('globe', 18)}</span>`,
          title: L(h(pubRelSnap(p).title), 'publicproject', { id: p.id }, 'dv-link'),
          sub: [h(pubRelSnap(p).type), h(pubRelSnap(p).country), h(pubRelSnap(p).area), h(ctxName(pubRelSnap(p).ctx))].filter(Boolean).join(' · '),
          meta: ['Owner <b>' + nm(pubRelSnap(p).owner) + '</b>', '<b>' + pubDocs(p).length + '</b> public file' + (pubDocs(p).length === 1 ? '' : 's'), verLbl(pubRel(p)), 'Published ' + fmt(pubRel(p).at)],
          badges: pubPill(p) + (p.stage === 'Closed' ? pill('Closed') : ''),
          primary: L('Open', 'publicproject', { id: p.id }, 'btn btn-s btn-sm'),
        }),
        empty: ['globe', 'No public projects yet', 'A project appears here once its team approves publication by vote and its owner publishes it.', ''],
      }),
      '',
      'rec-list',
    )
  );
});
route('publicproject', 'any', () => {
  const p = byId('projects', UI.p.id);
  const back = L(ic('chevl', 14) + 'All public projects', 'publicprojects', {}, 'btn btn-g btn-sm');
  if (!p || !pubPublished(p)) return empty('lock', 'This project is not public', 'It may have been unpublished, or it was never published.', back);
  // JF-60: everything below comes from the released version, frozen when the team voted — not the live project
  const rel = pubRel(p);
  const s = pubRelSnap(p);
  const files = pubDocs(p);
  const zip = files.length ? B(ic('download', 14) + 'Download all public documents (' + files.length + ')', 'pubZip', { id: p.id }, 'btn-p btn-sm') : `<button type="button" class="btn btn-p btn-sm" disabled>${ic('download', 14)}No public documents</button>`;
  const team = projParty(p) || pubVoters(p).includes(myId());
  const secs = s.sections.length ? `<ol class="prj-secs">${s.sections.map(x => `<li class="prj-sec"><span class="sn" aria-hidden="true">${x.i + 1}</span><div class="prj-sec-b"><h3 class="h3">${SECTIONS[x.i]}</h3><p class="prj-sec-x">${h(x.text)}</p></div></li>`).join('')}</ol>` : `<p>${h(s.desc || 'No written requirements were made public.')}</p>`;
  const decs = s.decisions;
  // Evidence in the released version that is still Public and releasable today (a release never widens later)
  const evs = s.evidence.filter(x => {
    const e = byId('evidence', x.id);
    return e && e.docVis === 'Public' && !evDocLock(e) && pubEvOk(e);
  });
  const byFolder = docFolders()
    .map(([k, l, icon, tile]) => [k, l, icon, tile, files.filter(d => d.f === k)])
    .filter(x => x[4].length);
  return (
    crumbsHtml([['Public projects', 'publicprojects'], [h(s.title)]]) +
    head(h(s.title), [h(s.type), h(s.country), h(s.area), h(ctxName(s.ctx)), verLbl(rel)].filter(Boolean).join(' · '), pubPill(p) + zip) +
    (team ? banner('info', 'You are in this project’s team', 'This page shows only what is public, as released in ' + verLbl(rel) + '. ' + L('Open the project', 'project', { id: p.id }) + ' for everything the team can see.') : '') +
    `<div class="g12 pub-body"><div class="c8 col pub-main">` +
    card('About this project', '', `${s.desc ? `<p class="pub-desc">${h(s.desc)}</p>` : ''}${s.tags.length ? `<div class="rec-tags">${s.tags.map(x => `<span class="rec-tag">${h(x)}</span>`).join('')}</div>` : ''}`) +
    (pubShow(p, 'req') ? card('Project requirements', 'As approved by the project team in ' + verLbl(rel) + '.', secs) : '') +
    (pubShow(p, 'dec') ? card('Decisions', decs.length + ' decision' + (decs.length === 1 ? '' : 's') + ' from the project’s Circles and ' + WL() + 's', decs.map(x => lrow('check', h(x.t), [x.at ? fmt(x.at) : '', h(x.by || ''), h(x.sp)].filter(Boolean).join(' · '))).join('') || '<p class="cap">No decisions recorded yet.</p>') : '') +
    (pubShow(p, 'ev') ? card('Evidence', evs.length + ' public evidence item' + (evs.length === 1 ? '' : 's'), evs.map(e => lrow('award', h(e.title), h(e.type) + ' · ' + nm(e.owner), pill(e.review))).join('') || '<p class="cap">No evidence has been made public.</p>') : '') +
    card(
      'Documents',
      files.length + ' public file' + (files.length === 1 ? '' : 's') + ' · Private files are not listed or included',
      byFolder.length
        ? byFolder.map(([k, l, icon, tile, fs]) => `<section class="pub-fold"><h3 class="h3 pub-fold-h"><span class="tile ${tile}" aria-hidden="true">${ic(icon, 14)}</span>${h(l)} <span class="cap">${fs.length}</span></h3>${fs.map(d => lrow(docIcon(d.n), `<b class="doc-n">${h(d.n)}</b>`, [h(docPath(p, d).slice(1).join(' / ')), docSize(d.mb), 'Shared by ' + nm(d.by), d.at ? fmt(d.at) : ''].filter(Boolean).join(' · '), B(ic('download', 14) + '<span class="hide-sm">Download</span>', 'pubDl', { id: p.id, k: d.key }, 'btn-s btn-sm', 'aria-label="Download ' + h(d.n) + '"'))).join('')}</section>`).join('')
        : '<p class="cap">No documents have been made public.</p>',
      files.length ? B(ic('download', 14) + 'Download all (ZIP)', 'pubZip', { id: p.id }, 'btn-s btn-sm') : '',
      'rec-list',
    ) +
    `</div><aside class="c4 col pub-side">` +
    card('Project details', '', dl([['Country', h(s.country || '—')], ['Location', h(s.area || '—')], ['Programme', h(ctxName(s.ctx))], ['Owner', nm(s.owner)], ['Steward', s.stewards.map(nm).join(', ') || '—'], ['Stage at release', h(rel.nowIn || '—')]])) +
    card('Release record', pubPill(p), relDl(p, rel)) +
    `</aside></div>`
  );
});
A.pubDl = d => {
  const p = byId('projects', d.id);
  const x = pubDocs(p).find(y => y.key === d.k);
  if (!x) return deny('this file is not public');
  // JF-60: the file at the version the team approved, not a later upload
  docBlob(p, x, x.pinVer).then(([b, n]) => {
    docSave(b, n);
    audit('Public document downloaded', d.k, x.n + ' · release ' + pubRel(p).id + ' · file v' + x.pinVer);
    save();
    toast('Downloaded ' + x.n + (n !== x.n ? ' (prototype placeholder)' : '') + '.');
    render();
  });
};
A.pubZip = d => {
  const p = byId('projects', d.id);
  const files = pubDocs(p);
  if (!files.length) return toast('This project has no public documents.', 'warn');
  A.expOpen({ k: 'pub', id: p.id }); // JF-63: preview of the released version, reason and access check, then the ZIP
};

// ---- data: the seeded Public project keeps its status, now backed by an approved team vote on an exact version and a
// Release record (runs from migrate())
function pubMigrate() {
  // JF-62 demo data: the seeded project's Public files carry their publication declarations. The residents' summary
  // draft identifies residents, with their association's written consent recorded; the others identify no one.
  if (!S.pcSeeded) {
    S.pcSeeded = true;
    const p = byId('projects', 'pr1');
    if (p)
      docIndex(p)
        .filter(d => !d.ev && !d.lock && d.h.docVis === 'Public' && !d.h.pubCtl)
        .forEach(d => {
          const res = /Residents-summary/i.test(d.n);
          d.h.pubCtl = { ident: res, holders: [], ext: res ? { name: 'Ward 7 residents’ association', how: 'signed consent forms, 2 Oct 2026' } : null, fin: false, redVer: null, by: p.owner, at: '2026-10-03T08:30' };
        });
  }
  S.projects.forEach(p => {
    if (p.pub) return;
    if (p.docVis !== 'Public' || p.id !== 'pr1' || p.status !== 'Accepted') return;
    // the approved, programme-level evidence of the seeded project is explicitly shared (before the version is frozen)
    S.evidence.filter(e => evProjects(e).includes(p) && !evDocLock(e) && e.docVis == null).slice(0, 1).forEach(e => (e.docVis = 'Public'));
    const voters = pubVoters(p);
    const votes = Object.fromEntries(voters.map(x => [x, 0]));
    p.pub = { votes: [] };
    const x = pubFreeze(p, '2026-10-03T09:00', p.owner);
    const v = { id: 'pv1', q: pubQ(p, x), desc: 'Shade scores, the audit method and the residents’ summary draft are marked Public. Sign-in sheets and photos stay Private.', ver: x.ver, hash: x.hash, aud: PUB_AUD, purpose: 'Share the Ward 7 cooling map method and findings with other programmes on PHOENIX.', options: [...POLL_OPTIONS], votes, eligibleSnap: voters, rule: pollRule(null), opened: '2026-10-03T09:00', by: p.owner, closes: '2026-10-10T09:00', status: 'Open' };
    const tl = tally(null, v);
    v.status = POLL_STATUS.pass;
    v.closedAt = '2026-10-04T18:20';
    v.result = 'Approved: ' + voteLine(v, tl) + '.';
    p.pub.votes.push(v);
    const at = '2026-10-05T09:00';
    p.pub.releases = [{ id: 'rel-pr1-1', obj: p.id, objType: 'Project', ver: x.ver, hash: x.hash, aud: v.aud, purpose: v.purpose, vote: v.id, approval: v.result, approvedAt: v.closedAt, consents: pubConsents(x.snap, p.owner, at), show: { req: true, dec: true, ev: true }, nowIn: pubNowIn(p), at, by: p.owner, state: 'Active', supersedes: null }];
    p.history.push({ at, by: p.owner, t: 'Released ' + verLbl(x) + ' to Public Projects after an approved team vote (release rel-pr1-1)' });
  });
  // JF-60: projects published before Release records existed get one. Their version is frozen now, from what the
  // public page was showing, and the record says so; the earlier vote did not name a purpose.
  S.projects.forEach(p => {
    const pb = p.pub;
    if (!pb || pb.releases) return;
    pb.releases = [];
    const v = (pb.votes || []).filter(y => y.status === POLL_STATUS.pass).slice(-1)[0];
    if (pb.state === 'Published' && v && pubEligible(p)) {
      const x = pubFreeze(p, now(), pb.publishedBy || p.owner);
      Object.assign(v, { ver: x.ver, hash: x.hash, aud: PUB_AUD, purpose: v.purpose || 'Not recorded (published before releases carried a purpose)' });
      const at = pb.publishedAt || now();
      pb.releases.push({ id: uid('rel'), obj: p.id, objType: 'Project', ver: x.ver, hash: x.hash, aud: v.aud, purpose: v.purpose, vote: v.id, approval: v.result, approvedAt: v.closedAt, consents: pubConsents(x.snap, pb.publishedBy || p.owner, at), show: pb.show || { req: true, dec: true, ev: true }, nowIn: pubNowIn(p), at, by: pb.publishedBy || p.owner, state: 'Active', supersedes: null, note: 'Published before Release records existed; this version was frozen on ' + fmt(now()) + ' from what Public Projects was showing.' });
    }
    ['state', 'publishedAt', 'publishedBy', 'show', 'unpublishedAt', 'unpublishedBy'].forEach(k => delete pb[k]);
  });
  // JF-61: releases made before the release check existed stay as they are and say so. Any new release (a corrected
  // version, or a re-release after withdrawal) needs the check.
  S.projects.forEach(p =>
    pubRels(p).forEach(r => {
      if ('check' in r) return;
      r.check = null;
      r.checkNote = 'None: published before the Publication/Release Authority check existed. A corrected version or a re-release needs the check.';
    }),
  );
  // The Release Authority bundle in the catalogue, and the demo grant to Priya Nair (Organization Admin, outside the
  // seeded project's team), for data saved before JF-61.
  // JF-64: files that were "Public" get an explicit audience once: Organization on a published project (as before,
  // when its programme could open them), otherwise Project (the project team).
  if (!S.docAudSeeded) {
    S.docAudSeeded = true;
    S.projects.forEach(p =>
      docIndex(p)
        .filter(d => d.h && d.h.docVis === 'Public' && !d.h.docAud)
        .forEach(d => (d.h.docAud = pubPublished(p) ? 'Organization' : 'Project')),
    );
  }
  S.bundles = S.bundles || [];
  if (!S.bundles.some(b => b.name === RA))
    S.bundles.push({ name: RA, desc: 'Publication/Release Authority: after the team approves a project release, verify consent, privacy, IP, redaction and the exact version; pass it or return it for correction with reasons.', limit: 'Cannot change the team decision, substitute a different version or overturn the vote; never checks a project they own, steward or could vote on.', approval: 'Programme/Org Admin' });
  if (!S.raSeeded) {
    S.raSeeded = true;
    const a = byId('assign', 'a7');
    if (a && !(a.bundles || []).includes(RA)) {
      a.bundles = [...(a.bundles || []), RA];
      a.bundleDates = { ...(a.bundleDates || {}), [RA]: { from: '2026-10-01', until: '2027-09-30', by: 'p7', at: '2026-10-01T09:00' } };
    }
  }
}
