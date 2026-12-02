// ---------- OBJECT LINKS: Circle, Rope Team and Action Room as autonomous, linked objects (WSS clarification 6) ----------
// Circle = learning, dialogue, sensemaking, deliberation. Rope Team = support, accountability, close coordination.
// Action Room = execution, tasks, milestones, resources, evidence. None is a stage of another: any of them can be
// entered directly (with a legitimate basis) and any can later link another when the nature of the work changes.
//
// A link is a relationship/reference — never a data copy, never a membership grant, never permission inheritance.
// ObjectLink { id, source_type, source_id, target_type, target_id, link_type, context_id, created_by, created_at, primary }
//   source = the object holding the link (e.g. the Action Room); target = what it refers to (e.g. the Circle).
//   primary = the Primary Origin: what caused the source object to exist. At most one per object.
const OBJ_KINDS = ['circles', 'ropes', 'rooms', 'projects', 'cards', 'matches'];
const OBJ_LABEL = k => ({ circles: 'Circle', ropes: 'Rope Team', rooms: WL(), projects: 'Project', cards: 'Opportunity Card', matches: 'Match Brief' })[k] || k;
const OBJ_ICON = { circles: 'users', ropes: 'route', rooms: 'room', projects: 'folder', cards: 'megaphone', matches: 'link' };
const OBJ_TILE = { circles: 't-purple', ropes: 't-teal', rooms: 't-navy' };
const OBJ_ROUTE = { circles: 'circle', ropes: 'rope', rooms: 'room', projects: 'project', cards: 'card', matches: 'match' };
const SPACE_KINDS = ['circles', 'ropes', 'rooms'];
const LINK_TYPES = [
  ['originated-from', 'Originated from'],
  ['supports', 'Supports'],
  ['reflects-on', 'Reflects on'],
  ['executes', 'Executes'],
  ['related-to', 'Related to'],
];
// How a link reads from the other end ("Ward 7 Circle — gave rise to — Elm Road Action Room").
const LINK_INVERSE = { 'originated-from': 'Gave rise to', supports: 'Supported by', 'reflects-on': 'Reflected on by', executes: 'Executed by', 'related-to': 'Related to' };
const linkTypeLabel = t => (LINK_TYPES.find(([v]) => v === t) || [t, t])[1];
// Protected Rope Team content (private mentor notes, support details, check-ins, indicators, chat) is classified
// ROPE_TEAM_ONLY: it never crosses a link. Only an intentionally released report or reference can.
const ROPE_ONLY = 'ROPE_TEAM_ONLY';

const objKind = id => (id ? OBJ_KINDS.find(k => byId(k, id)) || null : null);
const objOf = id => byId(objKind(id), id) || null;
const objName = id => {
  const o = objOf(id);
  if (o && objKind(id) === 'ropes' && !ropeExists(o)) return ROPE_HIDDEN;
  if (o && objKind(id) === 'matches') return 'Introduction · ' + P(o.a).name + ' ↔ ' + P(o.b).name;
  return o ? o.name || o.title || id : id;
};
// ---------- JF-32 Rope Team privacy gate ----------
// OWNER DECISION (WSS product owner): which Rope Team fields may be deliberately shared, for mentoring, with people
// outside the team. Allowed values: 'name', 'charter', 'mentor', 'circle'. They are shown only to members of the
// Circle the Rope Team is linked to (the people it could support), on the Rope Teams list and its locked page, and
// only when 'name' is included. Until WSS decides the list is empty: outside the team a Rope Team does not exist —
// no name, charter, mentor, participants or count in link panels, lineage, the project journey, Documents folders,
// listings, search boxes, issue/report targets or Workspace origins. Server-side enforcement is a production item.
const ROPE_SHARED = [];
// Inside the boundary: its members (active, invited, or asking to join), and the people who form and staff it — the
// project owner and the assigned Faculty/Steward (ropeInviter, views/ropeteams.js). Organization Admins and platform
// roles are outside unless they are members.
const ropeInside = o =>
  !!o && (memberOf(o) || ['Invited', 'Requested'].includes((memberRec(o) || {}).status) || ropeInviter(o));
const ropeShareTo = o => !!o && ROPE_SHARED.includes('name') && !!o.circle && memberOf(byId('circles', o.circle) || {});
const ropeExists = o => ropeInside(o) || ropeShareTo(o);
// One neutral text, used whether or not a Rope Team exists, so it never confirms one.
const ROPE_HIDDEN = 'Not shown to you';
const ropeHiddenId = id => {
  const o = byId('ropes', id);
  return !!o && !ropeExists(o);
};
const objState = (k, o) => (k === 'projects' ? (o.stage === 'Closed' ? 'Closed' : o.status) : o.state || o.status || '');

// Links already held in the seed or earlier browser data are derived once from the older fields (circle.project,
// rope.project/circle, room.origin/related). From then on S.links is the record of every relationship.
function deriveLinks() {
  const out = [];
  const push = (st, sid, tt, tid, type, primary, by) => {
    if (!sid || !tid || sid === tid || out.some(l => (l.source_id === sid && l.target_id === tid) || (l.source_id === tid && l.target_id === sid))) return;
    if (primary && out.some(l => l.source_id === sid && l.primary)) primary = false;
    out.push({ id: 'ol' + (out.length + 1), source_type: st, source_id: sid, target_type: tt, target_id: tid, link_type: type, context_id: (byId(st, sid) || {}).ctx || null, created_by: by || null, created_at: '2026-10-02T09:00', primary: !!primary });
  };
  (S.circles || []).forEach(c => c.project && push('circles', c.id, 'projects', c.project, 'originated-from', true, c.owner));
  (S.ropes || []).forEach(r => {
    if (r.project) push('ropes', r.id, 'projects', r.project, 'originated-from', true, r.owner);
    if (r.circle) push('ropes', r.id, 'circles', r.circle, 'supports', !r.project, r.owner);
  });
  (S.rooms || []).forEach(x => {
    const ok_ = x.origin && objKind(x.origin.id);
    if (ok_) push('rooms', x.id, ok_, x.origin.id, 'originated-from', true, x.lead);
    (x.related || []).forEach(id => {
      const k = objKind(id);
      if (k) push('rooms', x.id, k, id, k === 'projects' ? 'executes' : 'related-to', false, x.lead);
    });
    const pr = (S.projects || []).find(p => p.room === x.id);
    if (pr) {
      push('rooms', x.id, 'projects', pr.id, 'executes', false, x.lead);
      if (pr.rope) push('rooms', x.id, 'ropes', pr.rope, 'related-to', false, x.lead);
    }
  });
  return out;
}
const allLinks = () => (S.links = S.links || deriveLinks());
const linksOf = id => allLinks().filter(l => l.source_id === id || l.target_id === id);
const primaryLink = id => allLinks().find(l => l.source_id === id && l.primary) || null;
const linkOther = (l, id) => (l.source_id === id ? l.target_id : l.source_id);
const linkedIds = (id, kind) => linksOf(id).map(l => linkOther(l, id)).filter(x => !kind || objKind(x) === kind);
const linkedObjs = (id, kind) => linkedIds(id, kind).map(x => byId(kind, x)).filter(Boolean);
// ---------- JF-35 SpaceLink provenance and reference-only sharing (CAP-02 / CAP-04 / CAP-13) ----------
// Every link is a SpaceLink: source and destination (source_id → target_id), relationship type (link_type), purpose,
// initiator (created_by), approving authority (authority: who and in what role) and the decision it rests on, date
// (created_at), visibility (vis), the source space's cycle at the time of linking (cycle) and record references
// (refs). A reference shares approved metadata only — never a copy, never a membership or permission grant. The
// record and its supporting evidence stay in the source space.
const LINK_VIS = [
  ['both', 'Members of both spaces'],
  ['dest', 'Destination space members'],
  ['staff', 'Programme staff only'],
];
const linkVisLabel = v => (LINK_VIS.find(x => x[0] === (v || 'both')) || LINK_VIS[0])[1];
// The source space's current cycle. Only an Action Room runs numbered cycles.
const spaceCycle = (k, o) => (k === 'rooms' && o ? o.cycle || 1 : null);
const cycleTxt = c => (c ? 'Cycle ' + c : 'No cycles');
// Links recorded before JF-35 have no cycle field.
const linkCycleTxt = l => (l.cycle === undefined ? 'Cycle not recorded' : cycleTxt(l.cycle));
// The role in which the person authorises a link from object o (the authority linkAuth already requires).
function linkAuthAs(k, o) {
  if (!o) return ROLE[role()];
  if (k === 'projects') return o.owner === myId() ? 'Project owner' : (o.stewards || []).includes(myId()) ? 'Faculty/Steward' : role() === 'A' ? 'Organization Admin' : ROLE[role()];
  if (k === 'circles') return sCan('circles', o, 'facilitate') ? 'Circle facilitator' : role() === 'A' ? 'Organization Admin' : ROLE[role()];
  if (k === 'ropes') return o.mentor === myId() ? 'Rope Team mentor' : memberOf(o) ? 'Rope Team member' : ROLE[role()];
  if (k === 'rooms') return sCan('rooms', o, 'lead') ? WL() + ' lead' : role() === 'A' ? 'Organization Admin' : ROLE[role()];
  return ROLE[role()];
}
// Records a SpaceLink. meta: { purpose, decision, vis, refs, asKind, asObj }. Links made while creating a space
// (no form) record the creation as their purpose and the space's basis as the decision.
function addLink(st, sid, tt, tid, type, primary, meta = {}) {
  if (!sid || !tid || sid === tid) return null;
  if (allLinks().some(l => (l.source_id === sid && l.target_id === tid) || (l.source_id === tid && l.target_id === sid))) return null;
  const src = byId(st, sid);
  const dst = byId(tt, tid);
  const authK = meta.asKind || (linkAuth(st, src) ? st : linkAuth(tt, dst) ? tt : st);
  const authO = meta.asObj || byId(authK, authK === st ? sid : tid);
  const l = {
    id: uid('ol'),
    source_type: st,
    source_id: sid,
    target_type: tt,
    target_id: tid,
    link_type: type,
    context_id: (src || {}).ctx || ctxId(),
    created_by: myId(),
    created_at: now(),
    primary: !!primary && !primaryLink(sid),
    purpose: meta.purpose || (primary ? `${OBJ_LABEL(st)} created from ${OBJ_LABEL(tt)} “${(dst && (dst.name || dst.title)) || tid}”` : `${linkTypeLabel(type)} ${OBJ_LABEL(tt)} “${(dst && (dst.name || dst.title)) || tid}”`),
    authority: { by: myId(), as: linkAuthAs(authK, authO) },
    decision: meta.decision || (src && src.origin && src.origin.basis) || (src && src.mandate) || 'Created in PHOENIX by an authorised ' + linkAuthAs(authK, authO),
    vis: LINK_VIS.some(x => x[0] === meta.vis) ? meta.vis : 'both',
    cycle: spaceCycle(st, src),
    refs: (meta.refs || []).slice(),
  };
  S.links.push(l);
  audit('Object link created', sid, linkTypeLabel(type) + ' → ' + OBJ_LABEL(tt) + ' ' + tid + (l.primary ? ' (Primary Origin)' : '') + ' · purpose: ' + l.purpose + ' · decision: ' + l.decision + ' · visibility: ' + linkVisLabel(l.vis) + ' · ' + cycleTxt(l.cycle) + ' · ' + l.refs.length + ' record reference(s) · no members, roles or content copied');
  return l;
}
// ---- record references. Only the space's own approved or released Learning Harvests, from its current cycle or
// an earlier one. A Rope Team's Harvest is ROPE_TEAM_ONLY until it is released.
const refHarvests = (k, o) =>
  !o
    ? []
    : S.harvests.filter(x => x.scope === o.id && x.state === 'Released' && (!spaceCycle(k, o) || (x.cycle || 1) <= spaceCycle(k, o)));
const refOk = r => {
  const x = r && r.kind === 'harvest' && byId('harvests', r.id);
  const k = x && objKind(r.from);
  return !!x && refHarvests(k, byId(k, r.from)).includes(x);
};
const mkRef = (from, id, decision) => {
  const x = byId('harvests', id);
  return { kind: 'harvest', id, from, cycle: (x && x.cycle) || 1, by: myId(), at: now(), decision: decision || '' };
};
// ---- visibility. Programme staff (Facilitators/Stewards and Organization Admins), the initiator and the authority
// of either end always see a link. Otherwise: 'both' — people who can open either space; 'dest' — people who can
// open the destination; 'staff' — nobody else.
const endOpen = id => {
  const k = objKind(id);
  return objOpenable(k, byId(k, id));
};
function linkVisible(l) {
  if (!l) return false;
  if (['F', 'A'].includes(role()) || l.created_by === myId()) return true;
  if (linkAuth(l.source_type, byId(l.source_type, l.source_id)) || linkAuth(l.target_type, byId(l.target_type, l.target_id))) return true;
  const v = l.vis || 'both';
  if (v === 'staff') return false;
  if (v === 'dest') return endOpen(l.target_id);
  return endOpen(l.source_id) || endOpen(l.target_id);
}
// Approved metadata of a referenced record, shared by reference. Never the evidence behind it.
function refMeta(r) {
  const x = byId('harvests', r.id);
  const from = objOf(r.from);
  const fk = objKind(r.from);
  const fromName = from ? objName(r.from) : '—';
  // JF-91: a corrected or withdrawn Harvest says so, with the reason, instead of silently changing
  const cr = typeof corrFor === 'function' ? corrFor('harvest', r.id).filter(c => c.at >= (r.at || '')).slice(-1)[0] : null;
  const crNote = cr ? `${pill(cr.action === 'Withdrawal' ? 'Withdrawn — review required' : 'Corrected — review required', 'p-amber')} <span class="cap">v${cr.fromVer}${cr.toVer ? ' → v' + cr.toVer : ''} · ${fmt(cr.at)}: ${h(cr.reason)}</span>` : '';
  if (!refOk(r))
    return cr
      ? lrow('sparkle', h((x && x.scopeName) || 'Learning Harvest') + ' — ' + (cr.action === 'Withdrawal' ? 'withdrawn' : 'corrected, back in review'), crNote + ' Nothing was copied here, so nothing outdated remains.', '', 't-soft')
      : lrow('sparkle', 'Learning Harvest no longer available', 'It is no longer approved or released in ' + h(fromName) + '. Nothing was copied, so nothing remains here.', '', 't-soft');
  const neg = x.sections && x.sections.negative;
  const canOpen = from && memberOf(from);
  return `<div class="col lk-ref" style="gap:4px;padding:10px 0;border-top:1px solid var(--line,#e5e7eb)"><span class="row wrap" style="gap:6px"><b>${canOpen ? L(h(x.scopeName || x.id), 'harvest', { id: x.id }, 'lnk') : h(x.scopeName || x.id)}</b>${pill(x.state, x.state === 'Released' ? 'p-green' : 'p-teal')}${crNote}${pill('Shared by reference', 'p-grey')}</span><span class="cap">Learning Harvest · ${OBJ_LABEL(fk)} “${h(fromName)}” · ${cycleTxt(x.cycle || 1)}${x.approvedBy ? ' · approved by ' + nm(x.approvedBy) + (x.approvedAt ? ' on ' + fmt(x.approvedAt) : '') : ''}${(x.cleared || []).length ? ' · released to ' + h(x.cleared.map(c => c.aud).join(', ')) : ''}</span><span class="cap"><b>Failure summary (what did not work):</b> ${neg ? h(neg) : 'Not recorded in this Harvest'}</span><span class="cap">Shared by ${nm(r.by)} on ${fmt(r.at)}${r.decision ? ' · decision: “' + h(r.decision) + '”' : ''}. Supporting evidence and the full record stay in ${h(fromName)}; ${canOpen ? 'you can open it there as a member' : 'open it there only if you are independently a member'}.</span></div>`;
}

// ---- who may do what. Seeing that a link exists (name, kind, state) is allowed to anyone who can see this object;
// opening the linked object needs independent access to it. A Rope Team opens only for its own members.
const objOpenable = (k, o) => {
  if (!o) return false;
  if (k === 'ropes') return memberOf(o);
  if (k === 'circles' || k === 'rooms') return canOpenSpace(k, o);
  if (k === 'projects') return o.owner === myId() || role() !== 'P';
  // a Match Brief opens only for its two parties, its steward and the Organization Admin
  if (k === 'matches') return [o.a, o.b, o.steward].includes(myId()) || role() === 'A';
  // an Opportunity Card opens only for its audience, its owner and, once closed, the people involved (JF-39)
  if (k === 'cards') return cardReadable(o);
  return true;
};
// Authority to link or create from this object: its owner/lead/facilitator (or mentor, for a Rope Team).
function linkAuth(k, o) {
  if (!o) return false;
  if (k === 'projects') return o.status === 'Accepted' && !['Final review', 'Closed'].includes(o.stage) && (o.owner === myId() || (role() === 'F' && o.stewards.includes(myId())) || role() === 'A');
  if (o.state !== 'Active') return false;
  if (k === 'circles') return sCan('circles', o, 'facilitate') || spaceAdmin('circles', o);
  if (k === 'ropes') return sCan('ropes', o, 'members') || o.mentor === myId();
  if (k === 'rooms') return sCan('rooms', o, 'lead') || role() === 'A';
  return false;
}
// Creating a linked object. A Rope Team is voluntary and private, so any contributing member may form one (they
// choose who to invite). A Circle or an Action Room needs authority in the source object; anyone else may propose.
function canMake(k, o, make) {
  if (!o || make === k) return false;
  if (k !== 'projects' && o.state !== 'Active') return false;
  if (make === 'ropes') return k === 'projects' ? linkAuth(k, o) : sCan(k, o, 'post') && ['P', 'M', 'F'].includes(role());
  if (make === 'circles') return linkAuth(k, o);
  if (make === 'rooms') return linkAuth(k, o) || (k === 'ropes' && sCan('ropes', o, 'post'));
  return false;
}

// ---- the "Linked objects" panel shown on every Circle, Rope Team, Action Room and Project
function linkRow(o, l) {
  const oid = linkOther(l, o.id);
  const k = objKind(oid);
  const t = byId(k, oid);
  if (!t || (k === 'ropes' && !ropeExists(t))) return '';
  const out = l.source_id === o.id;
  const rel = out ? linkTypeLabel(l.link_type) : LINK_INVERSE[l.link_type] || linkTypeLabel(l.link_type);
  const open = objOpenable(k, t);
  const name = open ? L(h(objName(oid)), OBJ_ROUTE[k], { id: oid }, 'lnk') : h(objName(oid));
  const lock = !open && SPACE_KINDS.includes(k) ? `<span class="pill p-grey" title="A link does not give access. Open it only if you are independently a member.">${ic('lock', 12)} Link only</span>` : '';
  const unlink = !l.primary && (l.created_by === myId() || linkAuth(objKind(o.id), o)) && o.state !== 'Closed' ? B('Unlink', 'unlinkObj', { id: l.id }, 'btn-g btn-sm') : '';
  const info = B('Details', 'linkInfo', { id: l.id, o: o.id }, 'btn-g btn-sm');
  const share = linkAuth(objKind(o.id), o) && o.state !== 'Closed' && refHarvests(objKind(o.id), o).length ? B('Share records', 'linkShare', { id: l.id, o: o.id }, 'btn-g btn-sm') : '';
  const nRef = (l.refs || []).length;
  return lrow(
    OBJ_ICON[k] || 'link',
    name,
    `${h(rel)} · ${OBJ_LABEL(k)}${objState(k, t) ? ' · ' + h(objState(k, t)) : ''}${l.created_by ? ' · linked by ' + (l.byLabel ? h(l.byLabel) : nm(l.created_by)) : ''}${l.created_at ? ' · ' + fmt(l.created_at) : ''}${l.purpose ? '<br><span class="cap">Purpose: ' + h(l.purpose) + '</span>' : ''}<br><span class="cap">Visibility: ${h(linkVisLabel(l.vis))} · ${linkCycleTxt(l)}${nRef ? ' · ' + nRef + ' record' + (nRef > 1 ? 's' : '') + ' shared by reference' : ''}</span>`,
    `<span class="row" style="gap:6px">${lock}${info}${share}${unlink}</span>`,
    OBJ_TILE[k] || 't-soft',
  );
}
// JF-35: the full SpaceLink record.
A.linkInfo = d => {
  const l = allLinks().find(x => x.id === d.id);
  const end = id => {
    const kk = objKind(id);
    return OBJ_LABEL(kk) + ' · ' + (objOpenable(kk, byId(kk, id)) ? L(h(objName(id)), OBJ_ROUTE[kk], { id }, 'lnk') : h(objName(id)));
  };
  modal('Space link', () =>
    dl([
      ['Source', end(l.source_id)],
      ['Destination', end(l.target_id)],
      ['Relationship', h(linkTypeLabel(l.link_type)) + (l.primary ? ' ' + pill('Primary origin', 'p-teal') : '')],
      ['Purpose', h(l.purpose || 'Not recorded')],
      ['Initiator', l.created_by ? nm(l.created_by) : 'Not recorded'],
      ['Approving authority', l.authority ? nm(l.authority.by) + ' · ' + h(l.authority.as) : 'Not recorded'],
      ['Authorising decision', h(l.decision || 'Not recorded')],
      ['Date', l.created_at ? fmt(l.created_at) : '—'],
      ['Visibility', h(linkVisLabel(l.vis))],
      ['Cycle', h(linkCycleTxt(l))],
      ['Referenced records', (l.refs || []).length ? (l.refs || []).map(refMeta).join('') : '<span class="cap">None</span>'],
    ]) + banner('info', 'Reference only', 'This link records a relationship. It copies no content, members, roles or permissions. Referenced records share approved metadata only; their supporting evidence stays in the source space.'),
  );
};
// JF-35: share approved records of this space by reference over an existing link.
A.linkShare = d => {
  const l = allLinks().find(x => x.id === d.id);
  const o = objOf(d.o);
  const k = objKind(d.o);
  const have = new Set((l.refs || []).filter(r => r.from === o.id).map(r => r.id));
  const hs = refHarvests(k, o).filter(x => !have.has(x.id));
  clearF('lks');
  modal('Share records by reference', () =>
    `<form data-f="lks" class="col" style="gap:14px" novalidate>${errSum('lks')}<input type="hidden" name="id" value="${l.id}"><input type="hidden" name="o" value="${o.id}">${dl([
      ['From', OBJ_LABEL(k) + ' · ' + h(objName(o.id)) + ' · ' + cycleTxt(spaceCycle(k, o))],
      ['To', OBJ_LABEL(objKind(linkOther(l, o.id))) + ' · ' + h(objName(linkOther(l, o.id)))],
    ])}${
      hs.length
        ? `<fieldset class="col" style="gap:6px;border:0;padding:0;margin:0"><legend class="lbl">Approved or released Learning Harvests <span class="req">*</span></legend>${hs.map(x => fi('lks', 'r_' + x.id, h(x.scopeName || x.id) + ' · ' + h(x.state) + ' · ' + cycleTxt(x.cycle || 1), { type: 'checkbox' })).join('')}</fieldset>`
        : banner('info', 'Nothing to share', 'Every approved or released Learning Harvest of this space is already shared on this link.')
    }${fi('lks', 'decision', 'Authorising decision', { req: true, max: 300, help: 'The decision this sharing rests on, e.g. “Room decision 14 Nov: share cycle 2 lessons with the new Circle”.' })}${banner('info', 'Reference only', 'The other space sees the approved metadata and the failure summary. The Harvest and its supporting evidence stay here; nothing is copied and no access is granted.')}<div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit" ${hs.length ? '' : 'disabled'}>Share by reference</button></div></form>`,
  );
};
F.lks = d => {
  const l = allLinks().find(x => x.id === d.id);
  const o = objOf(d.o);
  const k = objKind(d.o);
  const ok_ = refHarvests(k, o).map(x => x.id);
  const picked = Object.keys(d).filter(n => n.startsWith('r_') && d[n] === 'yes').map(n => n.slice(2));
  const bad = picked.filter(id => !ok_.includes(id));
  if (bad.length) return deny('only this space’s own released Learning Harvests can be shared by reference');
  // JF-92: the receiving space's audience must be covered by the release
  const dest = linkOther(l, o.id);
  const shut = picked.map(id => [id, lrGate(byId('harvests', id), dest)]).filter(([, g]) => !g.ok);
  if (shut.length) {
    audit('Learning reuse refused', l.id, shut.map(([id, g]) => id + ': ' + g.why).join('; '), 'denied');
    UI.modal = null;
    return deny(shut[0][1].why);
  }
  if (!validate('lks', d, { decision: [['req', 'Record the decision this sharing rests on.']], _pick: [['fn', { f: () => picked.length > 0, m: 'Choose at least one Learning Harvest.' }]] })) return render();
  l.refs = l.refs || [];
  picked.filter(id => !l.refs.some(r => r.id === id)).forEach(id => {
    l.refs.push(mkRef(o.id, id, d.decision.trim()));
    const x = byId('harvests', id);
    lrCreate(x, dest, { limits: 'As shared on the link: ' + d.decision.trim(), attribution: x.scopeName + ' — Learning Harvest v' + (x.ver || 1) + ', ' + objName(o.id), via: 'link', link: l.id });
  });
  const other = objOf(linkOther(l, o.id));
  if (other && SPACE_KINDS.includes(objKind(other.id))) sysMsg(other, picked.length + ' Learning Harvest' + (picked.length > 1 ? 's' : '') + ' shared by reference from ' + objName(o.id) + '. Approved metadata only; supporting evidence stays there.');
  audit('Records shared by reference', l.id, picked.join(', ') + ' from ' + o.id + ' · decision: ' + d.decision.trim() + ' · nothing copied');
  UI.modal = null;
  clearF('lks');
  toast('Shared by reference. Nothing was copied and no access was granted.');
  ok();
};
function linkCard(k, o) {
  if (!o) return '';
  const ls = linksOf(o.id).filter(l => !ropeHiddenId(linkOther(l, o.id)) && linkVisible(l));
  const shared = ls.flatMap(l => (l.refs || []).filter(r => r.from !== o.id));
  const prim = ls.find(l => l.source_id === o.id && l.primary);
  const others = ls.filter(l => l !== prim);
  const originNote = !prim && o.origin && o.origin.type && !ropeHiddenId(o.origin.id) ? lrow('flag', h(o.origin.type), (o.origin.basis || o.mandate ? 'Basis: ' + h(o.origin.basis || o.mandate) : 'Direct entry') + (o.origin.by ? ' · ' + nm(o.origin.by) : ''), '', 't-soft') : '';
  const acts = [];
  const make = (m, icon, lbl) => canMake(k, o, m) && acts.push(B(ic(icon, 14) + lbl, 'linkMake', { k, id: o.id, make: m }, 'btn-s btn-sm'));
  make('circles', 'users', 'Create linked Circle');
  make('ropes', 'route', 'Form linked Rope Team');
  make('rooms', 'room', (linkAuth(k, o) || canCreateRoom() ? 'Create' : 'Propose') + ' linked ' + WL());
  if (linkAuth(k, o)) acts.push(B(ic('link', 14) + 'Link existing', 'linkExisting', { k, id: o.id }, 'btn-s btn-sm'));
  const body =
    `<div class="col" style="gap:4px"><span class="over">Primary origin</span>${prim ? linkRow(o, prim) : originNote || '<p class="cap">None recorded, or none you can see.</p>'}</div>` +
    `<div class="col" style="gap:4px;margin-top:12px"><span class="over">Related objects</span>${others.map(l => linkRow(o, l)).join('') || '<p class="cap">Nothing linked yet.</p>'}</div>` +
    (shared.length ? `<div class="col" style="gap:4px;margin-top:12px"><span class="over">Shared with this space by reference</span>${shared.map(refMeta).join('')}</div>` : '') +
    lrSpaceBlock(o) +
    `<p class="cap" style="margin-top:12px">A link is a reference. It never copies content, members, roles or permissions${k === 'ropes' ? '. This Rope Team’s notes, support details, check-ins and chat are <b>' + ROPE_ONLY + '</b> and never appear in linked spaces' : ''}.</p>` +
    (acts.length ? `<div class="row wrap gate-act">${acts.join('')}</div>` : '') +
    (SPACE_KINDS.includes(k) ? backActions(k, o) : '');
  return card('Linked objects', 'Separate collaboration objects, linked in any order. Not stages.', body, '', 'gate-card');
}
// A compact strip on the Overview tab: this object, where it came from and what it is linked to.
function linkStrip(k, o) {
  // a room that belongs to a project shows where the project is now, and lets its owner or steward move it here
  const pj = SPACE_KINDS.includes(k) ? projOf(k, o) || linkedObjs(o.id, 'projects')[0] : null;
  const bar = pj ? projRoomBar(pj, k) : '';
  const ls = linksOf(o.id).filter(l => !ropeHiddenId(linkOther(l, o.id)) && linkVisible(l));
  const ownOrigin = o.origin && o.origin.type && !ropeHiddenId(o.origin.id);
  if (!ls.length && !ownOrigin) return bar;
  const prim = ls.find(l => l.source_id === o.id && l.primary);
  const step = (kk, t, lbl, here) =>
    `<li class="jstep is-done${here ? ' is-here' : ''}"${here ? ' aria-current="step"' : ''}><span class="tile ${OBJ_TILE[kk] || 't-soft'}">${ic(OBJ_ICON[kk] || 'flag', 16)}</span><div class="jbody"><span class="jlabel">${lbl}${here ? ' <span class="jhere">You are here</span>' : ''}</span><span class="jname">${t}</span></div></li>`;
  const ref = id => {
    const kk = objKind(id);
    const t = byId(kk, id);
    return objOpenable(kk, t) ? L(h(objName(id)), OBJ_ROUTE[kk], { id }, 'lnk') : h(objName(id)) + (kk === 'ropes' ? ' ' + ic('lock', 12) : '');
  };
  const items = [];
  if (prim) items.push(step(objKind(prim.target_id), ref(prim.target_id), 'Primary origin · ' + OBJ_LABEL(objKind(prim.target_id))));
  else if (ownOrigin) items.push(step('', h(o.origin.type), 'Primary origin'));
  items.push(step(k, h(o.name || o.title), OBJ_LABEL(k), true));
  ls.filter(l => l !== prim).forEach(l => {
    const id = linkOther(l, o.id);
    const out = l.source_id === o.id;
    items.push(step(objKind(id), ref(id), (out ? linkTypeLabel(l.link_type) : LINK_INVERSE[l.link_type]) + ' · ' + OBJ_LABEL(objKind(id))));
  });
  return bar + `<section class="journey" aria-label="Linked objects"><div class="jhead"><span class="jtitle">${ic('link', 15)}Lineage</span><span class="cap jsum">separate objects · linked by reference · no membership or permission is inherited</span></div><ol class="jsteps jsteps-free">${items.join('')}</ol></section>`;
}

// ---- create a linked object from here
A.linkMake = d => {
  const o = byId(d.k, d.id);
  if (!canMake(d.k, o, d.make)) return deny('you cannot create a linked ' + OBJ_LABEL(d.make) + ' from here');
  if (d.make === 'circles') return A.newCircle({ fromKind: d.k, fromId: d.id });
  if (d.make === 'ropes') return A.newRope({ fromKind: d.k, fromId: d.id });
  const origin = { circles: 'Circle decision', ropes: 'Rope Team recommendation', rooms: WL(), projects: 'Project' }[d.k];
  return A.newRoom(d.k === 'projects' ? { origin, project: d.id } : { origin, oid: d.id });
};
// ---- link an existing object you are authorised in. The link only records the relationship.
const linkCandidates = (k, o) => {
  const have = new Set([o.id, ...linkedIds(o.id)]);
  return [
    ...S.circles.filter(c => inCtx(c) && c.state === 'Active' && (memberOf(c) || c.facilitator === myId())).map(c => ['circles', c]),
    ...S.ropes.filter(r => inCtx(r) && r.state === 'Active' && memberOf(r)).map(r => ['ropes', r]),
    ...S.rooms.filter(r => inCtx(r) && r.state === 'Active' && memberOf(r)).map(r => ['rooms', r]),
    ...S.projects.filter(p => inCtx(p) && p.status === 'Accepted' && (p.owner === myId() || (role() === 'F' && p.stewards.includes(myId())))).map(p => ['projects', p]),
  ].filter(([, t]) => !have.has(t.id));
};
A.linkExisting = d => {
  clearF('lkx');
  const o = byId(d.k, d.id);
  const cands = linkCandidates(d.k, o);
  const hs = refHarvests(d.k, o);
  UI.form.lkx = { type: 'related-to', vis: 'both' };
  modal('Link an existing object to ' + h(o.name || o.title), () =>
    `<form data-f="lkx" class="col" style="gap:14px" novalidate>${errSum('lkx')}<input type="hidden" name="k" value="${d.k}"><input type="hidden" name="id" value="${o.id}">${dl([
      ['Source', OBJ_LABEL(d.k) + ' · ' + h(o.name || o.title) + ' · ' + cycleTxt(spaceCycle(d.k, o))],
      ['Approving authority', nm(myId()) + ' · ' + h(linkAuthAs(d.k, o))],
    ])}${
      cands.length
        ? fi('lkx', 'to', 'Destination', { type: 'select', req: true, ph: 'Choose', opts: cands.map(([kk, t]) => [t.id, OBJ_LABEL(kk) + ' · ' + (t.name || t.title)]), help: 'Only objects you are a member of, or are authorised for, in this programme.' })
        : banner('info', 'Nothing to link', 'You are not a member of another active Circle, Rope Team or ' + WL() + ' in this programme.')
    }${fi('lkx', 'type', 'Relationship', { type: 'select', req: true, opts: LINK_TYPES.filter(([v]) => v !== 'originated-from'), help: 'How this object relates to the one you link. Primary Origin is set when an object is created and is not changed.' })}${fi('lkx', 'purpose', 'Purpose', { req: true, max: 300, ph: 'e.g. Carry the lessons from cycle 2 into the new Circle' })}${fi('lkx', 'decision', 'Authorising decision', { req: true, max: 300, help: 'The decision this link rests on, e.g. “Room decision 14 Nov”.' })}${fi('lkx', 'vis', 'Visibility', { type: 'select', opts: LINK_VIS, help: 'Who sees this link and the records it references. Programme staff and the authority of either space always see it.' })}${
      hs.length
        ? `<fieldset class="col" style="gap:6px;border:0;padding:0;margin:0"><legend class="lbl">Share records by reference (optional)</legend>${hs.map(x => fi('lkx', 'r_' + x.id, h(x.scopeName || x.id) + ' · ' + h(x.state) + ' · ' + cycleTxt(x.cycle || 1), { type: 'checkbox' })).join('')}<span class="help">Approved metadata and the failure summary only. The Harvest and its supporting evidence stay in this space.</span></fieldset>`
        : ''
    }${banner('info', 'Reference only', 'Linking does not copy content, add members or grant permissions in either direction. People see the other object’s name; they open it only if they are independently a member.')}<div class="actions"><span></span><button class="btn btn-p" type="submit" ${cands.length ? '' : 'disabled'}>Link</button></div></form>`,
  );
};
F.lkx = d => {
  if (!validate('lkx', d, { to: ['req'], type: ['req'], purpose: [['req', 'Say why these spaces are linked.']], decision: [['req', 'Record the decision this link rests on.']] })) return render();
  const o = byId(d.k, d.id);
  const tk = objKind(d.to);
  if (!linkCandidates(d.k, o).some(([, t]) => t.id === d.to)) return deny('you can link only objects you belong to or are authorised for');
  const okH = refHarvests(d.k, o).map(x => x.id);
  const picked = Object.keys(d).filter(n => n.startsWith('r_') && d[n] === 'yes').map(n => n.slice(2));
  if (picked.some(id => !okH.includes(id))) return deny('only this space’s own released Learning Harvests can be shared by reference');
  // JF-92: the destination's audience must be covered by the release
  const shut = picked.map(id => [id, lrGate(byId('harvests', id), d.to)]).filter(([, g]) => !g.ok);
  if (shut.length) {
    audit('Learning reuse refused', o.id, shut.map(([id, g]) => id + ': ' + g.why).join('; '), 'denied');
    UI.modal = null;
    return deny(shut[0][1].why);
  }
  const l = addLink(d.k, o.id, tk, d.to, d.type, false, { purpose: d.purpose.trim(), decision: d.decision.trim(), vis: d.vis, refs: picked.map(id => mkRef(o.id, id, d.decision.trim())), asKind: d.k, asObj: o });
  if (!l) {
    toast('These two are already linked.', 'warn');
    return render();
  }
  const t = byId(tk, d.to);
  // JF-92: each Harvest shared on the new link is a LearningReference in the destination
  picked.forEach(id => {
    const x = byId('harvests', id);
    lrCreate(x, d.to, { limits: 'As stated on the link: ' + d.purpose.trim(), attribution: x.scopeName + ' — Learning Harvest v' + (x.ver || 1) + ', ' + objName(o.id), via: 'link', link: l.id });
  });
  [o, t].forEach(x => SPACE_KINDS.includes(objKind(x.id)) && sysMsg(x, 'Linked by reference: ' + (x === o ? t.name || t.title : o.name || o.title) + ' (' + linkTypeLabel(d.type) + '). Nothing was copied.'));
  if (byId('projects', d.to)) byId('projects', d.to).history.push({ at: today(), t: 'Linked by reference to ' + OBJ_LABEL(d.k) + ' ' + (o.name || o.title) });
  UI.modal = null;
  clearF('lkx');
  toast('Linked. No members, roles or content moved.');
  ok();
};
A.unlinkObj = d => {
  const l = allLinks().find(x => x.id === d.id);
  if (!l || l.primary) return deny('the Primary Origin cannot be unlinked');
  S.links = S.links.filter(x => x !== l);
  audit('Object link removed', l.source_id, l.link_type + ' → ' + l.target_id);
  toast('Link removed. Both objects are unchanged.');
  ok();
};

// ---------- JF-92 (CAP-09 / CAP-10 / CAP-13): released-learning reuse and next-cycle authorisation ----------
// A Learning Harvest is reused in another space only if it was expressly released to the receiving audience:
// the same organisation (tenant) needs the "Organisation report" release; another organisation needs the "Public
// showcase" release and cross-organisation sharing allowed for both organisations and programmes. A person with
// authority in the receiving space accepts it (and may record an approved adaptation); AI only suggests. Each reuse
// is stored as a LearningReference: original ID and version, limits, attribution and adaptation — never sections,
// private notes, contributions or dissent, which stay with the source. Reuse never creates a project, reopens a
// closed space, moves members, evidence or commitments, or crosses into another context by itself.
const hvTenant = x => {
  const sp = typeof hvSpace === 'function' ? hvSpace(x) : null;
  return ctxOrg((sp && sp.ctx) || (typeof hvCtx === 'function' ? hvCtx(x) : null));
};
const lrRefs = () => (S.learningRefs = S.learningRefs || []);
function lrGate(x, toId) {
  const tk = objKind(toId);
  const t = tk && byId(tk, toId);
  if (!x) return { ok: false, why: 'Learning Harvest not found' };
  if (!t || ![...SPACE_KINDS, 'projects'].includes(tk)) return { ok: false, why: 'choose a Circle, Rope Team, ' + WL() + ' or project' };
  if (t.id === x.scope) return { ok: false, why: 'this is the Harvest’s own space' };
  const open = tk === 'projects' ? t.status === 'Accepted' && !['Final review', 'Closed'].includes(t.stage) : t.state === 'Active';
  if (!open) return { ok: false, why: 'the receiving space is not active — released learning never reopens a closed space' };
  const from = hvTenant(x);
  const to = ctxOrg(t.ctx);
  const cross = from !== to;
  const aud = cross ? 'Public showcase' : 'Organisation report';
  if (x.state !== 'Released' || !(x.cleared || []).some(c => c.aud === aud))
    return { ok: false, aud, cross, why: cross ? 'the receiving space belongs to another organisation (' + orgName(to) + '); this Harvest is not released to ' + hvAudLbl('Public showcase') : 'this Harvest is not released to ' + hvAudLbl('Organisation report') };
  if (cross && !(tenantScope(from, 'xorg') && tenantScope(to, 'xorg') && progScope(hvCtx(x), 'xorg') && progScope(t.ctx, 'xorg')))
    return { ok: false, aud, cross, why: 'cross-organisation sharing is not allowed between ' + orgName(from) + ' and ' + orgName(to) };
  return { ok: true, aud, cross };
}
// Spaces where this person may accept learning: their authority there (lead, facilitator, Rope Team mentor/owner).
const lrTargets = x => SPACE_KINDS.flatMap(k => S[k].filter(o => o.id !== x.scope && linkAuth(k, o)).map(o => [k, o]));
const lrSeesSrc = x => (typeof hvMember === 'function' && hvMember(x)) || ['F', 'A'].includes(role()) || x.by === myId();
function lrCreate(x, to, o) {
  const tk = objKind(to);
  const t = byId(tk, to);
  const g = lrGate(x, to);
  const r = {
    id: uid('lr'),
    hv: x.id,
    ver: x.ver || 1,
    title: x.scopeName,
    srcSpace: x.scope,
    srcTenant: hvTenant(x),
    to,
    toKind: tk,
    toCtx: t.ctx,
    toTenant: ctxOrg(t.ctx),
    aud: g.aud,
    cross: !!g.cross,
    limits: o.limits,
    attribution: o.attribution,
    adaptation: o.adaptation || '',
    adaptedBy: o.adaptation ? myId() : null,
    acceptedBy: myId(),
    at: now(),
    ai: !!o.ai,
    via: o.via || 'reuse',
    link: o.link || null,
    state: 'Active',
    uses: [],
  };
  lrRefs().push(r);
  if (tk === 'projects') t.history.push({ at: today(), t: 'Learning reused by reference: ' + x.scopeName + ' v' + r.ver + ' (' + g.aud + ')' });
  if (SPACE_KINDS.includes(tk)) sysMsg(t, 'Learning reused by reference: “' + x.scopeName + '” v' + r.ver + ' (' + g.aud + '). Nothing was copied; members, evidence and commitments stay where they are.');
  [x.by, x.subject].filter(p => p && p !== myId()).forEach(p => notify(p, 'Your Learning Harvest “' + x.scopeName + '” was reused by reference in ' + (t.name || t.title) + ' (attributed: ' + o.attribution + ')', 'harvest', { id: x.id }));
  audit('Learning reused by reference', r.id, x.id + ' v' + r.ver + ' → ' + to + ' · ' + g.aud + (g.cross ? ' · cross-organisation' : '') + (o.ai ? ' · from an AI suggestion, accepted by a person' : ''));
  return r;
}
// AI may suggest where else the learning could help (advisory). Only spaces the gate allows, never already referenced.
function lrSuggest(x) {
  if (!(typeof adapterUp === 'function' && adapterUp('ai') && purposeOn('ai', myId()))) return [];
  return lrTargets(x)
    .filter(([, o]) => lrGate(x, o.id).ok && !lrRefs().some(r => r.hv === x.id && r.to === o.id))
    .slice(0, 2);
}
// "Reuse this learning" on a Learning Harvest.
function lrHvCard(x) {
  const refs = lrRefs().filter(r => r.hv === x.id);
  const can = lrSeesSrc(x) && lrTargets(x).length > 0;
  const rel = x.state === 'Released';
  const sug = rel && can ? lrSuggest(x) : [];
  const rows = refs.map(r => lrow('link', h(objName(r.to)) + ' · v' + r.ver, h(r.aud) + (r.cross ? ' · another organisation' : '') + ' · accepted by ' + nm(r.acceptedBy) + ' · ' + fmt(r.at) + (r.state !== 'Active' ? ' · <b>' + h(r.state) + '</b>' : ''), '', 't-soft')).join('');
  return card(
    'Reuse this learning',
    'Only released learning is reused, only in a space whose audience the release covers, and only by reference. It never starts a project or a new cycle by itself.',
    (rows || '<p class="cap">Not reused anywhere yet.</p>') +
      (sug.length ? `<div class="col" style="gap:6px;margin-top:8px">${aiTag('AI suggestion · advisory — a person decides')}${sug.map(([k, o]) => `<div class="row wrap" style="gap:6px"><span class="cap">Could help ${OBJ_LABEL(k)} · ${h(o.name)}</span>${B('Review this suggestion', 'lrNew', { hv: x.id, to: o.id, ai: 1 })}</div>`).join('')}</div>` : '') +
      (!rel ? '<p class="cap">Release it to an audience first: same organisation needs “' + h(hvAudLbl('Organisation report')) + '”, another organisation needs “' + h(hvAudLbl('Public showcase')) + '”.</p>' : ''),
    rel && can ? B(ic('link', 14) + 'Reuse in another space', 'lrNew', { hv: x.id }) : '',
  );
}
A.lrNew = d => {
  const x = byId('harvests', d.hv);
  clearF('lr');
  UI.form.lr = { to: d.to || '', attribution: x.scopeName + ' — Learning Harvest v' + (x.ver || 1) + ', ' + objName(x.scope) + (x.approvedBy ? ', approved by ' + P(x.approvedBy).name : ''), ai: d.ai ? '1' : '' };
  modal('Reuse learning by reference', () => {
    const to = fv('lr', 'to');
    const g = to ? lrGate(x, to) : null;
    return `<form data-f="lr" class="col fgap" novalidate>${errSum('lr')}<input type="hidden" name="hv" value="${x.id}"><input type="hidden" name="ai" value="${h(fv('lr', 'ai'))}">${d.ai ? banner('info', 'Suggested by AI — you decide', 'AI only suggested this space. Nothing is reused unless you accept it below.') : ''}
  ${dl([['Source', h(x.scopeName) + ' · version v' + (x.ver || 1)], ['Released to', h(hvRelStr(x))]])}
  ${fi('lr', 'to', 'Receiving space', { type: 'select', req: true, ph: 'Select', ch: 'lrTo', opts: lrTargets(x).map(([k, o]) => [o.id, OBJ_LABEL(k) + ' · ' + o.name + (ctxOrg(o.ctx) !== hvTenant(x) ? ' (' + orgName(ctxOrg(o.ctx)) + ')' : '')]), help: 'Spaces where you have authority to accept learning.' })}
  ${g ? (g.ok ? banner('ok', 'Allowed', 'Released to ' + g.aud + (g.cross ? '; cross-organisation sharing is allowed' : '') + '.') : banner('err', 'Not allowed', h(g.why[0].toUpperCase() + g.why.slice(1)) + '.')) : ''}
  ${fi('lr', 'limits', 'Limitations for this context', { type: 'textarea', rows: 2, req: true, ph: 'e.g. A 12-stop pilot in one ward; not tested in winter' })}
  ${fi('lr', 'attribution', 'Attribution', { req: true })}
  ${fi('lr', 'adaptation', 'Approved adaptation for this space (optional)', { type: 'textarea', rows: 2, help: 'How it is adapted here. Recorded as approved by you.' })}
  ${fi('lr', 'ok', 'I accept this learning for the receiving space, by reference only. No project, cycle, members, evidence or commitments are created or moved.', { type: 'checkbox', req: true })}
  <div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit">Accept and reuse</button></div></form>`;
  });
};
A.lrTo = (d, el) => {
  snapForms();
  UI.form.lr = { ...(UI.form.lr || {}), to: el.value };
  render();
};
F.lr = d => {
  const x = byId('harvests', d.hv);
  const g = d.to ? lrGate(x, d.to) : null;
  const rules = { to: [['fn', { f: v => lrTargets(x).some(([, o]) => o.id === v), m: 'Choose a space where you have authority.' }]], limits: ['req'], attribution: ['req'], ok: [['req', 'Tick to accept it for the receiving space.']] };
  if (g && !g.ok) rules.to = [['fn', { f: () => false, m: 'Not allowed: ' + g.why + '.' }]];
  if (!validate('lr', d, rules)) {
    if (g && !g.ok) audit('Learning reuse refused', x.id, '→ ' + d.to + ' · ' + g.why, 'denied');
    return render();
  }
  lrCreate(x, d.to, { limits: d.limits.trim(), attribution: d.attribution.trim(), adaptation: (d.adaptation || '').trim(), ai: d.ai === '1' });
  UI.modal = null;
  clearF('lr');
  toast('Reused by reference. Nothing was copied.');
  ok();
};
// The receiving space lists its LearningReferences: what it reuses, from which version, with limits and attribution.
function lrSpaceBlock(o) {
  const refs = lrRefs().filter(r => r.to === o.id);
  if (!refs.length) return '';
  const row = r => {
    const x = byId('harvests', r.hv);
    const live = x && lrGate(x, o.id).ok;
    const newer = x && (x.ver || 1) !== r.ver;
    const st = r.state !== 'Active' ? pill(r.state, 'p-amber') : !live ? pill('No longer released to this audience', 'p-amber') : newer ? pill('Source is now v' + x.ver + ' — check it still fits', 'p-amber') : pill('Released · ' + r.aud, 'p-green');
    const canProj = memberOf(o) && can('projects') && r.state === 'Active' && live;
    return `<div class="col lk-ref" style="gap:4px;padding:10px 0;border-top:1px solid var(--line,#e5e7eb)"><span class="row wrap" style="gap:6px"><b>${h(r.title)}</b> <span class="cap">v${r.ver}</span>${st}${r.ai ? aiTag('suggested by AI · accepted by a person') : ''}</span><span class="cap">Limits: ${h(r.limits)}</span><span class="cap">Attribution: ${h(r.attribution)}</span>${r.adaptation ? `<span class="cap">Adaptation (approved by ${nm(r.adaptedBy)}): ${h(r.adaptation)}</span>` : ''}${live && x.sections && x.sections.Learning ? `<span class="cap">Released learning: ${h(x.sections.Learning)}</span>` : ''}<span class="cap">Accepted by ${nm(r.acceptedBy)} · ${fmt(r.at)}${(r.uses || []).length ? ' · used to start ' + r.uses.map(u => h((byId('projects', u.project) || {}).title || u.project)).join(', ') : ''}</span>${canProj ? `<div>${B('Start a new project from this learning', 'go', { r: 'newproject', lr: r.id })}</div>` : ''}</div>`;
  };
  return `<div class="col" style="gap:4px;margin-top:12px"><span class="over">Learning reused here (by reference)</span>${refs.map(row).join('')}</div>`;
}
