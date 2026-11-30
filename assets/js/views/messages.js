// ---------- MESSAGES: threaded discussion for Circles, Rope Teams and Action Rooms (D-04, E04, OI-05) ----------
// One conversation per space. Members only; moderation follows the person's role in that space.
UI.chat = UI.chat || {};
const CHAT_KINDS = {
  circles: 'Circle',
  pathways: 'Pathway',
  ropes: 'Rope Team',
  dms: 'Direct message',
  spchats: 'Project',
  get rooms() {
    return WL();
  },
};
const CHAT_ROUTE = { circles: 'circle', ropes: 'rope', rooms: 'room' };
const CHAT_IC = { circles: 'users', ropes: 'route', rooms: 'room', dms: 'message', pathways: 'route', spchats: 'megaphone' };
// Tile colour per conversation kind (list and thread header).
const CHAT_TILE = { circles: 'c t-purple', rooms: 'a t-navy', dms: 'd t-soft', ropes: 'r t-teal', pathways: 'p t-ember', spchats: 'p t-ember' };
const IMG_RE = /\.(png|jpe?g|gif|webp|heic)$/i;
const chatSpaces = (pid = myId()) => [
  ...S.circles.filter(c => inCtx(c) && memberOf(c, pid)).map(o => ({ kind: 'circles', o })),
  ...S.ropes.filter(r => inCtx(r) && memberOf(r, pid)).map(o => ({ kind: 'ropes', o })),
  ...S.rooms.filter(r => inCtx(r) && memberOf(r, pid) && r.state !== 'Draft').map(o => ({ kind: 'rooms', o })),
  ...(S.dms || []).filter(r => memberOf(r, pid)).map(o => ({ kind: 'dms', o })),
  ...pwConvos(pid).map(o => ({ kind: 'pathways', o })),
  ...spConvos(pid).map(o => ({ kind: 'spchats', o })),
];
// ---- sponsor project group chats (S.spchats, applications.js): the sponsor and the people they shortlisted.
// The same store the Sponsor uses in their project's Chat room, so every message is shared both ways. Listed here
// for the shortlisted members (active in the group); the Sponsor keeps working from their project page.
const spConvos = (pid = myId()) => (S.spchats || []).filter(c => inCtx(c) && (c.members || []).some(m => m.pid === pid && m.status === 'Active'));
const isSpConvo = o => (S.spchats || []).includes(o);
// The group is named after the project (live title, so a renamed project shows its new name).
const spProj = c => byId('projects', c.pr);
const chatName = o => (isSpConvo(o) ? (spProj(o) || {}).title || String(o.name || '').replace(/^Discussion · /, '') : o.name);
// ---- pathway review conversations: the pathway owner, the Organization Admin and the Reviewer.
// Messages shows the same thread (p.thread) and activity log as the pathway's "Conversation & activity" dialog.
const PW_REVIEW = ['Awaiting reviewer', 'In review', 'Clarification requested'];
const pwInConvo = (p, pid = myId()) => [p.by, p.pid, p.reviewer].includes(pid) || ctxAdmins(p.ctx).includes(pid);
const pwConvos = (pid = myId()) =>
  (S.pathways || []).filter(p => inCtx(p) && (p.reviewer || PW_REVIEW.includes(p.state) || (p.thread || []).length) && pwInConvo(p, pid));
const isPwConvo = o => (S.pathways || []).includes(o);
// Messages first-class, activity as system lines; oldest first.
const pwChat = p =>
  [...(p.thread || []).map(m => ({ id: m.id, by: m.by, at: m.at, t: m.text, cv: m.kind, att: m.att })), ...(p.activity || []).map(a => ({ sys: true, at: a.at, t: (a.by && !a.t.includes(P(a.by).name) ? P(a.by).name + ': ' : '') + a.t }))].sort((a, b) =>
    String(a.at).localeCompare(String(b.at)),
  );
// A conversation that carries a sponsor's alias shows the sponsor under it to everyone but themselves.
const cvAnon = (o, pid) => !!o.alias && pid === o.sponsor && pid !== myId();
// JF-42: a selected team member also sees the name once the Sponsor disclosed it (views/sponsor.js).
const cvSpP = o => (o.pr && byId('projects', o.pr)) || null;
const cvNm = (o, pid) => (cvAnon(o, pid) ? (cvSpP(o) ? spAliasFor(cvSpP(o)) : h(o.alias)) : nm(pid));
const cvIni = (o, pid) => (cvAnon(o, pid) ? 'S' : ini(pid));
const cvDisp = (o, pid) => (cvAnon(o, pid) ? (cvSpP(o) ? spAliasTxt(cvSpP(o)) : o.alias) : P(pid).display);
const chatMsgs = o => (isPwConvo(o) ? pwChat(o) : isSpConvo(o) ? o.msgs || [] : o.chat || []);
const hasChats = () => !!S && !!S.session && chatSpaces().length > 0;
const readMark = (id, pid = myId()) => ((S.chatRead || {})[pid] || {})[id] || '';
const unreadIn = (o, pid = myId()) => {
  const r = readMark(o.id, pid);
  return chatMsgs(o).filter(m => !m.sys && m.by !== pid && m.at > r).length;
};
const unreadTotal = () => chatSpaces().reduce((a, x) => a + unreadIn(x.o), 0);
function markRead(o) {
  const last = chatMsgs(o).slice(-1)[0];
  if (!last) return;
  S.chatRead = S.chatRead || {};
  const mine = (S.chatRead[myId()] = S.chatRead[myId()] || {});
  if ((mine[o.id] || '') < last.at) {
    mine[o.id] = last.at;
    S.notifs.filter(n => n.pid === myId() && !n.read && (n.chat === o.id || (n.r === 'spchat' && n.p && n.p.id === o.id))).forEach(n => (n.read = true));
    save();
  }
}
function sysMsg(o, t) {
  if (!o || !o.chat) return;
  o.chat.push({ id: uid('m'), sys: true, at: now(), t });
}
// Who may post, and why not when they cannot.
function chatAccess(kind, o) {
  const mem = memberOf(o);
  const mod = sCan(kind, o, 'moderate') || (kind === 'circles' && spaceAdmin('circles', o));
  let ro = '';
  if (!mem) ro = 'View only. You are not a member of this ' + CHAT_KINDS[kind] + '.';
  else if (!sCan(kind, o, 'post')) ro = 'You are an Observer here. You can read the conversation but not post.';
  else if (o.state === 'Paused/Repair') ro = 'This Circle is paused for repair. Members can read but not post.';
  else if (o.state !== 'Active') ro = 'This ' + CHAT_KINDS[kind] + ' is ' + o.state.toLowerCase() + '. The conversation is read-only.';
  return { mem, mod, ro };
}
const tm = s => {
  const d = new Date(s.length <= 10 ? s + 'T00:00:00' : s);
  return isNaN(d) ? '' : d.toTimeString().slice(0, 5);
};
function dayLabel(s) {
  const d = s.slice(0, 10);
  const t = today();
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  if (d === t) return 'Today';
  if (d === y) return 'Yesterday';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
function shortWhen(s) {
  if (!s) return '';
  const d = s.slice(0, 10);
  if (d === today()) return tm(s);
  const diff = (new Date(today()) - new Date(d)) / 864e5;
  if (diff < 7) return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
const attOf = m => (m.att ? (typeof m.att === 'string' ? { n: m.att, mb: null } : m.att) : null);
function attCard(a, mine) {
  const ext = (a.n.split('.').pop() || '').toUpperCase().slice(0, 4);
  const img = IMG_RE.test(a.n);
  return `<button type="button" class="matt ${img ? 'img' : ''} ${mine ? 'mine' : ''}" data-a="fakeDl" data-n="${h(a.n)}" title="Download ${h(a.n)}">${img ? `<span class="mthumb">${ic('image', 22)}</span>` : `<span class="mext">${h(ext || 'FILE')}</span>`}<span class="mattb"><span class="mattn">${h(a.n)}</span><span class="mattm">${a.mb != null ? a.mb + ' MB' : 'File'} · ${img ? 'Image' : 'Document'}</span></span>${ic('download', 16)}</button>`;
}
function chatPreview(o) {
  const m = chatMsgs(o).filter(x => !x.hidden).slice(-1)[0];
  if (!m) return 'No messages yet';
  if (m.sys) return h(m.t);
  const who = m.by === myId() ? 'You' : h(cvDisp(o, m.by));
  const a = attOf(m);
  if (m.poll) return `${who}: ${ic('vote', 12)} Poll: ${h(m.t)}`;
  return `${who}: ${a && !m.t ? ic(IMG_RE.test(a.n) ? 'image' : 'clip', 12) + ' ' + h(a.n) : h(m.t)}`;
}
// ---- conversation list (left pane)
function convList(sel) {
  const f = UI.chat.filter || 'all';
  const q = (UI.chat.q || '').toLowerCase();
  let list = chatSpaces()
    .map(x => ({ ...x, last: (chatMsgs(x.o).slice(-1)[0] || {}).at || '', un: unreadIn(x.o) }))
    .filter(x => f === 'all' || (f === 'unread' ? x.un > 0 : x.kind === f))
    .filter(x => !q || (chatName(x.o) + ' ' + chatMsgs(x.o).map(m => m.t).join(' ')).toLowerCase().includes(q));
  list.sort((a, b) => b.last.localeCompare(a.last));
  const unAll = unreadTotal();
  const chip = (k, l) =>
    `<button type="button" class="fchip ${f === k ? 'on' : ''}" data-a="chatFilter" data-v="${k}" aria-pressed="${f === k}">${l}</button>`;
  return `<div class="mlist-h"><div class="mlist-t"><h1 class="h2">Messages</h1>${unAll ? `<span class="mun">${unAll} unread</span>` : ''}</div><p class="cap">Circles, Rope Teams, ${WL()}s and pathway reviews you take part in</p><div class="msearch-w">${ic('search', 16)}<input class="input msearch" placeholder="Search conversations" value="${h(UI.chat.q || '')}" data-ch="chatSearch" aria-label="Search conversations"></div><div class="mfilters" role="group" aria-label="Show">${chip('all', 'All')}${chip('unread', 'Unread')}${chip('circles', 'Circles')}${chip('ropes', 'Rope Teams')}${chip('rooms', WL() + 's')}${(S.dms || []).some(x => memberOf(x)) ? chip('dms', 'Direct') : ''}${pwConvos().length ? chip('pathways', 'Pathways') : ''}${spConvos().length ? chip('spchats', 'Projects') : ''}</div></div><div class="mlist" role="list">${
    list
      .map(({ kind, o, last, un }) => {
        const on = sel && sel.o.id === o.id;
        return `<button type="button" role="listitem" class="mconv ${on ? 'on' : ''} ${un ? 'un' : ''}" data-a="chatOpen" data-id="${o.id}" data-k="${kind}" ${on ? 'aria-current="true"' : ''}><span class="mav tile ${CHAT_TILE[kind]}" aria-hidden="true">${ic(CHAT_IC[kind], 18)}</span><span class="mconv-b"><span class="mconv-r"><b class="mname">${h(chatName(o))}</b><span class="mtime">${shortWhen(last)}</span></span><span class="mconv-r"><span class="mprev"><span class="sr">${CHAT_KINDS[kind]}. </span>${chatPreview(o)}</span>${un ? `<span class="mbadge" aria-label="${un} unread">${un}</span>` : o.state !== 'Active' && kind !== 'pathways' ? `<span class="mstate">${h(o.state)}</span>` : ''}</span></span></button>`;
      })
      .join('') || `<div class="mlist-empty">${empty('message', f === 'unread' ? 'No unread messages' : 'No conversations', f === 'unread' ? 'You are all caught up.' : 'You join a conversation when you become a member of a Circle, Rope Team or ' + WL() + ', or take part in a pathway review.')}</div>`
  }</div>`;
}
// ---- pathway review thread (right pane): same layout as a space conversation; posts go to the pathway's thread
function pwThread(p) {
  const c = CONVO.pathway;
  const pm = c.post(p);
  markRead(p);
  const people = [...new Set([p.by, p.pid, p.reviewer, ...ctxAdmins(p.ctx)].filter(Boolean))];
  let lastDay = '',
    prev = null;
  const rows = pwChat(p)
    .map(m => {
      let out = '';
      const day = String(m.at).slice(0, 10);
      if (day !== lastDay) {
        out += `<div class="mday"><span>${dayLabel(m.at)}</span></div>`;
        lastDay = day;
        prev = null;
      }
      if (m.sys) {
        prev = null;
        return out + `<div class="msys">${ic('clock', 13)}<span>${h(m.t)}</span><span class="mtime">${tm(m.at)}</span></div>`;
      }
      const mine = m.by === myId();
      const grouped = prev && prev.by === m.by && new Date(m.at) - new Date(prev.at) < 10 * 60000;
      prev = m;
      const k = CV_KIND[m.cv];
      const a = attOf(m);
      return (
        out +
        `<div class="mrow ${mine ? 'mine' : ''} ${grouped && !k ? 'grp' : ''}" id="msg-${m.id}">${!mine ? (grouped && !k ? '<span class="mav-sp"></span>' : `<span class="av" title="${nm(m.by)}">${ini(m.by)}</span>`) : ''}<div class="mcol">${!mine && (!grouped || k) ? `<div class="mwho">${nm(m.by)}<span class="cap"> · ${h(c.role(p, m.by) || '')}</span></div>` : ''}<div class="mbub bubble ${mine ? 'me' : ''}">${k ? `<div class="mcvk">${pill(k[0], k[1])}</div>` : ''}${m.t ? `<div class="mtext">${h(m.t).replace(/\n/g, '<br>')}</div>` : ''}${a ? attCard(a, mine) : ''}<div class="mmeta">${tm(m.at)}</div></div></div></div>`
      );
    })
    .join('');
  const draft = (UI.chat.drafts || {})[p.id] || '';
  return `<section class="mthread" aria-label="Pathway conversation: ${h(p.name)}">
  <header class="mth-h"><button type="button" class="iconbtn mback-btn" data-a="chatBack" aria-label="Back to conversations">${ic('chevl')}</button><span class="mav tile ${CHAT_TILE.pathways}" aria-hidden="true">${ic(CHAT_IC.pathways, 18)}</span><div class="mth-t"><b class="mname">${h(p.name)}</b><span class="cap">Pathway · ${h(p.state === 'Draft' && p.changeReq ? 'Change requested' : p.state)} · ${people.length} people</span></div><span class="mavs hide-sm">${people
    .slice(0, 4)
    .map(x => `<span class="av" title="${nm(x)} · ${h(c.role(p, x) || '')}">${ini(x)}</span>`)
    .join('')}</span>${B(ic('info', 14) + '<span class="mth-bl">Pathway details</span>', 'pwActivity', { id: p.id }, 'btn btn-s btn-sm')}</header>
  <div class="mpw-who cap">${[['Pathway owner', p.by], p.pid !== p.by && ['Participant', p.pid], ['Reviewer', p.reviewer]]
    .filter(Boolean)
    .map(([l, x]) => `<span><b>${l}</b> ${x ? nm(x) : 'Not assigned yet'}</span>`)
    .join('')}<span><b>Organization Admin</b> ${ctxAdmins(p.ctx).map(nm).join(', ') || '—'}</span></div>
  <div class="msgs" data-scroll="${p.id}" role="log" aria-live="polite">${rows || `<div class="mempty">${empty('message', 'No messages yet', 'Start the conversation. The pathway owner, the Organization Admin and the Reviewer see every message.')}</div>`}</div>
  ${
    !pm
      ? `<div class="mro">${ic('lock', 16)}<span>View only. Only the pathway owner, the Organization Admin and the Reviewer post here.</span></div>`
      : `<form data-f="pwchat" class="composer" novalidate><input type="hidden" name="id" value="${p.id}"><div class="mpend" hidden>${ic('clip', 14)}<span class="fname"></span>${B(ic('x', 14), 'clearFile', {}, 'mtool', 'aria-label="Remove attachment"')}</div>
  <div class="mcomp"><label class="iconbtn mattach" title="Attach a file (up to ${uploadMaxMB()} MB)">${ic('clip')}<input type="file" name="f" data-chatfile="1" accept="${uploadAccept({ except: ['video'] })}" aria-label="Attach a file" class="sr"></label><textarea name="t" rows="1" class="mta" placeholder="${h(pm.label)}" aria-label="${h(pm.label)}" data-draft="${p.id}">${h(draft)}</textarea><button class="btn btn-p msend" type="submit" aria-label="Send message" title="Send (Enter)">${ic('send', 18)}</button></div>
  <div class="mhelp">${pm.kind === 'reply' ? '<b>Replying to the clarification request.</b> ' : ''}Enter to send · Shift+Enter for a new line · kept with the pathway's full history and shown in Pathway details</div></form>`
  }</section>`;
}
// ---- sponsor project group chat (right pane): reads and writes the same S.spchats record as the Sponsor's Chat room,
// so the Sponsor and every shortlisted member see one shared conversation. The Sponsor shows under the project alias.
function spThread(c) {
  const p = spProj(c);
  const live = c.state === 'Active';
  const title = chatName(c);
  const members = [{ pid: c.sponsor }, ...c.members.filter(m => m.status === 'Active')];
  const msgs = c.msgs || [];
  const byM = Object.fromEntries(msgs.filter(m => m.id).map(m => [m.id, m]));
  const role_ = pid => (pid === c.sponsor ? 'Sponsor' : ((p && spShortlist(p).find(s => s.pid === pid)) || {}).prole || 'Shortlisted');
  markRead(c);
  let lastDay = '',
    prev = null;
  const rows = msgs
    .map(m => {
      let out = '';
      const day = String(m.at).slice(0, 10);
      if (day !== lastDay) {
        out += `<div class="mday"><span>${dayLabel(m.at)}</span></div>`;
        lastDay = day;
        prev = null;
      }
      if (m.sys) {
        prev = null;
        return out + `<div class="msys">${ic('info', 13)}<span>${h(m.t)}</span><span class="mtime">${tm(m.at)}</span></div>`;
      }
      const mine = m.by === myId();
      const grouped = prev && prev.by === m.by && new Date(m.at) - new Date(prev.at) < 10 * 60000;
      prev = m;
      const rp = m.reply && byM[m.reply];
      const seen = mine ? members.filter(x => x.pid !== myId() && readMark(c.id, x.pid) >= m.at).map(x => cvDisp(c, x.pid)) : [];
      const allSeen = mine && seen.length && seen.length >= members.length - 1;
      const tools = live && !mine ? B(ic('reply', 15), 'spmReply', { c: c.id, id: m.id }, 'mtool', 'aria-label="Reply" title="Reply"') : '';
      return (
        out +
        `<div class="mrow ${mine ? 'mine' : ''} ${grouped ? 'grp' : ''}" id="msg-${m.id}">${!mine ? (grouped ? '<span class="mav-sp"></span>' : `<span class="av" title="${cvNm(c, m.by)}">${cvIni(c, m.by)}</span>`) : ''}<div class="mcol">${!mine && !grouped ? `<div class="mwho">${cvNm(c, m.by)}<span class="cap"> · ${h(role_(m.by))}</span></div>` : ''}<div class="mbub bubble ${mine ? 'me' : ''} ${m.q ? 'q' : ''}">${rp ? `<a href="#msg-${rp.id}" class="mquote"><b>${rp.by ? cvNm(c, rp.by) : 'System'}</b><span>${h(String(rp.t || '').slice(0, 90))}</span></a>` : ''}${m.q ? `<div class="mqtag">${ic('question', 13)}${m.ans ? 'Question · answered' : 'Open question'}</div>` : ''}<div class="mtext">${h(m.t || '').replace(/\n/g, '<br>')}</div><div class="mmeta">${tm(m.at)}${mine ? `<span class="mtick ${allSeen ? 'seen' : ''}" title="${seen.length ? 'Seen by ' + h(seen.join(', ')) : 'Sent'}">${ic(seen.length ? 'checks' : 'check', 14)}</span>` : ''}</div></div></div>${tools ? `<div class="mtools">${tools}</div>` : ''}</div>`
      );
    })
    .join('');
  const reply = UI.chat.reply && UI.chat.reply.c === c.id ? byM[UI.chat.reply.id] : null;
  const draft = (UI.chat.drafts || {})[c.id] || '';
  const asQ = UI.chat.asQ === c.id;
  const avatars = members
    .slice(0, 4)
    .map(m => `<span class="av" title="${cvNm(c, m.pid)}">${cvIni(c, m.pid)}</span>`)
    .join('');
  return `<section class="mthread" aria-label="Project group: ${h(title)}">
  <header class="mth-h"><button type="button" class="iconbtn mback-btn" data-a="chatBack" aria-label="Back to conversations">${ic('chevl')}</button><span class="mav tile ${CHAT_TILE.spchats}" aria-hidden="true">${ic(CHAT_IC.spchats, 18)}</span><div class="mth-t"><b class="mname">${h(title)}</b><span class="cap">Project group · ${members.length} members${live ? '' : ' · Closed'}</span></div><span class="mavs hide-sm">${avatars}</span>${L(ic('arrow', 14) + '<span class="mth-bl">Open discussion</span>', 'spchat', { id: c.id }, 'btn btn-s btn-sm')}</header>
  <div class="msgs" data-scroll="${c.id}" role="log" aria-live="polite">${rows || `<div class="mempty">${empty('message', 'No messages yet', 'Start the conversation. Only the sponsor and the shortlisted people see it.')}</div>`}</div>
  ${
    !live
      ? `<div class="mro">${ic('lock', 16)}<span>This project group is closed. The conversation is read-only.</span></div>`
      : `<form data-f="spmsg" class="composer ${asQ ? 'asq' : ''}" novalidate><input type="hidden" name="id" value="${c.id}">${reply ? `<div class="mreplying">${ic('reply', 14)}<div class="mreplying-t"><b>Replying to ${reply.by ? cvNm(c, reply.by) : 'system'}</b><span class="cap mprev">${h(String(reply.t || '').slice(0, 90))}</span></div>${B(ic('x', 14), 'msgReplyX', {}, 'mtool', 'aria-label="Cancel reply"')}</div>` : ''}
  <div class="mcomp"><textarea name="t" rows="1" class="mta" placeholder="Write a message" aria-label="Message" maxlength="2000" data-draft="${c.id}">${h(draft)}</textarea><button type="button" class="iconbtn mqbtn ${asQ ? 'on' : ''}" data-a="chatAsQ" data-id="${c.id}" aria-pressed="${asQ}" title="Send as a question">${ic('question')}</button><button class="btn btn-p msend" type="submit" aria-label="Send message" title="Send (Enter)">${ic('send', 18)}</button></div>
  <div class="mhelp">${asQ ? '<b>Sending as a question.</b> ' : ''}Enter to send · Shift+Enter for a new line · the sponsor and every shortlisted member see this</div></form>`
  }</section>`;
}
// ---- conversation thread (right pane / embedded)
function chatThread(kind, o, opts = {}) {
  const acc = chatAccess(kind, o);
  const qOnly = UI.chat.qOnly === o.id;
  const msgs = (o.chat || []).filter(m => !qOnly || (m.q && !m.ans));
  const openQ = (o.chat || []).filter(m => m.q && !m.ans && !m.hidden).length;
  const members = o.members.filter(m => !m.status || m.status === 'Active');
  const byId_ = Object.fromEntries((o.chat || []).filter(m => m.id).map(m => [m.id, m]));
  if (acc.mem) markRead(o);
  let lastDay = '',
    prev = null;
  const rows = msgs
    .map(m => {
      let out = '';
      const day = m.at.slice(0, 10);
      if (day !== lastDay) {
        out += `<div class="mday"><span>${dayLabel(m.at)}</span></div>`;
        lastDay = day;
        prev = null;
      }
      if (m.sys) {
        prev = null;
        return out + `<div class="msys">${ic('info', 13)}<span>${h(m.t)}</span><span class="mtime">${tm(m.at)}</span></div>`;
      }
      const mine = m.by === myId();
      const grouped = prev && prev.by === m.by && new Date(m.at) - new Date(prev.at) < 10 * 60000;
      prev = m;
      const a = attOf(m);
      const rp = m.reply && byId_[m.reply];
      const seen = mine
        ? members.filter(x => x.pid !== myId() && readMark(o.id, x.pid) >= m.at).map(x => cvDisp(o, x.pid))
        : [];
      const allSeen = mine && seen.length && seen.length >= members.filter(x => x.pid !== myId()).length;
      const tools = acc.mem && !acc.ro && !m.hidden;
      // no Reply on your own messages; answering and moderation stay as they were
      const toolBtns = tools
        ? (!mine ? B(ic('reply', 15), 'msgReply', { c: o.id, k: kind, id: m.id }, 'mtool', 'aria-label="Reply" title="Reply"') : '') +
          (m.q && !m.ans && (mine || acc.mod) ? B(ic('check', 15), 'msgAns', { c: o.id, k: kind, id: m.id }, 'mtool', 'aria-label="Mark answered" title="Mark answered"') : '') +
          (m.poll && !m.poll.closed && (mine || acc.mod) ? B(ic('lock', 15), 'chatPollClose', { c: o.id, k: kind, id: m.id }, 'mtool', 'aria-label="Close poll" title="Close poll"') : '') +
          (acc.mod && !mine ? B(ic('eye', 15), 'msgHide', { c: o.id, k: kind, id: m.id }, 'mtool', 'aria-label="Hide message" title="Hide message (moderation)"') : '') +
          (prmCan(kind, o, m) ? B(ic('upload', 15), 'msgPromote', { c: o.id, k: kind, id: m.id }, 'mtool', 'aria-label="Promote attachment to evidence" title="Promote attachment to evidence"') : '')
        : '';
      return (
        out +
        `<div class="mrow ${mine ? 'mine' : ''} ${grouped ? 'grp' : ''}" id="msg-${m.id}">${!mine ? (grouped ? '<span class="mav-sp"></span>' : `<span class="av" title="${cvNm(o, m.by)}">${cvIni(o, m.by)}</span>`) : ''}<div class="mcol">${!mine && !grouped ? `<div class="mwho">${cvNm(o, m.by)}<span class="cap"> · ${h(roleIn(o, m.by))}</span></div>` : ''}<div class="mbub bubble ${mine ? 'me' : ''} ${m.hidden ? 'hid' : ''} ${m.q && !m.hidden ? 'q' : ''}">${rp ? `<a href="#msg-${rp.id}" class="mquote"><b>${rp.by ? cvNm(o, rp.by) : 'System'}</b><span>${h((rp.t || attOf(rp)?.n || '').slice(0, 90))}</span></a>` : ''}${m.q && !m.hidden ? `<div class="mqtag">${ic('question', 13)}${m.ans ? 'Question · answered' : 'Open question'}</div>` : ''}${m.hidden ? `<i>${h(m.t)}</i>` : m.poll ? chatPollHtml(kind, o, m, acc.mem && !acc.ro) : m.t ? `<div class="mtext">${h(m.t).replace(/\n/g, '<br>')}</div>` : ''}${a && !m.hidden ? attCard(a, mine) + prmTag(kind, m) : ''}<div class="mmeta">${tm(m.at)}${mine ? `<span class="mtick ${allSeen ? 'seen' : ''}" title="${seen.length ? 'Seen by ' + h(seen.join(', ')) : 'Sent'}">${ic(seen.length ? 'checks' : 'check', 14)}</span>` : ''}</div></div></div>${toolBtns ? `<div class="mtools">${toolBtns}</div>` : ''}</div>`
      );
    })
    .join('');
  const newest = (o.chat || []).filter(m => !m.sys).slice(-1)[0];
  const lastMine = newest && newest.by === myId() ? newest : null;
  const lastSeen = lastMine
    ? members.filter(x => x.pid !== myId() && readMark(o.id, x.pid) >= lastMine.at).map(x => cvDisp(o, x.pid))
    : [];
  const reply = UI.chat.reply && UI.chat.reply.c === o.id ? byId_[UI.chat.reply.id] : null;
  const draft = (UI.chat.drafts || {})[o.id] || '';
  const asQ = UI.chat.asQ === o.id;
  const route_ = CHAT_ROUTE[kind];
  const avatars = members
    .slice(0, 4)
    .map(m => `<span class="av" title="${cvNm(o, m.pid)}">${cvIni(o, m.pid)}</span>`)
    .join('');
  return `<section class="mthread ${opts.embedded ? 'emb' : ''}" aria-label="Conversation: ${h(o.name)}">
  <header class="mth-h">${!opts.embedded ? `<button type="button" class="iconbtn mback-btn" data-a="chatBack" aria-label="Back to conversations">${ic('chevl')}</button>` : ''}<span class="mav tile ${CHAT_TILE[kind] || 'r t-teal'}" aria-hidden="true">${ic(CHAT_IC[kind], 18)}</span><div class="mth-t"><button type="button" class="mname mname-btn" data-a="chatMembers" data-c="${o.id}" data-k="${kind}" aria-haspopup="dialog" title="Show members">${h(o.name)}</button><span class="cap">${CHAT_KINDS[kind]} · ${members.length} members${o.state !== 'Active' ? ' · ' + h(o.state) : ''}</span></div><span class="mavs hide-sm">${avatars}</span>${openQ || qOnly ? `<button type="button" class="fchip ${qOnly ? 'on' : ''}" data-a="chatQOnly" data-id="${o.id}" title="Show open questions only">${ic('question', 14)}${openQ} open</button>` : ''}${acc.mem && openQ ? B(ic('sparkle', 14), 'chatQSum', { c: o.id, k: kind }, 'iconbtn mqs', 'aria-label="Summarise unresolved questions with AI" title="Summarise unresolved questions (AI, private)"') : ''}${!opts.embedded && route_ ? L(ic('arrow', 14) + '<span class="mth-bl">Open ' + CHAT_KINDS[kind] + '</span>', route_, { id: o.id }, 'btn btn-s btn-sm') : ''}${!opts.embedded && kind === 'dms' && o.project && byId('projects', o.project) && can('projects') && byId('projects', o.project).owner === myId() ? L(ic('arrow', 14) + '<span class="mth-bl">Open project</span>', 'project', { id: o.project }, 'btn btn-s btn-sm') : ''}</header>
  <div class="msgs" data-scroll="${o.id}" role="log" aria-live="polite">${rows || `<div class="mempty">${empty('message', qOnly ? 'No open questions' : 'No messages yet', qOnly ? 'Every question here has been answered.' : 'Start the conversation. Messages are visible to members of this ' + CHAT_KINDS[kind] + ' only.')}</div>`}${lastMine && lastSeen.length ? `<div class="mseen">Seen by ${h(lastSeen.join(', '))}</div>` : ''}</div>
  ${
    acc.ro
      ? `<div class="mro">${ic('lock', 16)}<span>${h(acc.ro)}</span></div>`
      : `<form data-f="chat" class="composer ${asQ ? 'asq' : ''}" novalidate><input type="hidden" name="c" value="${o.id}"><input type="hidden" name="kind" value="${kind}">${reply ? `<div class="mreplying">${ic('reply', 14)}<div class="mreplying-t"><b>Replying to ${reply.by ? cvNm(o, reply.by) : 'system'}</b><span class="cap mprev">${h((reply.t || attOf(reply)?.n || '').slice(0, 90))}</span></div>${B(ic('x', 14), 'msgReplyX', {}, 'mtool', 'aria-label="Cancel reply"')}</div>` : ''}<div class="mpend" hidden>${ic('clip', 14)}<span class="fname"></span>${B(ic('x', 14), 'clearFile', {}, 'mtool', 'aria-label="Remove attachment"')}</div>
  <div class="mcomp"><label class="iconbtn mattach" title="Attach a file (up to ${uploadMaxMB()} MB)">${ic('clip')}<input type="file" name="f" data-chatfile="1" accept="${uploadAccept({ except: ['video'] })}" aria-label="Attach a file" class="sr"></label><textarea name="t" rows="1" class="mta" placeholder="Write a message" aria-label="Message" data-draft="${o.id}">${h(draft)}</textarea><button type="button" class="iconbtn mpollbtn" data-a="chatPoll" data-c="${o.id}" data-k="${kind}" aria-label="Create poll" title="Create poll">${ic('vote')}</button><button type="button" class="iconbtn mqbtn ${asQ ? 'on' : ''}" data-a="chatAsQ" data-id="${o.id}" aria-pressed="${asQ}" title="Send as a question">${ic('question')}</button><button class="btn btn-p msend" type="submit" aria-label="Send message" title="Send (Enter)">${ic('send', 18)}</button></div>
  <div class="mhelp">${asQ ? '<b>Sending as a question.</b> ' : ''}Enter to send · Shift+Enter for a new line · files up to ${uploadMaxMB()} MB (approved types, scanned), video by link · members only${PRM_KINDS.includes(kind) ? ' · a file posted here is a message attachment only, not evidence; use Promote to submit it for review' : ''}</div></form>`
  }</section>`;
}
const roleIn = (o, pid) => {
  if ((S.dms || []).includes(o)) return roleInRaw(o, pid);
  const kind = S.circles.includes(o) ? 'circles' : S.ropes.includes(o) ? 'ropes' : 'rooms';
  return roleLabel(spaceRole(kind, o, pid) || roleInRaw(o, pid), kind);
};
const roleInRaw = (o, pid) => (o.members.find(m => m.pid === pid) || {}).role || (a => (a ? roleName(a.role, o.ctx) : ''))(S.assign.find(a => a.pid === pid && a.ctx === o.ctx));
// ---- the Messages hub
route('messages', 'any', () => {
  const sp = chatSpaces();
  if (UI.p.c && UI.p.k) {
    UI.chat.open = { id: UI.p.c, k: UI.p.k };
    delete UI.p.c;
  }
  const sel = UI.chat.open && sp.find(x => x.o.id === UI.chat.open.id);
  if (sel) markRead(sel.o);
  return `<div class="msgshell ${UI.chat.open && sel ? 'has-sel' : ''}"><aside class="mside">${convList(sel)}</aside><div class="mmain">${sel ? (sel.kind === 'pathways' ? pwThread(sel.o) : sel.kind === 'spchats' ? spThread(sel.o) : chatThread(sel.kind, sel.o)) : `<div class="mnone">${empty('message', sp.length ? 'Choose a conversation' : 'No conversations yet', sp.length ? 'Threaded discussions with your Circles, Rope Teams and ' + WL() + 's. Messages, files, questions and coordination in one place.' : 'You join a conversation when you become a member of a Circle, Rope Team or ' + WL() + '.')}</div>`}</div></div>`;
});
// Clicking a conversation's name lists everyone in it, with their role in that space.
A.chatMembers = d => {
  const o = byId(d.k, d.c);
  if (!o) return;
  const ms = o.members.filter(m => !m.status || ['Active', 'Invited'].includes(m.status));
  modal(
    h(o.name) + ' · members',
    `<p class="cap mmem-cap">${CHAT_KINDS[d.k]} · ${ms.filter(m => !m.status || m.status === 'Active').length} active member${ms.length === 1 ? '' : 's'}</p><div class="mmem-list">${ms
      .map(m => `<div class="lrow"><span class="av">${cvIni(o, m.pid)}</span><div class="lt"><b>${cvNm(o, m.pid)}${m.pid === myId() ? ' <span class="cap">(you)</span>' : ''}</b><p class="cap">${h(roleIn(o, m.pid) || '—')}${m.label ? ' · ' + h(m.label) : ''}</p></div>${m.status && m.status !== 'Active' ? pill(m.status) : ''}</div>`)
      .join('')}</div>`,
  );
};
// A two-person conversation between a sponsor and a project owner, started from either side.
function dmWith(pid, projectId) {
  const ps = [myId(), pid].sort();
  let o = (S.dms || []).find(x => x.members.map(m => m.pid).sort().join() === ps.join() && x.project === projectId);
  if (!o) {
    const pr = byId('projects', projectId);
    const sp = role() === 'S' ? myId() : pid;
    const ow = role() === 'S' ? pid : myId();
    o = {
      id: uid('dm'),
      ctx: (pr && pr.ctx) || ctxId(),
      project: projectId || null,
      name: P(sp).name + ' · ' + (pr ? pr.title : 'project'),
      state: 'Active',
      members: [
        { pid: sp, role: 'Sponsor', status: 'Active', label: (S.orgs.find(x => x.id === P(sp).org) || {}).name || '' },
        { pid: ow, role: 'Project owner', status: 'Active' },
      ],
      chat: [],
    };
    (S.dms = S.dms || []).push(o);
    sysMsg(o, 'Conversation started by ' + me().name);
    audit('Direct conversation started', o.id, (pr ? pr.title : '') + ' · ' + P(pid).name);
  }
  return o;
}
A.dmOpen = d => {
  const o = dmWith(d.pid, d.project);
  save();
  go('messages', { c: o.id, k: 'dms' });
};
A.chatOpen = d => {
  UI.chat.open = { id: d.id, k: d.k };
  UI.chat.reply = null;
  UI.chat.qOnly = null;
  render();
  focusComposer();
};
A.chatBack = () => {
  UI.chat.open = null;
  render();
};
A.chatFilter = d => {
  UI.chat.filter = d.v;
  render();
};
A.chatSearch = (d, el) => {
  UI.chat.q = el.value;
  render();
};
A.chatQOnly = d => {
  UI.chat.qOnly = UI.chat.qOnly === d.id ? null : d.id;
  render();
};
A.chatAsQ = d => {
  saveDraft();
  UI.chat.asQ = UI.chat.asQ === d.id ? null : d.id;
  render();
  focusComposer();
};
A.msgReply = d => {
  saveDraft();
  UI.chat.reply = { c: d.c, id: d.id };
  render();
  focusComposer();
};
A.msgReplyX = () => {
  saveDraft();
  UI.chat.reply = null;
  render();
};
A.msgAns = d => {
  const o = byId(d.k, d.c);
  const m = o.chat.find(x => x.id === d.id);
  m.ans = true;
  audit('Chat question marked answered', o.id, m.id);
  ok();
};
A.msgHide = d => {
  const o = byId(d.k, d.c);
  const m = o.chat.find(x => x.id === d.id);
  m.hidden = true;
  m.t = 'Message hidden by ' + (spaceRole(d.k, o) === 'Facilitator' ? 'the facilitator' : 'a moderator') + '.';
  m.att = null;
  audit('Chat message moderated', o.id, m.id);
  toast('Message hidden. The action is recorded in the audit log.');
  ok();
};
// ---- JF-54 (CAP-14 / CAP-15, retains and extends BF-23): a file posted in a Circle, Rope Team or Action Workspace
// conversation is a message attachment only. It never becomes evidence or a publishable record by itself. A deliberate
// Promote action creates an evidence record and asks for title, owner, purpose, source, classification (access),
// target object, intended audience, and confirmation of the right to share; provenance is captured from the message.
// The record goes to review (Submitted, E0) and its release state is Not cleared until a disclosure review clears it.
// A Rope Team conversation is private: its file goes into another space only when its author promotes it and confirms
// that the people named or shown in it agreed.
const PRM_KINDS = ['circles', 'ropes', 'rooms'];
const prmMsg = d => {
  const o = byId(d.k, d.c);
  return [o, o && (o.chat || []).find(x => x.id === d.id)];
};
const prmCan = (kind, o, m) => PRM_KINDS.includes(kind) && !!m && !!attOf(m) && !m.hidden && !m.prom && memberOf(o) && sCan(kind, o, 'post') && o.state === 'Active' && can('evidence', 'CRM');
const prmKindOf = id => PRM_KINDS.find(k => byId(k, id)) || null;
const prmTargets = () => [...myCircles(), ...myRopes(), ...myRooms()].filter(s => s.state === 'Active');
const prmSpLabel = s => ({ circles: 'Circle', ropes: 'Rope Team', rooms: WL() })[prmKindOf(s.id)] + ' · ' + s.name;
const prmOut = (kind, o, target) => kind === 'ropes' && !!target && target !== o.id; // a private Rope file leaving the Rope Team
const PRM_AUD = ['Programme only'];
function prmTag(kind, m) {
  if (!PRM_KINDS.includes(kind)) return '';
  const e = m.prom && byId('evidence', m.prom.ev);
  if (!e) return `<div class="cap mprm">${ic('clip', 12)} Message attachment only · not evidence</div>`;
  const see = evVisible(e);
  return `<div class="cap mprm">${ic('upload', 12)} Promoted by ${nm(m.prom.by)} to evidence · ${h(e.review)} · ${h(evRelStr(e))}${see ? ' · ' + L('Open', 'evidence', { id: e.id }) : ''}</div>`;
}
A.msgPromote = d => {
  const [o, m] = prmMsg(d);
  const a = attOf(m);
  clearF('prm');
  UI.form.prm = { title: a.n.replace(/\.[^.]+$/, ''), owner: m.by, source: 'Chat attachment · ' + CHAT_KINDS[d.k] + ' “' + o.name + '”', target: o.id, conf: d.k === 'ropes' ? 'Restricted' : 'Programme', aud: 'Programme only' };
  A.prmForm(d);
};
A.prmTarget = (d, el) => {
  snapForms();
  UI.form.prm = { ...(UI.form.prm || {}), target: el.value };
  render();
};
A.prmForm = d => {
  const [o, m] = prmMsg(d);
  const a = attOf(m);
  const f = 'prm';
  const owners = [...new Set([m.by, myId()])].map(p => [p, P(p).name + (p === m.by ? ' (posted the file)' : '') + (p === myId() ? ' (me)' : '')]);
  modal('Promote attachment to evidence', () => {
    const tgt = fv(f, 'target', o.id);
    const out = prmOut(d.k, o, tgt);
    return `<form data-f="prm" class="col fgap" novalidate>${errSum(f)}<input type="hidden" name="c" value="${o.id}"><input type="hidden" name="k" value="${d.k}"><input type="hidden" name="id" value="${m.id}">
  ${banner('info', 'This file is a message attachment only', 'Promoting it creates an evidence record. It is reviewed before it counts, and its release state is Not cleared: it is not shared outside the programme until a disclosure review clears it for an audience. The message stays in the conversation.')}
  <section class="col fgap"><h3 class="h3">Provenance</h3>${dl([['File', h(a.n) + (a.mb != null ? ' · ' + a.mb + ' MB' : '')], ['Posted by', nm(m.by)], ['Posted in', CHAT_KINDS[d.k] + ' · ' + h(o.name) + (d.k === 'ropes' ? ' <span class="cap">(private to the Rope Team)</span>' : '')], ['Posted at', fmt(m.at)], ['Promoted by', nm(myId())]])}</section>
  ${fi(f, 'title', 'Title', { req: true, max: 120 })}
  <div class="f2">${fi(f, 'owner', 'Owner', { type: 'select', req: true, opts: owners, help: 'Whose evidence this is. The other person is recorded as a contributor, so neither reviews it.' })}${fi(f, 'purpose', 'Purpose', { type: 'select', req: true, ph: 'Select', opts: EV_PURPOSES })}</div>
  <div class="f2">${fi(f, 'type', 'Evidence type', { type: 'select', req: true, ph: 'Select', opts: EV_TYPES })}${fi(f, 'claim', 'Claim or metric it supports', { req: true })}</div>
  ${fi(f, 'source', 'Source', { req: true, help: 'Where the file comes from. The chat message is recorded as its provenance.' })}
  ${fi(f, 'target', 'Related object (where the evidence belongs)', { type: 'select', req: true, ch: 'prmTarget', opts: prmTargets().map(s => [s.id, prmSpLabel(s)]), help: 'Linked by reference. Its members can see the evidence, subject to the classification below.' })}
  ${fi(f, 'conf', 'Classification (who can access it)', { type: 'select', req: true, opts: CONF.map(([k, x]) => [k, k + ' — ' + x]) })}
  ${fi(f, 'aud', 'Intended audience', { type: 'select', req: true, opts: [...PRM_AUD, ...REL_AUD].map(x => [x, x === 'Programme only' ? 'Programme only — no outside audience' : REL_AUD_LABEL[x] + ' (needs disclosure review)']), help: 'Recorded for the disclosure review. Choosing an outside audience does not release the evidence.' })}
  <div><span class="lbl">Release state</span>${pill('Not cleared', 'p-grey')} <span class="cap">Set on every promoted file. Only a disclosure review clears it.</span></div>
  ${out ? banner('warn', 'Leaving a private Rope Team', 'This file was shared privately in the Rope Team. Only its author can promote it into another space, and only after confirming that the people named or shown in it agreed.') + (m.by !== myId() ? `<span class="emsg" role="alert">${ic('alert', 14)}You did not post this file, so you cannot move it out of the Rope Team. Choose the Rope Team as the related object, or ask ${nm(m.by)} to promote it.</span>` : '') : ''}
  ${fi(f, 'rights', 'I confirm I have the right to share this file for this purpose: I created it, or its creator agreed to it being used as evidence.', { type: 'checkbox', req: true })}
  ${out ? fi(f, 'consent', 'The people named or shown in this file agreed to it being shared outside the Rope Team, with ' + h((byId(prmKindOf(tgt), tgt) || {}).name || 'the chosen space') + '.', { type: 'checkbox', req: true }) : ''}
  <div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit">Promote and submit for review</button></div></form>`;
  }, true);
};
F.prm = d => {
  const [o, m] = prmMsg(d);
  const a = attOf(m);
  const kt = prmKindOf(d.target);
  const tgt = kt && byId(kt, d.target);
  const out = prmOut(d.k, o, d.target);
  const rules = {
    title: ['req'],
    owner: [['fn', { f: v => [m.by, myId()].includes(v), m: 'Choose the owner.' }]],
    purpose: ['req'],
    type: ['req'],
    claim: ['req'],
    source: ['req'],
    target: [['fn', { f: v => prmTargets().some(s => s.id === v), m: 'Choose a space you belong to.' }]],
    conf: [['fn', { f: v => CONF.some(c => c[0] === v), m: 'Choose a classification.' }]],
    aud: [['fn', { f: v => [...PRM_AUD, ...REL_AUD].includes(v), m: 'Choose the intended audience.' }]],
    rights: [['req', 'Confirm you have the right to share this file.']],
  };
  if (out) {
    rules.consent = [['req', 'Confirm that the people named or shown in this file agreed.']];
    if (m.by !== myId()) rules.target = [['fn', { f: () => false, m: 'Only the person who posted this file can move it out of the Rope Team.' }]];
  }
  if (!validate('prm', d, rules)) return render();
  const others = [m.by, myId()].filter(p => p !== d.owner);
  const prov = { from: 'Chat attachment', kind: d.k, space: o.id, msg: m.id, author: m.by, postedAt: m.at, file: a.n, by: myId(), at: now() };
  const ev = {
    id: uid('ev'),
    owner: d.owner,
    title: d.title.trim(),
    type: d.type,
    claim: d.claim.trim(),
    linked: [tgt.id],
    project: (spaceProject(tgt.id) || {}).id || null,
    format: 'File upload',
    file: a.n,
    sizeMB: a.mb || 0,
    source: d.source.trim(),
    purpose: d.purpose,
    consent: out ? 'Author confirmed the people named or shown agreed to sharing outside the Rope Team' : 'Right to share confirmed at promotion',
    rights: { by: myId(), at: now(), consent: !!out },
    prov,
    intendedAud: d.aud,
    sens: 'Not recorded',
    vis: kt === 'circles' ? 'Circle' : kt === 'ropes' ? 'Rope Team' : 'Room',
    retention: 'Programme duration',
    review: 'Submitted',
    level: 'E0',
    conf: d.conf,
    reviewer: null,
    limits: '',
    lifecycle: 'Active',
    release: 'Not cleared',
    cleared: [],
    comments: [],
    history: [
      { at: today(), by: myId(), t: 'Promoted from a chat attachment (' + a.n + ', posted by ' + P(m.by).name + ' in ' + CHAT_KINDS[d.k] + ' “' + o.name + '”) by ' + me().name },
      { at: today(), by: myId(), t: 'Right to share confirmed' + (out ? '; consent of the people named or shown confirmed by the author' : '') },
      { at: today(), by: myId(), t: 'Submitted · Support E0 · Confidentiality ' + d.conf + ' · Lifecycle Active · Release not cleared · Intended audience: ' + d.aud },
    ],
    ...Object.fromEntries(EV_ROLES.map(([k]) => [k, k === 'contributors' ? others : []])),
    recusals: [],
    assignee: null,
  };
  S.evidence.push(ev);
  evAssign(ev);
  m.prom = { ev: ev.id, by: myId(), at: now() };
  sysMsg(o, me().name + ' promoted “' + a.n + '” to evidence for review (release: Not cleared)');
  if (d.owner !== myId()) notify(d.owner, 'A chat attachment was promoted to evidence in your name: ' + ev.title + '. It is now in review.', 'evidence', { id: ev.id });
  if (m.by !== myId() && m.by !== d.owner) notify(m.by, me().name + ' promoted your file “' + a.n + '” to evidence', 'evidence', { id: ev.id });
  audit('Chat attachment promoted to evidence', ev.id, CHAT_KINDS[d.k] + ' ' + o.id + ' → ' + tgt.id + ' · ' + d.conf + ' · Not cleared');
  UI.modal = null;
  clearF('prm');
  toast('Promoted to evidence and sent for review. Release: Not cleared.');
  ok();
};
A.chatQSum = d => {
  const o = byId(d.k, d.c);
  const r = adapterCall('ai', { op: 'Summarise unanswered chat questions' });
  if (r.state !== 'OK') return aiFallback(r, 'Read the unanswered questions (marked “?”) in the chat instead.');
  const qs = o.chat.filter(m => m.q && !m.ans && !m.hidden);
  S.settings.aiUsed++;
  S.ai.push({ id: uid('aj'), by: myId(), cls: 'A', purpose: 'Summarise unresolved questions · ' + o.name, sources: 'Chat in ' + o.id, consent: 'Granted', model: S.providers.ai.name, status: 'Generated', at: today() });
  audit('AI request', myId(), 'Class A · unresolved questions');
  modal(
    'Unresolved questions',
    `<div class="col mqsum">${aiTag('AI · Class A private assist — visible only to you')}${qs.length ? `<ol class="req-list">${qs.map(m => `<li><b>${nm(m.by)}</b> asked on ${fmt(m.at.slice(0, 10))}: ${h(m.t)}</li>`).join('')}</ol>` : '<p class="muted">No unresolved questions in this conversation.</p>'}<p class="cap">Source: messages in ${h(o.name)} only. Nothing is saved to anyone’s record. Uncertainty: low — questions are those marked by members.</p></div>`,
  );
};
A.clearFile = (d, el) => {
  const f = el.closest('form');
  const i = f && f.querySelector('input[type=file]');
  if (i) i.value = '';
  const p = f && f.querySelector('.mpend');
  if (p) p.hidden = true;
};
function saveDraft() {
  const ta = document.querySelector('textarea[data-draft]');
  if (ta) (UI.chat.drafts = UI.chat.drafts || {})[ta.dataset.draft] = ta.value;
}
function focusComposer() {
  setTimeout(() => {
    const ta = document.querySelector('.composer textarea');
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }, 0);
}
F.chat = (d, form) => {
  const file = form.querySelector('input[type=file]')?.files?.[0];
  const text = (d.t || '').trim();
  if (!text && !file) {
    toast('Write a message or attach a file.', 'warn');
    return render();
  }
  // JF-52: approved types (video by link), the programme's size limit and the malware scan
  const chk = file && uploadCheck([file], { where: 'Chat attachment', except: ['video'], typeMsg: (f, t) => (t === 'video' ? 'Video is shared by link in chat, not uploaded.' : '') });
  if (chk && !chk.pass) {
    toast(chk.msg, 'err');
    return chk.quarantined.length ? ok() : render();
  }
  const o = byId(d.kind, d.c);
  const m = { id: uid('m'), by: myId(), at: now(), t: text };
  if (file) m.att = { n: file.name, mb: +(file.size / 1048576).toFixed(2) };
  if (UI.chat.reply && UI.chat.reply.c === o.id) m.reply = UI.chat.reply.id;
  if (UI.chat.asQ === o.id) m.q = true;
  o.chat.push(m);
  UI.chat.reply = null;
  UI.chat.asQ = null;
  if (UI.chat.drafts) delete UI.chat.drafts[o.id];
  markRead(o);
  chatNotify(o, d.kind, text || (m.att && m.att.n) || '');
  audit('Chat message', o.id, (m.att ? 'with attachment' : '') + (m.q ? ' · question' : ''));
  ok();
  focusComposer();
};
// Tells the other active members; unread messages in one conversation fold into a single notification.
function chatNotify(o, kind, preview) {
  o.members
    .filter(x => x.pid !== myId() && (!x.status || x.status === 'Active'))
    .forEach(x => {
      const ex = S.notifs.find(n => n.pid === x.pid && !n.read && n.chat === o.id);
      if (ex) {
        ex.cnt = (ex.cnt || 1) + 1;
        ex.t = `${ex.cnt} new messages in ${o.name}`;
        ex.at = today();
      } else {
        notify(x.pid, `${o.alias && myId() === o.sponsor ? o.alias : me().display} in ${o.name}: ${preview.slice(0, 60)}`, 'messages', { c: o.id, k: kind });
        S.notifs[0].chat = o.id;
      }
    });
}
// ---- chat polls: a quick show of hands inside any space conversation. Not a governed decision: Circle decisions
// keep their own polls (eligible voters, quorum, audit trail). Members can see who chose each option.
const CHAT_POLL_MAX = 6;
function chatPollHtml(kind, o, m, canVote) {
  const p = m.poll;
  const votes = p.votes || {};
  const who = Object.keys(votes).filter(pid => votes[pid].length);
  const n = who.length;
  const my = votes[myId()] || [];
  const live = !p.closed && canVote;
  const opts = p.opts
    .map((t, i) => {
      const vs = who.filter(pid => votes[pid].includes(i));
      const pct = n ? Math.round((vs.length / n) * 100) : 0;
      const on = my.includes(i);
      const names = vs.map(pid => cvDisp(o, pid)).join(', ') || 'No votes yet';
      const inner = `<span class="mpoll-bar" style="width:${pct}%" aria-hidden="true"></span><span class="mpoll-l"><span class="mpoll-mk" aria-hidden="true">${on ? ic('check', 12) : ''}</span><span>${h(t)}</span></span><span class="mpoll-n">${vs.length}<span class="sr"> vote${vs.length === 1 ? '' : 's'}</span></span>`;
      return live
        ? `<button type="button" class="mpoll-o ${on ? 'on' : ''}" data-a="chatPollVote" data-c="${o.id}" data-k="${kind}" data-id="${m.id}" data-i="${i}" aria-pressed="${on}" title="${h(names)}">${inner}</button>`
        : `<div class="mpoll-o ${on ? 'on' : ''}" title="${h(names)}">${inner}</div>`;
    })
    .join('');
  return `<div class="mpolltag">${ic('vote', 13)}${p.closed ? 'Poll closed' : 'Poll'} · ${p.multi ? 'choose any' : 'choose one'}</div><div class="mtext mpoll-q">${h(m.t)}</div><div class="mpoll" role="group" aria-label="${h(m.t)}">${opts}</div><div class="mpoll-f">${n} ${n === 1 ? 'person' : 'people'} voted${live ? ' · select again to change your vote' : ''}</div>`;
}
const chatPollMsg = d => {
  const o = byId(d.k, d.c);
  const m = o && (o.chat || []).find(x => x.id === d.id);
  return [o, m && m.poll && !m.hidden ? m : null];
};
A.chatPoll = d => {
  saveDraft();
  clearF('cpoll');
  const o = byId(d.k, d.c);
  if (!o) return;
  modal(
    'Create poll',
    () => `${errSum('cpoll')}<form data-f="cpoll" class="col" style="gap:12px" novalidate><input type="hidden" name="c" value="${o.id}"><input type="hidden" name="kind" value="${d.k}">
    ${fi('cpoll', 'q', 'Question', { req: true, ph: 'e.g. Which day works for the site visit?' })}
    ${Array.from({ length: CHAT_POLL_MAX }, (_, i) => fi('cpoll', 'o' + (i + 1), 'Option ' + (i + 1), { req: i < 2, help: i === 2 ? 'Options 3 to ' + CHAT_POLL_MAX + ' are optional.' : '' })).join('')}
    ${fi('cpoll', 'multi', 'Allow people to choose more than one option', { type: 'checkbox' })}
    ${banner('info', '', 'Posted in ' + h(o.name) + '. Members can see who chose each option. This is a quick poll, not a formal decision vote.')}
    <div class="actions">${B('Cancel', 'closeM')}<button class="btn btn-p" type="submit">${ic('vote', 16)}Post poll</button></div></form>`,
  );
};
F.cpoll = d => {
  const filled = Array.from({ length: CHAT_POLL_MAX }, (_, i) => (d['o' + (i + 1)] || '').trim()).filter(Boolean);
  const dup = filled.some((t, i) => filled.findIndex(x => x.toLowerCase() === t.toLowerCase()) !== i);
  if (
    !validate('cpoll', d, {
      q: ['req'],
      o1: [['req', 'Enter at least two options.']],
      o2: [['req', 'Enter at least two options.'], ['fn', { f: () => !dup, m: 'Each option must be different.' }]],
    })
  )
    return render();
  const o = byId(d.kind, d.c);
  const q = d.q.trim();
  o.chat.push({ id: uid('m'), by: myId(), at: now(), t: q, poll: { opts: filled, multi: d.multi === 'yes', votes: {} } });
  UI.modal = null;
  clearF('cpoll');
  markRead(o);
  chatNotify(o, d.kind, 'Poll: ' + q);
  audit('Chat poll created', o.id, q + ' · ' + filled.length + ' options');
  toast('Poll posted.');
  ok();
};
A.chatPollVote = d => {
  const [o, m] = chatPollMsg(d);
  if (!m || m.poll.closed) return render();
  const i = +d.i;
  const votes = (m.poll.votes = m.poll.votes || {});
  const cur = votes[myId()] || [];
  const next = cur.includes(i) ? cur.filter(x => x !== i) : m.poll.multi ? [...cur, i].sort() : [i];
  if (next.length) votes[myId()] = next;
  else delete votes[myId()];
  audit('Chat poll vote', o.id, m.id + (next.length ? ' · ' + next.map(x => m.poll.opts[x]).join(', ') : ' · withdrawn'));
  ok();
};
A.chatPollClose = d => {
  const [o, m] = chatPollMsg(d);
  if (!m) return render();
  m.poll.closed = true;
  sysMsg(o, 'Poll closed by ' + me().display + ': “' + m.t + '”');
  audit('Chat poll closed', o.id, m.id);
  toast('Poll closed. Results stay visible.');
  ok();
};
// Posting in a sponsor project group: the same message record the Sponsor's Chat room writes (sponsor.js F.spdcm),
// so it shows there and in every member's Messages. The Sponsor is told as with the standalone discussion; members
// get one folded Messages notification per group.
F.spmsg = d => {
  const text = (d.t || '').trim();
  if (!text) {
    toast('Write a message first.', 'warn');
    return render();
  }
  const c = byId('spchats', d.id);
  let id = uid('spm');
  while (c.msgs.some(x => x.id === id)) id = uid('spm'); // never reuse an id already in this discussion
  const m = { id, by: myId(), at: now(), t: text.slice(0, 2000) };
  if (UI.chat.reply && UI.chat.reply.c === c.id && c.msgs.some(x => x.id === UI.chat.reply.id)) m.reply = UI.chat.reply.id;
  if (UI.chat.asQ === c.id) m.q = true;
  c.msgs.push(m);
  const title = chatName(c);
  if (c.sponsor !== myId()) notify(c.sponsor, me().name + ' wrote in the discussion for “' + title + '”', 'spchat', { id: c.id });
  c.members
    .filter(x => x.status === 'Active' && x.pid !== myId())
    .forEach(x => {
      const ex = S.notifs.find(n => n.pid === x.pid && !n.read && n.chat === c.id);
      if (ex) {
        ex.cnt = (ex.cnt || 1) + 1;
        ex.t = `${ex.cnt} new messages in ${title}`;
        ex.at = today();
      } else {
        notify(x.pid, `${me().display || me().name} in ${title}: ${text.slice(0, 60)}`, 'messages', { c: c.id, k: 'spchats' });
        S.notifs[0].chat = c.id;
      }
    });
  UI.chat.reply = null;
  UI.chat.asQ = null;
  if (UI.chat.drafts) delete UI.chat.drafts[c.id];
  markRead(c);
  audit('Sponsor project discussion message', c.pr, m.q ? 'question' : '');
  ok();
  focusComposer();
};
A.spmReply = d => {
  saveDraft();
  UI.chat.reply = { c: d.c, id: d.id };
  render();
  focusComposer();
};
// Posting in a pathway conversation: same rules as the pathway dialog (CONVO.pathway), plus an optional file.
F.pwchat = (d, form) => {
  const p = byId('pathways', d.id);
  const c = CONVO.pathway;
  const pm = p && c.post(p);
  if (!pm) return render();
  const file = form.querySelector('input[type=file]')?.files?.[0];
  const text = (d.t || '').trim();
  if (!text && !file) {
    toast('Write a message or attach a file.', 'warn');
    return render();
  }
  // JF-52: approved types (video by link), the programme's size limit and the malware scan
  const chk = file && uploadCheck([file], { where: 'Chat attachment', except: ['video'], typeMsg: (f, t) => (t === 'video' ? 'Video is shared by link in chat, not uploaded.' : '') });
  if (chk && !chk.pass) {
    toast(chk.msg, 'err');
    return chk.quarantined.length ? ok() : render();
  }
  convoAdd(p, pm.kind, text);
  if (file) p.thread[p.thread.length - 1].att = { n: file.name, mb: +(file.size / 1048576).toFixed(2) };
  c.notify(p, pm.kind);
  if (UI.chat.drafts) delete UI.chat.drafts[p.id];
  markRead(p);
  audit(pm.kind === 'reply' ? 'Clarification reply posted' : 'Review comment posted', p.id, text || (file && file.name) || '');
  ok();
  focusComposer();
};
// Composer behaviour: Enter sends, Shift+Enter adds a line, the box grows with its content.
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.matches && t.matches('.composer textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    t.form.requestSubmit();
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.matches && t.matches('textarea.mta')) {
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 160) + 'px';
    (UI.chat.drafts = UI.chat.drafts || {})[t.dataset.draft] = t.value;
  }
});
document.addEventListener('change', e => {
  const i = e.target;
  if (i.dataset && i.dataset.chatfile) {
    const f = i.closest('form');
    const p = f.querySelector('.mpend');
    const n = f.querySelector('.mpend .fname');
    if (i.files[0]) {
      n.textContent = i.files[0].name + ' · ' + (i.files[0].size / 1048576).toFixed(2) + ' MB';
      p.hidden = false;
    } else p.hidden = true;
  }
});
// Keep each conversation scrolled to the newest message after every render.
AFTER.push(el => {
  el.querySelectorAll('.msgs[data-scroll]').forEach(box => {
    box.scrollTop = box.scrollHeight;
  });
  el.querySelectorAll('textarea.mta').forEach(t => {
    if (t.value) {
      t.style.height = 'auto';
      t.style.height = Math.min(t.scrollHeight, 160) + 'px';
    }
  });
});
