// ---------- CORE ----------
const KEY = "phoenix-alpha-proto-v5";
let S = null;
function save() {
  // JF-53: every file holder gets its stored file and ID before the state is written, so IDs stay stable
  if (S && typeof filesEnsure === "function") filesEnsure();
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {}
}
const UI = {
  route: "login",
  p: {},
  tab: {},
  form: {},
  err: {},
  modal: null,
  toast: null,
  q: {},
  pre: null,
};
const h = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const uid = (p) => p + ++S.seq;
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (s) => {
  if (!s) return "—";
  const d = new Date(s.length <= 10 ? s + "T00:00:00" : s);
  if (isNaN(d)) return h(s);
  return (
    d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) + (s.length > 10 ? " " + d.toTimeString().slice(0, 5) : "")
  );
};
// An organization and its context are one thing with one name: the context always shows the organization's name,
// so renaming the organization renames it everywhere. Run at start-up and whenever an organization is saved.
const syncCtxNames = () =>
  S.contexts.forEach((c) => {
    const o = c.org && S.orgs.find((x) => x.id === c.org);
    if (o) c.name = o.name;
  });
const byId = (arr, id) => (S[arr] || []).find((x) => x.id === id);
const P = (id) =>
  S.people.find((p) => p.id === id) || { name: "Unknown", display: "?" };
const nm = (id) => h(P(id).name);
const ini = (id) => h((P(id).display || P(id).name || "?")[0]);
const ROLE = {
  P: "Participant",
  F: "Facilitator / Steward",
  M: "Mentor",
  C: "Collaborator",
  S: "Sponsor",
  A: "Organization Admin",
  T: "Platform Administrator",
};
// Seeded defaults only. At run time roles live in S.roles (managed in Role management) and ROLE mirrors their names.
// Onboarding route C (Build-Freeze review): only the Organization Admin role waits for approval. An organization has
// one administrative role: the Organization Representative was merged into it.
// Participant, Mentor, Facilitator and Collaborator activate normally; specialist bundles are approved separately.
const SENSITIVE_ROLES = ["A"];
// Default role × module matrix (Section 10, Table 30), used to seed S.roles and to reset a seeded role.
const MX = {
  home: { P: "O", F: "O", M: "O", C: "O", S: "O", A: "O", T: "O" },
  identity: { P: "O", F: "C", M: "-", C: "C", S: "O", A: "M", T: "M" },
  agreements: {
    P: "O",
    F: "O",
    M: "O",
    C: "O",
   
    S: "O",
    A: "M",
    T: "T",
  },
  profile: { P: "O", F: "V", M: "V", C: "O", S: "-", A: "M", T: "-" },
  pathways: {
    P: "OC",
    F: "CR",
    M: "C",
    C: "C",
   
    S: "-",
    A: "M",
    T: "-",
  },
  aireq: { P: "C", F: "V", M: "-", C: "-", S: "-", A: "-", T: "-" },
  projects: { P: "C", F: "R", M: "-", C: "V", S: "-", A: "M", T: "-" },
  circles: { P: "C", F: "M", M: "C", C: "C", S: "-", A: "VM", T: "-" },
  voting: { P: "C", F: "C", M: "C", C: "C", S: "-", A: "-", T: "-" },
  ropeteams: {
    P: "C",
    F: "C",
    M: "C",
    C: "V",

    S: "-",
    A: "VM",
    T: "-",
  },
  rooms: { P: "C", F: "M", M: "C", C: "M", S: "-", A: "M", T: "-" },
  opportunities: {
    P: "C",
    F: "R",
    M: "V",
    C: "C",
   
    S: "-",
    A: "M",
    T: "-",
  },
  matching: { P: "C", F: "R", M: "V", C: "C", S: "-", A: "V", T: "-" },
  repository: {
    P: "C",
    F: "C",
    M: "C",
    C: "C",
   
    S: "-",
    A: "M",
    T: "T",
  },
  evidence: { P: "C", F: "R", M: "V", C: "C", S: "A", A: "M", T: "T" },
  harvest: { P: "C", F: "R", M: "C", C: "C", S: "A", A: "C", T: "-" },
  ai: { P: "C", F: "C", M: "C", C: "C", S: "C", A: "M", T: "T" },
  payments: { P: "O", F: "-", M: "-", C: "-", S: "C", A: "M", T: "T" },
  funding: { P: "-", F: "-", M: "-", C: "-", S: "V", A: "V", T: "-" },
  metrics: { P: "O", F: "V", M: "V", C: "V", S: "A", A: "M", T: "T" },
  governance: {
    P: "C",
    F: "R",
    M: "C",
    C: "C",
   
    S: "C",
    A: "M",
    T: "C",
  },
  admin: { P: "-", F: "-", M: "-", C: "-", S: "-", A: "M", T: "M" },
  platform: { P: "-", F: "-", M: "-", C: "-", S: "-", A: "-", T: "M" },
};
const LV = {
  O: "own records only",
  C: "create / contribute",
  R: "review / approve",
  V: "view within scope",
  A: "approved aggregate only",
  M: "manage / configure",
  T: "technical administration only (no content)",
  "-": "no access",
};
const me = () => S.people.find((p) => p.id === S.session?.pid);
const asg = () => S.assign.find((a) => a.id === S.session?.aid);
// Each role record has a base: the predefined role whose workflow rules it follows.
// role() returns that base, so every workflow rule works for seeded and custom roles alike;
// roleId() is the role actually assigned, and its own module permissions decide what can be opened.
const roleRec = (id) =>
  S && S.roles ? S.roles.find((r) => r.id === id) : null;
const roleBase = (id) => (roleRec(id) || {}).base || id;
const roleId = () => asg()?.role;
const role = () => roleBase(roleId());
const roleNeedsApproval = (id) =>
  roleRec(id) ? !!roleRec(id).approval : SENSITIVE_ROLES.includes(id);
// Display name of a role in a context. The context's pack may rename a role (Mentor → Guru); the role key,
// its permissions and its workflow rules stay the same. Without a pack (platform, signed out) the role's own name.
const roleName = (id, c = ctxId()) => {
  const pk =
    S &&
    S.packs &&
    S.packs.find(
      (p) => p.id === ((S.contexts || []).find((x) => x.id === c) || {}).pack,
    );
  return (
    (pk && pk.roleNames && pk.roleNames[id]) ||
    (roleRec(id) || {}).name ||
    ROLE[id] ||
    id
  );
};
// ROLE mirrors the names shown in the active context; render() re-syncs it, so a context switch renames roles.
function syncRoles() {
  (S.roles || []).forEach((r) => (ROLE[r.id] = roleName(r.id)));
}
const ctxId = () => asg()?.ctx;
const ctx = () => S.contexts.find((c) => c.id === ctxId());
const pack = () => S.packs.find((p) => p.id === ctx()?.pack) || S.packs[0];
// "Action Workspace" is the canonical concept; a pack may display its own label (Action Room, Project Room …).
const WL = () =>
  (S && S.packs && pack() && pack().labels && pack().labels.workspace) ||
  "Action Workspace";
const lvl = (m) => {
  const r = roleRec(roleId());
  return (r && r.perms ? r.perms[m] : (MX[m] || {})[roleId()]) || "-";
};
const can = (m, need) => {
  const l = lvl(m);
  if (l === "-" || l === "T") return false;
  if (!need) return true;
  return need.split("").some((n) => l.includes(n));
};
const tech = (m) =>
  lvl(m).includes("T") || (lvl(m).includes("M") && role() === "T");
// JF-56: a bundle counts only on an active assignment and inside its active window (a.bundleDates[b] = { from,
// until }). The Reviewer bundle is the Evidence Review Authority: it must have dates, so without them it grants nothing.
const bundleWin = (a, b) => (a && a.bundleDates && a.bundleDates[b]) || null;
const bundleActive = (a, b) => {
  if (!a || (a.status && a.status !== "Active") || !(a.bundles || []).includes(b)) return false;
  const w = bundleWin(a, b);
  if (!w) return b !== "Reviewer";
  const t = today();
  return (!w.from || w.from <= t) && (!w.until || w.until >= t);
};
const bundleState = (a, b) => {
  const w = bundleWin(a, b);
  const t = today();
  return !w ? (b === "Reviewer" ? "No dates" : "Active") : w.from && w.from > t ? "Not yet active" : w.until && w.until < t ? "Expired" : "Active";
};
const hasB = (b) => bundleActive(asg(), b);
// Specialist authority without separate bundle holders: policies and products & payments are Platform Administrator
// modules; release disclosure review and incident handling stay with the Organization Admin of the context.
const isPolicyAdmin = () => role() === "T";
const isFinanceAdmin = () => role() === "T";
const isReleaseReviewer = () => role() === "A";
const isSafetyOwner = () => role() === "A";
// Who receives incidents and safety escalations in a context: its Organization Admins.
const safetyOwners = (c) => ctxAdmins(c || ctxId());
// Help & support requests and concerns are routed by the sender's role when they are sent: a member's go to the
// Organization Admins (Tenant Admins) of the context they sent it in; an Organization Admin's go to the Platform
// Administrator, never back to their own tenant's admins or to another tenant's. Records without `to` are "tenant".
const routeTo = () => (role() === "A" ? "platform" : "tenant");
// An incident is handled by whoever it was routed to, never by the person who reported it. A member's report the
// Organization Admin forwarded (i.fwd) is handled by the Platform Administrator too; the Organization Admin keeps it.
const incOwnerOf = (i) =>
  !!i &&
  i.by !== myId() &&
  (i.to === "platform"
    ? role() === "T"
    : (isSafetyOwner() && inCtx(i)) || (role() === "T" && !!i.fwd));
const platformAdmins = () => [
  ...new Set(
    S.assign
      .filter((a) => roleBase(a.role) === "T" && a.status === "Active")
      .map((a) => a.pid),
  ),
];
const mine = (pid) => pid === S.session?.pid;
const myId = () => S.session?.pid;
// BF-02: the required agreement is separate from five optional purposes. Each purpose is Granted, Declined or
// Withdrawn on its own; declining or withdrawing never blocks the manual core (pathway, Circles, tasks, evidence).
// Exception (WSS clarification 5): a pathway step configured to need a purpose shows Blocked with the reason.
// "matching" is not one of the five purposes: it is the person's matching-visibility choice used by Match Briefs.
const OPT_PURPOSES = [
  [
    "ai",
    "AI processing",
    "Ask PHOENIX and AI drafts that use your own records. Every AI output stays a draft until a person accepts it.",
  ],
  [
    "research",
    "Research and evaluation",
    "De-identified activity and reflections used to evaluate and improve the programme.",
  ],
  [
    "xorg",
    "Cross-organisation sharing",
    "Named items shared with people in other organisations you collaborate with.",
  ],
  [
    "public",
    "Public or funder release",
    "Approved stories or evidence released to funders or the public. Each release still needs your approval.",
  ],
  [
    "ext",
    "External-system exchange",
    "Exchange with connected external systems, such as a learning platform.",
  ],
];
const consent = (pid = myId(), k = "ai") => {
  const c = (S.consents || {})[pid] || {};
  return c[k] || "Not asked";
};
const ent = (pid) =>
  S.ents.filter(
    (e) =>
      e.pid === pid &&
      e.ctx === ctxId() &&
      ["Active", "Grace"].includes(e.state),
  );
const inCtx = (o) => !o.ctx || o.ctx === ctxId();
const ctxName = (id) => (S.contexts.find((c) => c.id === id) || {}).name || "—";
// Short label for a context in chips and notices ("Excelsior", "Riverside").
const ctxShort = (id) => ctxName(id).split(/\s+/)[0];
const asgLabel = (a) =>
  a ? `${roleName(a.role, a.ctx)} · ${ctxName(a.ctx)}` : "";
// Primary membership: the person's home organization and role. It is fixed when the first membership is created;
// switching tenants or accepting a tenant invitation never changes it.
const primaryAsg = (pid = myId()) => {
  const l = S.assign.filter((a) => a.pid === pid);
  const p = P(pid);
  return (
    l.find((a) => a.id === p.primary) ||
    l.find((a) => a.status === "Active") ||
    l[0]
  );
};
// Agreement versions take effect on their effective date. A version published for a future date is shown as
// upcoming and does not gate anything early (Build-Freeze review: "future version gated early").
const agrFor = (ctxid, base) =>
  S.agreements
    .filter(
      (g) =>
        g.ctx === ctxid &&
        g.roles.includes(base) &&
        (g.status === "Active" ||
          (g.status === "Scheduled" && g.effective <= today())),
    )
    .sort((a, b) => b.ver - a.ver)[0];
const agrUpcoming = (ctxid, base) =>
  S.agreements
    .filter(
      (g) =>
        g.ctx === ctxid &&
        g.roles.includes(base) &&
        g.status === "Scheduled" &&
        g.effective > today(),
    )
    .sort((a, b) => b.ver - a.ver)[0];
const reaccept = () => {
  const a = asg();
  if (!a) return null;
  const g = agrFor(a.ctx, roleBase(a.role));
  if (!g) return null;
  return S.accepts.some((x) => x.pid === a.pid && x.ag === g.id) ? null : g;
};
// While a material agreement change waits for re-acceptance, only participation is paused. Own records, consent,
// correction, appeal, export, help and concern routes stay open (onboarding route E).
const RIGHTS_ROUTES = [
  "privacy",
  "profile",
  "resources",
  "incidents",
  "help",
  "messages",
];
function audit(a, o, d, r = "ok") {
  S.audit.unshift({
    at: now(),
    by: myId() || "anonymous",
    ctx: ctxId(),
    a,
    o,
    d,
    r,
  });
}
// Every notice names the role assignment (role + context) it belongs to. By default that is the recipient's active
// assignment in the context where the action happened; opening a notice for another assignment needs a safe switch.
function notify(pid, t, r, p, aid) {
  const c = ctxId();
  const mine = S.assign.filter((a) => a.pid === pid);
  const a =
    (aid && mine.find((x) => x.id === aid)) ||
    mine.find((x) => x.ctx === c && x.status === "Active") ||
    mine.find((x) => x.ctx === c) ||
    mine.find((x) => x.status === "Active") ||
    mine[0];
  S.notifs.unshift({
    id: uid("n"),
    pid,
    t,
    r,
    p: p || {},
    read: false,
    at: today(),
    aid: a ? a.id : null,
    ctx: a ? a.ctx : c,
  });
}
// The assignment a notice belongs to (older notices without one count as the current assignment).
const notifAsg = (n) => (n.aid && S.assign.find((a) => a.id === n.aid)) || null;
const notifHere = (n) => !n.aid || n.aid === S.session?.aid;
function toast(t, k = "ok") {
  UI.toast = { t, k };
  clearTimeout(UI._tt);
  // Keep what the person has typed in an open form: this re-render is passive, so snapshot the fields first.
  UI._tt = setTimeout(() => {
    UI.toast = null;
    snapForms();
    render();
  }, 4200);
}
function deny(why, obj) {
  audit("Access denied", obj || UI.route, why, "denied");
  toast("Not permitted: " + why, "err");
  render();
  return false;
}
function go(r, p = {}) {
  // Notifications and Ask PHOENIX are panels over the current screen, not pages.
  if (r === "notifications" || r === "ask") {
    UI.modal = null;
    UI.panel = r === "ask" ? "ask" : "notif";
    render();
    return;
  }
  if (UI.panel === "notif" || UI.panel === "user") UI.panel = null;
  if (UI.drawer) UI.drawer = false;
  UI.route = r;
  UI.p = p;
  UI.modal = null;
  render();
  window.scrollTo(0, 0);
}
const ok = () => {
  save();
  render();
};
// ---- icons
const ic = (n, s = 18) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ICONS.info}</svg>`;
// ---- small components
const SC = {
  Active: "p-teal",
  Current: "p-teal",
  Approved: "p-green",
  Accepted: "p-green",
  Granted: "p-teal",
  Released: "p-navy",
  "Summary accepted": "p-green",
  Achieved: "p-green",
  Done: "p-green",
  Completed: "p-green",
  Introduced: "p-green",
  Healthy: "p-green",
  Successful: "p-green",
  Resolved: "p-green",
  Mitigated: "p-teal",
  Confirmed: "p-teal",
  Committed: "p-navy",
  Draft: "p-grey",
  Declined: "p-grey",
  Closed: "p-grey",
  Archived: "p-grey",
  Superseded: "p-grey",
  Expired: "p-grey",
  Withdrawn: "p-red",
  Revoked: "p-red",
  Rejected: "p-red",
  Quarantined: "p-red",
  Escalated: "p-red",
  Suspended: "p-red",
  "Suspended in this organization": "p-red",
  "Context suspended": "p-red",
  "Account deactivated": "p-red",
  Deactivated: "p-red",
  Deleted: "p-grey",
  "Ended — account deleted": "p-grey",
  Failed: "p-red",
  Refunded: "p-grey",
  Cancelled: "p-grey",
  Insufficient: "p-red",
  Restricted: "p-red",
  Submitted: "p-navy",
  "In review": "p-amber",
  "In steward review": "p-amber",
  "Under review": "p-amber",
  "Clarification requested": "p-amber",
  "Needs Revision": "p-amber",
  "Awaiting consent": "p-amber",
  Pending: "p-amber",
  "Pending role approval": "p-amber",
  "Re-acceptance required": "p-amber",
  Grace: "p-amber",
  "On hold": "p-red",
  "Summary submitted": "p-amber",
  "Proposed to participant": "p-amber",
  Recommended: "p-amber",
  "Change requested": "p-amber",
  Proposed: "p-amber",
  Open: "p-amber",
  New: "p-navy",
  "In Progress": "p-amber",
  Assigned: "p-navy",
  Resent: "p-navy",
  "In progress": "p-amber",
  "To do": "p-grey",
  "Not started": "p-grey",
  Paused: "p-red",
  "Paused/Repair": "p-red",
  "Pending approval": "p-amber",
  Reported: "p-amber",
  Triaged: "p-amber",
  "Decision recorded": "p-navy",
  Appealed: "p-amber",
  Reopened: "p-amber",
  Reviewed: "p-navy",
  "In Implementation": "p-navy",
  "Pending Review": "p-amber",
  "Final review": "p-amber",
  "Changes requested": "p-amber",
  Room: "p-navy",
  Circle: "p-purple",
  "Rope Team": "p-teal",
  Invited: "p-amber",
  Configured: "p-teal",
  Degraded: "p-red",
  Unavailable: "p-red",
  "Not approved": "p-grey",
  "Closed — Tie: returned to Shared": "p-amber",
  "Closed — No quorum": "p-amber",
};
const pill = (t, c) =>
  `<span class="pill ${c || SC[t] || (String(t).startsWith("Closed — Approved") ? "p-green" : String(t).startsWith("Closed") ? "p-grey" : "p-grey")}">${h(t)}</span>`;
const attr = (o) =>
  Object.entries(o || {})
    .map(([k, v]) => ` data-${k}="${h(v)}"`)
    .join("");
const B = (label, a, data, cls = "btn-s btn-sm", extra = "") =>
  `<button type="button" class="btn ${cls}" data-a="${a}"${attr(data)} ${extra}>${label}</button>`;
const L = (label, r, p, cls = "lnk") =>
  `<a href="#" class="${cls}" data-a="go" data-r="${r}"${attr(p)}>${label}</a>`;
const card = (title, sub, body, right = "", cls = "") =>
  `<section class="card ${cls}">${title || sub || right ? `<div class="card-h"><div>${title ? `<h2 class="h2">${title}</h2>` : ""}${sub ? `<p class="cap">${sub}</p>` : ""}</div><div class="row wrap">${right}</div></div>` : ""}${body}</section>`;
// Empty state: says what is missing and what to do next, aligned with the content it replaces.
const empty = (icon, title, text, act = "") =>
  `<div class="empty"><span class="empty-ic" aria-hidden="true">${ic(icon, 18)}</span><div><b>${title}</b>${text ? `<p>${text}</p>` : ""}${act ? `<div class="row wrap" style="gap:8px">${act}</div>` : ""}</div></div>`;
const banner = (k, title, text, icon) =>
  `<div class="banner b-${k}" ${k === "err" ? 'role="alert"' : 'role="status"'}>${ic(icon || { err: "alert", warn: "alert", ok: "check", info: "info", ai: "sparkle" }[k])}<div>${title ? `<div class="bt">${title}</div>` : ""}${text ? `<p>${text}</p>` : ""}</div></div>`;
const table = (cols, rows, emptyMsg = "Nothing to show.") =>
  rows.length
    ? `<div class="tblwrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th scope="col"${c === "" ? ' class="act"' : ""}>${c || '<span class="sr">Actions</span>'}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${h(String(cols[i]).replace(/<[^>]+>/g, ""))}"${cols[i] === "" ? (c === "" || c == null ? ' class="act act-empty"' : ' class="act"') : ""}>${c === "" || c == null ? '<span class="cap">—</span>' : c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
    : `<div class="tbl-empty">${ic("inbox", 20)}<span>${emptyMsg}</span></div>`;
const tabs = (k, items, def) => {
  items = items.filter(Boolean);
  const ids = items.map((i) => i[0]);
  let cur =
    UI.p.tab && ids.includes(UI.p.tab)
      ? UI.p.tab
      : UI.tab[k] && ids.includes(UI.tab[k])
        ? UI.tab[k]
        : def && ids.includes(def)
          ? def
          : ids[0];
  // Routes the sidebar links into section by section (NAV_TABK) show no tab bar: the menu is their one section nav.
  if (Object.values(NAV_TABK).includes(k)) return { cur, html: "" };
  return {
    cur,
    html: `<div class="tabs" role="tablist" aria-label="Sections">${items
      .filter(Boolean)
      .map(
        ([id, l, c]) =>
          `<button type="button" role="tab" aria-selected="${cur === id}" class="tab ${cur === id ? "on" : ""}" data-a="tab" data-k="${k}" data-v="${id}">${l}${c != null ? `<span class="cnt">${c}</span>` : ""}</button>`,
      )
      .join("")}</div>`,
  };
};
const head = (t, sub, right = "", crumbs) => {
  const badges = [];
  right = (right || "").replace(
    /<span class="(?:pill|ai-tag)[^"]*">[\s\S]*?<\/span>/g,
    (m) => {
      badges.push(m);
      return "";
    },
  );
  return `${crumbs ? crumbsHtml(crumbs) : ""}<div class="phead"><div class="phead-t"><div class="row wrap" style="gap:10px"><h1 class="h1">${t}</h1>${badges.join("")}</div>${sub ? `<p class="sub">${sub}</p>` : ""}</div>${right.trim() ? `<div class="phead-a">${right}</div>` : ""}</div>`;
};
const aiTag = (t) =>
  `<span class="ai-tag">${ic("sparkle", 12)}${t || "AI draft"}</span>`;
const money = (c, n) =>
  `<span style="white-space:nowrap">${h(c || "USD")} ${Number(n || 0).toLocaleString("en-US")}</span>`;
const dueTag = (due, done) =>
  !done && due && due < today() ? " " + pill("Overdue", "p-red") : "";
const dl = (pairs) =>
  `<dl class="kv2">${pairs
    .filter(Boolean)
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join("")}</dl>`;
// ---- review conversation: messages between whoever submitted something and the people reviewing it, shown
// with the activity log, oldest first. Each object kind registers in CONVO:
//   get(id) → object · acts(o) → [{at, by, t}] · role(o, pid) → label · post(o) → null or {kind, label}
//   notify(o, kind) → tells the other parties.
const CONVO = {};
const CV_KIND = {
  clarify: ["Clarification requested", "p-amber"],
  reply: ["Reply", "p-navy"],
  resubmit: ["Resubmitted", "p-navy"],
  reject: ["Rejected", "p-red"],
  approve: ["Approved", "p-green"],
};
const convoAdd = (o, kind, text) =>
  (o.thread = o.thread || []).push({
    id: uid("m"),
    at: now(),
    by: myId(),
    kind,
    text,
  });
const convoN = (o) => (o.thread || []).length;
function convoHtml(kind, o) {
  const c = CONVO[kind];
  const items = [
    ...(o.thread || []).map((m) => ({ ...m, msg: true })),
    ...c.acts(o),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const pm = c.post(o);
  const list = items.length
    ? `<ol class="cv">${items
        .map((x) => {
          if (!x.msg)
            return `<li class="cv-a">${ic("clock", 14)}<span class="cv-at">${h(x.t)}</span><span class="cap">${x.by ? nm(x.by) + " · " : ""}<time datetime="${h(x.at)}">${fmt(x.at)}</time></span></li>`;
          const mine = x.by === myId();
          const lab = c.role(o, x.by);
          const k = CV_KIND[x.kind];
          return `<li class="cv-m${mine ? " mine" : ""}"><span class="av">${ini(x.by)}</span><div class="cv-b"><div class="cv-h"><b>${mine ? "You" : nm(x.by)}</b>${lab ? `<span class="cap">${h(lab)}</span>` : ""}${k ? pill(k[0], k[1]) : ""}<time class="cap" datetime="${h(x.at)}">${fmt(x.at)}</time></div>${x.text ? `<p>${h(x.text)}</p>` : ""}${x.att ? attCard(x.att, mine) : ""}</div></li>`;
        })
        .join("")}</ol>`
    : '<p class="cap">No messages or activity yet.</p>';
  const form = pm
    ? `<form data-f="cv" class="cv-f" novalidate><input type="hidden" name="k" value="${kind}"><input type="hidden" name="id" value="${h(o.id)}">${fi("cv", "text", pm.label, { type: "textarea", rows: 3, req: true, max: 2000, ph: "Write a message. Everyone in this review sees it." })}<div class="actions"><span class="help">Messages are kept with the full history and cannot be edited.</span><button class="btn btn-p btn-sm" type="submit">${ic("send", 14)}Post</button></div></form>`
    : "";
  return `<div class="col" style="gap:14px">${list}${form}</div>`;
}
// ---- forms
function fv(f, n, def) {
  return UI.form[f] && UI.form[f][n] != null ? UI.form[f][n] : (def ?? "");
}
function fe(f, n) {
  return UI.err[f] && UI.err[f][n];
}
function fi(f, n, label, o = {}) {
  const id = f + "_" + n,
    e = fe(f, n),
    v = fv(f, n, o.value);
  const req = o.req ? ' <span class="req">*</span>' : "";
  const ec = e ? " err" : "";
  let ctl;
  if (o.type === "textarea")
    ctl = `<textarea id="${id}" name="${n}" class="input${ec}" ${o.rows ? `style="min-height:${o.rows * 24}px"` : ""} placeholder="${h(o.ph || "")}" ${o.max ? `maxlength="${o.max}"` : ""} ${o.ro ? "readonly" : ""} aria-invalid="${!!e}">${h(v)}</textarea>`;
  else if (o.type === "select")
    ctl = `<select id="${id}" name="${n}" class="input${ec}" aria-invalid="${!!e}" ${o.ro ? "disabled" : ""} ${o.ch ? `data-ch="${o.ch}"` : ""}>${o.ph ? `<option value="">${h(o.ph)}</option>` : ""}${o.opts
      .map((x) => {
        const [val, l] = Array.isArray(x) ? x : [x, x];
        return `<option value="${h(val)}" ${String(v) === String(val) ? "selected" : ""}>${h(l)}</option>`;
      })
      .join("")}</select>`;
  else if (o.type === "checkbox")
    return `<label class="row" style="align-items:flex-start;gap:10px"><input class="chk" type="checkbox" name="${n}" value="yes" ${v === "yes" || v === true ? "checked" : ""} aria-invalid="${!!e}"><span>${label}${req}</span></label>${e ? `<span class="emsg" role="alert">${ic("alert", 14)}${e}</span>` : ""}`;
  else
    ctl = `<input id="${id}" name="${n}" class="input${ec}" type="${o.type || "text"}" value="${h(v)}" placeholder="${h(o.ph || "")}" ${o.ro ? "readonly" : ""} ${o.min != null ? `min="${o.min}"` : ""} ${o.maxv != null ? `max="${o.maxv}"` : ""} ${o.step ? `step="${o.step}"` : ""} aria-invalid="${!!e}" ${o.auto ? `autocomplete="${o.auto}"` : ""}>`;
  return `<div class="field ${o.cls || ""}"><label class="lbl" for="${id}">${label}${req}</label>${ctl}${e ? `<span class="emsg" role="alert">${ic("alert", 14)}${e}</span>` : ""}${o.help ? `<span class="help">${o.help}</span>` : ""}${o.vis ? `<span class="vis">${ic("lock", 14)}${o.vis}</span>` : ""}</div>`;
}
function validate(f, d, rules) {
  const e = {};
  for (const [n, rs] of Object.entries(rules)) {
    const v = (d[n] ?? "").toString().trim();
    for (const r of rs) {
      const [k, a] = Array.isArray(r) ? r : [r];
      if (k === "req" && !v) {
        e[n] = a || "This field is required.";
        break;
      }
      if (k === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        e[n] = "Enter a valid email address, like name@example.org.";
        break;
      }
      if (k === "min" && v && v.length < a) {
        e[n] = `Enter at least ${a} characters.`;
        break;
      }
      if (k === "num" && v && !(Number(v) > 0)) {
        e[n] = "Enter a number greater than 0.";
        break;
      }
      if (k === "date" && v && v < today()) {
        e[n] = "Choose a date that is today or later.";
        break;
      }
      if (k === "fn" && !a.f(v, d)) {
        e[n] = a.m;
        break;
      }
    }
  }
  UI.form[f] = d;
  UI.err[f] = e;
  return Object.keys(e).length === 0;
}
function clearF(f) {
  delete UI.form[f];
  delete UI.err[f];
  (UI._cleared = UI._cleared || new Set()).add(f);
}
// ---- date of birth: a real past date, not more than 120 years ago. No minimum age is enforced (policy not set).
const dobOk = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  // Parsed as UTC so the round-trip check holds in every time zone.
  const d = new Date(v + "T00:00:00Z");
  return (
    !isNaN(d) &&
    d.toISOString().slice(0, 10) === v &&
    v < today() &&
    +v.slice(0, 4) >= new Date().getFullYear() - 120
  );
};
// BF-12: minimise age data. Date of birth is never required; age confirmation is recorded instead.
const dobRules = () => [
  [
    "fn",
    { f: (v) => !v || dobOk(v), m: "Enter a valid date of birth in the past." },
  ],
];
const dobField = (f, value, o = {}) =>
  fi(f, "dob", "Date of birth (optional)", {
    type: "date",
    value,
    maxv: today(),
    auto: "bday",
    vis: "You and authorised administration",
    help: "Only if your programme policy asks for it.",
    ...o,
    req: false,
  });
// ---- country: one list for every form that records where something happens (projects, Opportunity Cards)
const COUNTRIES = [
  "Afghanistan",
  "Albania",
  "Algeria",
  "Andorra",
  "Angola",
  "Antigua and Barbuda",
  "Argentina",
  "Armenia",
  "Australia",
  "Austria",
  "Azerbaijan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Belgium",
  "Belize",
  "Benin",
  "Bhutan",
  "Bolivia",
  "Bosnia and Herzegovina",
  "Botswana",
  "Brazil",
  "Brunei",
  "Bulgaria",
  "Burkina Faso",
  "Burundi",
  "Cabo Verde",
  "Cambodia",
  "Cameroon",
  "Canada",
  "Central African Republic",
  "Chad",
  "Chile",
  "China",
  "Colombia",
  "Comoros",
  "Congo",
  "Costa Rica",
  "Côte d’Ivoire",
  "Croatia",
  "Cuba",
  "Cyprus",
  "Czechia",
  "Democratic Republic of the Congo",
  "Denmark",
  "Djibouti",
  "Dominica",
  "Dominican Republic",
  "Ecuador",
  "Egypt",
  "El Salvador",
  "Equatorial Guinea",
  "Eritrea",
  "Estonia",
  "Eswatini",
  "Ethiopia",
  "Fiji",
  "Finland",
  "France",
  "Gabon",
  "Gambia",
  "Georgia",
  "Germany",
  "Ghana",
  "Greece",
  "Grenada",
  "Guatemala",
  "Guinea",
  "Guinea-Bissau",
  "Guyana",
  "Haiti",
  "Honduras",
  "Hungary",
  "Iceland",
  "India",
  "Indonesia",
  "Iran",
  "Iraq",
  "Ireland",
  "Israel",
  "Italy",
  "Jamaica",
  "Japan",
  "Jordan",
  "Kazakhstan",
  "Kenya",
  "Kiribati",
  "Kosovo",
  "Kuwait",
  "Kyrgyzstan",
  "Laos",
  "Latvia",
  "Lebanon",
  "Lesotho",
  "Liberia",
  "Libya",
  "Liechtenstein",
  "Lithuania",
  "Luxembourg",
  "Madagascar",
  "Malawi",
  "Malaysia",
  "Maldives",
  "Mali",
  "Malta",
  "Marshall Islands",
  "Mauritania",
  "Mauritius",
  "Mexico",
  "Micronesia",
  "Moldova",
  "Monaco",
  "Mongolia",
  "Montenegro",
  "Morocco",
  "Mozambique",
  "Myanmar",
  "Namibia",
  "Nauru",
  "Nepal",
  "Netherlands",
  "New Zealand",
  "Nicaragua",
  "Niger",
  "Nigeria",
  "North Korea",
  "North Macedonia",
  "Norway",
  "Oman",
  "Pakistan",
  "Palau",
  "Palestine",
  "Panama",
  "Papua New Guinea",
  "Paraguay",
  "Peru",
  "Philippines",
  "Poland",
  "Portugal",
  "Qatar",
  "Romania",
  "Russia",
  "Rwanda",
  "Saint Kitts and Nevis",
  "Saint Lucia",
  "Saint Vincent and the Grenadines",
  "Samoa",
  "San Marino",
  "São Tomé and Príncipe",
  "Saudi Arabia",
  "Senegal",
  "Serbia",
  "Seychelles",
  "Sierra Leone",
  "Singapore",
  "Slovakia",
  "Slovenia",
  "Solomon Islands",
  "Somalia",
  "South Africa",
  "South Korea",
  "South Sudan",
  "Spain",
  "Sri Lanka",
  "Sudan",
  "Suriname",
  "Sweden",
  "Switzerland",
  "Syria",
  "Taiwan",
  "Tajikistan",
  "Tanzania",
  "Thailand",
  "Timor-Leste",
  "Togo",
  "Tonga",
  "Trinidad and Tobago",
  "Tunisia",
  "Türkiye",
  "Turkmenistan",
  "Tuvalu",
  "Uganda",
  "Ukraine",
  "United Arab Emirates",
  "United Kingdom",
  "United States",
  "Uruguay",
  "Uzbekistan",
  "Vanuatu",
  "Vatican City",
  "Venezuela",
  "Vietnam",
  "Yemen",
  "Zambia",
  "Zimbabwe",
];
const countryRules = () => [
  ["req", "Choose the country."],
  [
    "fn",
    { f: (v) => COUNTRIES.includes(v), m: "Choose a country from the list." },
  ],
];
const countryField = (f, o = {}) =>
  fi(f, "country", "Country name", {
    type: "select",
    req: true,
    ph: "Select a country",
    opts: COUNTRIES,
    ...o,
  });
// The country of a programme's organization, used to fill in records created before the field existed.
const ctxCountry = (id) =>
  (
    (S.orgs || []).find(
      (o) => o.id === (S.contexts.find((c) => c.id === id) || {}).org,
    ) || {}
  ).country || "";

// ---------- UPLOAD POLICY (JF-52) ----------
// One policy for every upload path in a programme: an approved-type allow-list, a size limit the Organization Admin
// sets (never above the platform ceiling, S.settings.maxFileMB), a malware scan with quarantine, and share links that
// expire. Programs and scripts are never accepted, whatever the allow-list says.
// Prototype limits: the scan is simulated (a file named with "eicar", "virus" or "malware" fails it), files stay in
// this browser, and a production build stores them server-side behind access-checked, short-lived signed URLs.
const UPLOAD_TYPES = {
  documents: ["Documents", ["pdf", "doc", "docx", "odt", "rtf", "txt", "md", "log"]],
  sheets: ["Spreadsheets and data", ["xls", "xlsx", "ods", "csv", "tsv", "json", "geojson", "kml", "kmz", "gpx"]],
  slides: ["Presentations", ["ppt", "pptx", "odp"]],
  images: ["Images", ["jpg", "jpeg", "png", "gif", "webp", "heic"]],
  audio: ["Audio", ["mp3", "m4a", "wav", "ogg"]],
  video: ["Video", ["mp4", "mov", "webm", "avi", "mkv"]],
  archives: ["Archives (ZIP)", ["zip"]],
};
// Video and archives are off until an Organization Admin turns them on (video is normally linked, and an archive
// can hide what is inside it).
const UPLOAD_DEFAULT = ["documents", "sheets", "slides", "images", "audio"];
const UPLOAD_NEVER =
  /\.(exe|bat|cmd|com|scr|msi|msp|dll|sh|bash|ps1|psm1|vbs|vbe|js|jse|mjs|wsf|jar|apk|app|dmg|iso|reg|hta|lnk|cpl)$/i;
const LINK_HOURS_DEFAULT = 24;
const uploadCfg = (c = ctxId()) => ((S.settings.uploads || {})[c] || {});
// The platform ceiling, and the programme's own limit within it.
const uploadCeiling = () => +S.settings.maxFileMB || 100;
const uploadMaxMB = (c = ctxId()) => Math.min(+uploadCfg(c).maxMB || uploadCeiling(), uploadCeiling());
const uploadTypes = (c = ctxId()) => uploadCfg(c).types || UPLOAD_DEFAULT;
const linkHours = (c = ctxId()) => +uploadCfg(c).linkHours || LINK_HOURS_DEFAULT;
const fileExt = (n) => {
  const m = /\.([^./\\]+)$/.exec(String(n || ""));
  return m ? m[1].toLowerCase() : "";
};
const fileTypeOf = (n) => Object.keys(UPLOAD_TYPES).find((k) => UPLOAD_TYPES[k][1].includes(fileExt(n)));
const uploadTypeNames = (ks) => ks.map((k) => UPLOAD_TYPES[k][0]).join(", ");
// For file inputs: the extensions the browser should offer (the check below still runs on submit).
const uploadAccept = (o = {}) =>
  uploadTypes(o.ctx)
    .filter((k) => (!o.only || o.only.includes(k)) && !(o.except || []).includes(k))
    .flatMap((k) => UPLOAD_TYPES[k][1].map((e) => "." + e))
    .join(",");
// Help text that states the rule where people choose files.
const uploadRuleText = (o = {}) => {
  const ks = uploadTypes(o.ctx).filter((k) => (!o.only || o.only.includes(k)) && !(o.except || []).includes(k));
  return "Up to " + Math.min(uploadMaxMB(o.ctx), o.maxMB || Infinity) + " MB each · " + (uploadTypeNames(ks) || "no file types are approved here") + " · every file is scanned";
};
const scanSim = (f) => (/eicar|virus|malware/i.test(f.name) ? "infected" : "clean");
// A file that fails the scan is kept out of the space: it is recorded as quarantined (owner and Organization Admin
// see the record, nobody can open it), audited, and the programme's Organization Admins are told.
function uploadQuarantine(f, where, c = ctxId()) {
  S.records.push({
    id: uid("rc"),
    title: f.name,
    kind: "Quarantined upload",
    owner: myId(),
    ctx: c,
    linked: [],
    date: today(),
    vis: "Owner and Organization Admin",
    consent: "n/a",
    retention: "Programme",
    review: "Pending",
    state: "Quarantined",
    ver: 1,
    tags: "",
    sizeMB: +(f.size / 1048576).toFixed(2),
    note: "Failed malware scan — quarantined, not linked" + (where ? " (" + where + ")" : ""),
  });
  audit("File quarantined", f.name, "Malware scan failed" + (where ? " · " + where : ""), "denied");
  S.assign
    .filter((a) => a.ctx === c && a.status === "Active" && roleBase(a.role) === "A" && a.pid !== myId())
    .forEach((a) => notify(a.pid, "A file failed the malware scan and was quarantined: " + f.name + (where ? " (" + where + ")" : ""), "admin", { tab: "packs" }));
}
// Checks files against the programme's policy. o: { where, ctx, maxMB (a lower cap for this path), only / except
// (type keys), typeMsg(file, typeKey) for a path-specific message, scan: false to check type and size only }. Nothing is accepted unless every file passes;
// a file that fails the scan is quarantined as it is found.
function uploadCheck(files, o = {}) {
  const c = o.ctx || ctxId();
  const max = Math.min(uploadMaxMB(c), o.maxMB || Infinity);
  const types = uploadTypes(c).filter((k) => (!o.only || o.only.includes(k)) && !(o.except || []).includes(k));
  const errors = [];
  const quarantined = [];
  const ok = [];
  [].concat(files || []).filter(Boolean).forEach((f) => {
    const k = fileTypeOf(f.name);
    if (UPLOAD_NEVER.test(f.name)) return errors.push(`“${f.name}” is a program or script. These are never accepted.`);
    if (!k || !types.includes(k))
      return errors.push((o.typeMsg && o.typeMsg(f, k)) || `“${f.name}” is not an approved file type here. Approved: ${uploadTypeNames(types) || "none"}.`);
    if (!f.size) return errors.push(`“${f.name}” is empty.`);
    if (f.size > max * 1048576) return errors.push(`“${f.name}” is ${(f.size / 1048576).toFixed(1)} MB — over the ${max} MB limit.`);
    if (o.scan !== false && scanSim(f) === "infected") {
      uploadQuarantine(f, o.where, c);
      return quarantined.push(f.name);
    }
    ok.push(f);
  });
  const qMsg = quarantined.length
    ? quarantined.map((n) => "“" + n + "”").join(", ") + (quarantined.length > 1 ? " failed the malware scan and were" : " failed the malware scan and was") + " quarantined."
    : "";
  const pass = !errors.length && !quarantined.length;
  return { ok, errors, quarantined, pass, msg: pass ? "" : [...errors, qMsg].filter(Boolean).join(" ") + " Nothing was uploaded." };
}
// Accounts are soft-deleted; a deleted account no longer matches an email address.
const personByEmail = (e) =>
  S.people.find(
    (p) =>
      p.status !== "Deleted" &&
      (p.email || "").toLowerCase() ===
        String(e || "")
          .trim()
          .toLowerCase(),
  );
const errSum = (f) => {
  const e = UI.err[f];
  if (!e || !Object.keys(e).length) return "";
  return banner(
    "err",
    `Check ${Object.keys(e).length} field${Object.keys(e).length > 1 ? "s" : ""}`,
    Object.values(e).join(" "),
  );
};
// ---- modal
function modal(title, body, wide) {
  // a row menu left open would close on the dialog's first click and swallow it (dataView menus)
  UI.dvMenu = null;
  UI.modal = { title, body, wide };
  render();
}
const closeM = () => {
  UI.modal = null;
  render();
};
/// ---- nav model per role (Doc 1 §6 role menus + Table 25/29).
// Sectioned sidebar: Home → role work → discovery → records → specialist bundles → always available.
// Unrelated modules are hidden. Role/context switch from the header.
function navItems() {
  const r = role();
  const W = WL();
  const items = [];
  const add = (m, route, label, icon, cond = true) => {
    if (cond && (!m || can(m))) items.push([route, label, icon]);
  };
  const inMy = (k) => S[k].some((o) => inCtx(o) && memberOf(o));
  const always = () => {
    if (hasB("Reviewer") && r !== "F")
      items.push(["inbox", "Review inbox", "inbox"]);
    // The module is named "Report a concern" for every role. An Organization Admin handles the context's cases and
    // reports their own concerns from the same page; those go to the Platform Administrator.
    if (isSafetyOwner()) items.push(["incidents", "Report a concern", "alert"]);
    // The Platform Administrator stops here: it receives support requests and admins' concerns (listed above) rather
    // than sending them, and needs neither the public project showcase nor personal records.
    if (r === "T") return items;
    items.push(["publicprojects", "Public projects", "globe"]);
    // shown only to people who have received a tenant invitation (waiting or answered)
    if (myTenantInvites().length)
      items.push(["myinvites", "Tenant invitations", "mail"]);
    items.push(["profile", "Profile", "user"]);
    items.push(["privacy", "My records & consent", "lock"]);
    items.push(["resources", "Resources & guidance", "file"]);
    items.push(["help", "Help & support", "info"]);
    if (!isSafetyOwner())
      items.push(["incidents", "Report a concern", "alert"]);
    return items;
  };
  if (r === "T") {
    items.push(
      ["home", "Dashboard", "grid"],
      ["tenants", "Contexts & tenants", "building"],
      ["accounts", "Accounts", "users"],
      ["roles", "Roles & bundles", "shield"],
      ["packs", "Packs & role names", "settings"],
      ["policies", "Trust/Data: Policies", "shield"],
      ["billing", "Finance: Products & Payments", "card"],
      // Integrations, Capability scopes, Security & access, Backups & restore and Deployment status are run by the
      // technical team, not from this console; their pages stay in the code but are hidden from the menu for now.
      ["platform:lms", "LMS deep links", "globe"],
      ["audit", "Audit & logs", "file"],
      ["support", "Support requests", "inbox"],
      ["incidents", "Report a concern", "alert"],
    );
    return always();
  }
  items.push(["home", "My PHOENIX", "home"]);
  if (hasChats()) items.push(["messages", "Messages", "message"]);

  if (r === "P") {
    // Doc 1 §6.1 / Table 15 — full Authorize → Evolve menu
    add("pathways", "pathway", "Pathway", "route");
    add("projects", "projects", "Projects", "folder");
    add("circles", "circles", "Circles", "users");
    add("ropeteams", "ropeteams", "Rope Teams", "route");
    add("rooms", "rooms", W + "s", "room");
    add("opportunities", "opportunities", "Opportunities", "megaphone");
    add("matching", "matches", "Match Briefs", "link");
    add(null, "board", "Explore board", "grid");
    add(null, "relations", "My collaborations", "users");
    add("evidence", "evidence", "Evidence", "award");
    add(null, "documents", "Documents", "folder");
    add("repository", "repository", "Repository", "archive");
    add("harvest", "harvests", "Learning Harvests", "sparkle");
  } else if (r === "M") {
    // Doc 1 §6.2 — assigned people & support only
    add("ropeteams", "ropeteams", "My people & requests", "route");
    add("pathways", "pathway", "Shared pathways", "route");
    add("circles", "circles", "Circles", "users", inMy("circles"));
    add("rooms", "rooms", "Assigned " + W + "s", "room", inMy("rooms"));
    add(null, "relations", "My collaborations", "users");
    add("evidence", "evidence", "Evidence comments", "award");
    add(null, "documents", "Documents", "folder", docProjects().length > 0);
    add("repository", "repository", "Repository", "archive");
    add(null, "board", "Explore board", "grid");
  } else if (r === "F") {
    // Doc 1 §6.3 / Table 28 — Circles, reviews, linked work (Match Briefs are steward work, not discovery)
    add("circles", "circles", "Circles", "users");
    add(null, "inbox", "Review inbox", "inbox");
    // independent Steward on a sponsor-project dispute (sponsor.js)
    add(
      null,
      "disputes",
      "Dispute reviews",
      "shield",
      (S.disputes || []).some((d) => d.steward === myId() && inCtx(d)),
    );
    add("projects", "projects", "Project reviews", "folder");
    add("pathways", "pathway", "Pathways", "route");
    add(
      "matching",
      "matches",
      "Match Briefs",
      "link",
      S.matches.some((m) => m.steward === myId()),
    );
    add("rooms", "rooms", "Linked " + W + "s", "room");
    add("ropeteams", "ropeteams", "Rope Teams", "route", inMy("ropes"));
    add("harvest", "harvests", "Learning Harvests", "sparkle");
    add(null, "documents", "Documents", "folder");
    add(null, "board", "Explore board", "grid");
    if (hasB("Reviewer")) {
      add("evidence", "evidence", "Evidence review", "award");
      add("repository", "repository", "Repository", "archive");
    }
  } else if (r === "C") {
    // Doc 1 §6.4 — mandate + workspaces first, then discovery, then records
    add(null, "mandate", "Organisation & mandate", "building");
    // Same work modules as a Participant: Projects, Circles, Rope Teams and Action Workspaces are always listed.
    // What each page shows and allows is still decided by the module level and the page's own rules.
    add("projects", "projects", "Projects", "folder");
    add("circles", "circles", "Circles", "users");
    add("ropeteams", "ropeteams", "Rope Teams", "route");
    add("rooms", "rooms", W + "s", "room");
    add("opportunities", "opportunities", "Opportunities", "megaphone");
    add("matching", "matches", "Match Briefs", "link");
    add(null, "board", "Explore board", "grid");
    add(null, "relations", "My collaborations", "users");
    add("evidence", "evidence", "Evidence", "award");
    add(null, "documents", "Documents", "folder");
    add("repository", "repository", "Repository", "archive");
    add("harvest", "harvests", "Learning Harvests", "sparkle");
  } else if (r === "S") {
    // Doc 1 §6.6 — sponsor projects (sponsor.js) and approved evidence (no pitches/tranches).
    // Seat utilisation, approved initiatives, funder-safe reports and invoices are removed from the Sponsor menu.
    items.push(
      ["sponsorprojects", "My projects", "megaphone"],
      ["sponsorapps", "Applications", "inbox"],
      // Programme projects the Sponsor did not create: express interest and offer milestone funding (sponsor.js).
      ["spexplore", "Explore projects", "search"],
      ["board", "Explore board", "grid"],
    );
    add("evidence", "evidence", "Approved evidence", "award");
  } else if (r === "A") {
    // Doc 1 §6.7 — operational queues & config (not specialist authority)
    items.push(
      ["admin:requests", "Approval inbox", "inbox"],
      ["disputes", "Disputes", "shield"],
      ["sponsoraliases", "Sponsor aliases", "lock"],
      ["admin:invites", "Invitations", "mail"],
      ["admin:users", "Users & roles", "users"],
      ["admin:packs", "Pack configuration", "settings"],
      ["admin:library", "Template library", "route"],
      ["admin:initiatives", "Sponsor initiatives", "coin"],
      ["admin:support", "Support & requests", "question"],
      ["metrics", "Reports & exports", "chart"],
      ["documents", "Project documents", "folder"],
      ["board", "Explore board", "grid"],
    );
  }
  return always();
}
const PARENT = {
  project: "projects",
  newproject: "projects",
  circle: "circles",
  rope: "ropeteams",
  room: "rooms",
  card: "opportunities",
  newcard: "opportunities",
  match: "matches",
  newevidence: "evidence",
  harvest: "harvests",
  sponsorproject: "sponsorprojects",
  sponsornew: "sponsorprojects",
  sproom: "sponsorprojects",
  sponsorlisting: "board",
  spchat: "sponsorapps",
  spexp: "spexplore",
  dispute: "disputes",
  sponsoralias: "sponsoraliases",
  collab: "relations",
};
const GROUP = {
  home: "",
  messages: "",
  pathway: "Orient",
  profile: "Always available",
  projects: "Work",
  circles: "Work",
  ropeteams: "Work",
  rooms: "Work",
  inbox: "Work",
  mandate: "Work",
  opportunities: "Discover",
  matches: "Discover",
  board: "Discover",
  sponsorprojects: "Sponsorship",
  sponsorapps: "Sponsorship",
  spexplore: "Sponsorship",
  relations: "Discover",
  evidence: "Records",
  documents: "Records",
  repository: "Records",
  harvests: "Records",
  funding: "Sponsorship",
  org: "Organisation",
  admin: "Administration",
  disputes: "Administration",
  sponsoraliases: "Administration",
  metrics: "Administration",
  audit: "Administration",
  policies: "Specialist",
  billing: "Specialist",
  publicprojects: "Always available",
  myinvites: "Always available",
  privacy: "Always available",
  resources: "Always available",
  help: "Always available",
  incidents: "Always available",
  platform: "Platform",
  tenants: "Platform",
  accounts: "Platform",
  roles: "Platform",
};
// Section label for a nav route: Participant keeps Orient for pathway; other roles fold it into Work.
function navGroup(rt) {
  const r = role();
  if (r === "T") return "";
  if (rt === "pathway" && r !== "P") return "Work";
  if (rt === "matches" && r === "F") return "Work";
  if (rt === "inbox" && r !== "F") return "Specialist";
  if (rt === "incidents" && isSafetyOwner()) return "Administration";
  if (rt === "evidence" && r === "S") return "Sponsorship";
  if (rt === "disputes" && r === "F") return "Work";
  return GROUP[rt] || "";
}
function navCount(r, tb) {
  const pid = myId();
  if (r === "admin") return admCount(tb);
  if (r === "support") return sqPlatform().filter((q) => SQ_OPEN.includes(q.status)).length;
  if (r === "incidents" && role() === "T")
    return S.incidents.filter((i) => incOwnerOf(i) && i.state !== "Closed").length;
  if (r === "messages") return unreadTotal();
  if (r === "myinvites") return myTenantInvites(true).length;
  if (r === "projects" && role() === "F")
    return S.projects.filter(
      (p) => inCtx(p) && p.status === "Submitted" && stewardOf(p),
    ).length;
  if (r === "matches") {
    if (role() === "F")
      return S.matches.filter(
        (m) =>
          m.steward === pid &&
          ["In steward review", "Clarification requested"].includes(m.status),
      ).length;
    return S.matches.filter(
      (m) =>
        m.status === "Awaiting consent" &&
        ((m.a === pid && !m.consentA) || (m.b === pid && !m.consentB)),
    ).length;
  }
  if (r === "inbox")
    return typeof inboxItems === "function" ? inboxItems().length : 0;
  // Funding interest waiting for this person: the Sponsor on Explore projects, the owner on Projects (views/sponsor.js).
  if (r === "spexplore") return spiWaiting().length;
  if (r === "projects" && ["P", "C"].includes(role())) return spiWaiting().length;
  if (r === "sponsorprojects") return spTodo().filter((t) => t[2] !== "sponsorapps").length;
  if (r === "sponsorapps")
    return S.projects.filter((p) => spaOpen(p) && inCtx(p)).reduce((a, p) => a + spaNew(p).length, 0);
  if (r === "disputes")
    return (S.disputes || []).filter(
      (d) =>
        inCtx(d) &&
        (role() === "A"
          ? d.status === "Awaiting Steward assignment"
          : d.steward === pid &&
            ["Awaiting Steward acceptance", "Under review"].includes(d.status)),
    ).length;
  // JF-42: alias-resolution notices an Admin deferred and has not sent yet (views/sponsor.js)
  if (r === "sponsoraliases")
    return (S.aliasMaps || []).filter(inCtx).reduce((a, m) => a + m.res.filter((x) => x.notice === "Deferred").length, 0);
  if (r === "ropeteams" && role() === "M")
    return S.mentorReqs.filter(
      (m) => m.to === pid && m.status === "Pending" && mentorReqVisible(m),
    ).length;
  return 0;
}
// In-page tab keys of routes that the menu links into section by section (route:tab).
const NAV_TABK = {
  admin: "adm",
  platform: "plat",
  funding: "fund",
};
function sidebar() {
  const a = asg();
  const others = roleChoices().length;
  const act = PARENT[UI.route] || UI.route;
  let last = null;
  const all = navItems();
  const curTab = (rt) => UI.p.tab || UI.tab[NAV_TABK[rt]] || null;
  // A route linked by several items highlights the item for the open section, else its first item.
  const pick = {};
  all.forEach(([r]) => {
    const [rt, tb] = r.split(":");
    if (rt !== act) return;
    if (tb && tb === curTab(rt)) pick[rt] = r;
    else if (!pick[rt]) pick[rt] = r;
  });
  const items = all
    .map(([r, l, i]) => {
      const [rt, tb] = r.split(":");
      const on = pick[rt] === r ? " on" : "";
      const g = navGroup(rt);
      let sec = "";
      if (g !== last && g) sec = `<div class="navsec"><span>${g}</span></div>`;
      last = g;
      const n = navCount(rt, tb);
      return `${sec}<a href="#" class="nav${on}" data-a="go" data-r="${rt}"${tb ? ` data-tab="${tb}"` : ""} data-tip="${h(l)}"${on ? ' aria-current="page"' : ""}>${ic(i)}<span class="t">${h(l)}</span><span class="ts" aria-hidden="true">${h(SHORT[rt] || l.split(" ")[0])}</span>${n ? `<span class="ncount" aria-label="${n} new">${n}</span>` : ""}</a>`;
    })
    .join("");
  // Tenant switcher: the active tenant and the person's role in it; the primary membership is marked.
  const sub = `${h(roleName(a.role, a.ctx))}${a.id === primaryAsg().id ? " · Primary" : ""}${a.bundles.length ? " · +" + a.bundles.length + " bundle" + (a.bundles.length > 1 ? "s" : "") : ""}`;
  const switchable = others > 1 || myTenantInvites(true).length;
  return `<aside class="side" id="side-nav" aria-label="Main navigation"${UI.drawer ? ' role="dialog" aria-modal="true"' : ""}><div class="side-plate"><a href="#" class="brand" data-a="go" data-r="home" aria-label="PHOENIX home"><span class="mark">${MARK()}</span><span class="wm"><b>PHOENIX</b><span>Foundation</span></span></a><button class="side-user" type="button" data-a="switcher" aria-label="${h(me().name)}, ${h(asgLabel(a))}${switchable ? ". Switch tenant or role" : ""}" title="${h(me().name)} · ${h(asgLabel(a))}"><span class="av side-av" aria-hidden="true">${h(ctxName(a.ctx)[0])}</span><span class="side-user-t"><b title="${h(ctxName(a.ctx))}">${h(ctxName(a.ctx))}</b><small title="${h(asgLabel(a))}">${sub}</small></span><span class="side-user-chev">${ic("chev", 16)}</span></button></div><nav class="side-nav" aria-label="Sections">${items}</nav><div class="side-foot"><button type="button" class="nav side-close" data-a="drawerClose">${ic("x")}<span class="t">Close menu</span></button></div></aside>`;
}
// The PHOENIX mark: an ember plume rising from a baseline.
const MARK = (s = 20) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12.6 2.8c2.9 3 4.6 6 4.6 8.8a5.2 5.2 0 0 1-10.4.2c0-2 .9-3.8 2.3-5.2.1 1.9 1 3.2 2.4 3.7-.7-2.6-.3-5.1 1.1-7.5z" fill="currentColor"/><path d="M5 20.5h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>`;
// Breadcrumb trail: [[label, route, params], …]; the last item is the current page and is not a link.
const crumbsHtml = (list) =>
  `<ol class="crumbs" aria-label="Breadcrumb">${list.map(([l, r, p], i) => (i < list.length - 1 && r ? `<li>${L(l, r, p, "")}</li>` : `<li><span aria-current="page">${l}</span></li>`)).join("")}</ol>`;
function topbar() {
  const unread = S.notifs.filter(
    (n) => n.pid === myId() && !n.read && notifHere(n),
  ).length;
  return `<header class="top"><button class="iconbtn menubtn" type="button" data-a="drawerToggle" aria-label="Open navigation" aria-controls="side-nav" aria-expanded="${!!UI.drawer}">${ic("menu", 20)}</button><a href="#" class="mbrand" data-a="go" data-r="home" aria-label="PHOENIX home"><span class="mark">${MARK(16)}</span></a>
 <div class="grow"></div>
 <button type="button" class="ctxbtn" data-a="switcher" aria-haspopup="dialog" title="Active role and context. Select to switch." aria-label="Working as ${h(asgLabel(asg()))}. Switch role or context"><span class="ctxbtn-k">Working as</span><b>${h(ROLE[asg().role])}</b><span class="ctxbtn-c">${ic("building", 13)}${h(ctxName(asg().ctx))}</span><span class="ctxbtn-ch">${ic("chev", 13)}</span></button>
 ${can("ai") ? `<button type="button" class="btn btn-s btn-sm askbtn ${UI.panel === "ask" ? "on" : ""}" data-a="askToggle" aria-label="Ask PHOENIX" aria-expanded="${UI.panel === "ask"}" aria-controls="assist" title="Ask PHOENIX">${ic("sparkle", 16)}<span class="hide-md">Ask PHOENIX</span></button>` : ""}
 <div class="nwrap"><button class="iconbtn ${UI.panel === "notif" ? "on" : ""}" type="button" data-a="notifToggle" aria-haspopup="dialog" aria-expanded="${UI.panel === "notif"}" aria-label="Notifications, ${unread} unread">${ic("bell")}${unread ? `<span class="badge">${unread}</span>` : ""}</button>${UI.panel === "notif" ? notifMenu() : ""}</div>
 <div class="uwrap"><button class="who ${UI.panel === "user" ? "on" : ""}" type="button" data-a="userToggle" aria-haspopup="menu" aria-expanded="${UI.panel === "user"}" aria-controls="user-menu" aria-label="Account menu for ${h(me().name)}"><span class="av">${ini(myId())}</span><span class="hide-sm">${h(me().display)}</span><span class="who-chev">${ic("chev", 14)}</span></button>${UI.panel === "user" ? userMenu() : ""}</div></header>`;
}
const SHORT = {
  home: "Home",
  messages: "Chats",
  myinvites: "Invites",
  pathway: "Pathway",
  profile: "Profile",
  projects: "Projects",
  circles: "Circles",
  ropeteams: "Rope",
  rooms: "Rooms",
  opportunities: "Offers",
  matches: "Matches",
  board: "Board",
  sponsorprojects: "Projects",
  sponsorapps: "Apps",
  spexplore: "Explore",
  disputes: "Disputes",
  relations: "Links",
  evidence: "Evidence",
  documents: "Docs",
  publicprojects: "Public",
  repository: "Repo",
  harvests: "Harvest",
  funding: "Funding",
  billing: "Billing",
  platform: "Platform",
  tenants: "Orgs",
  accounts: "Accounts",
  roles: "Roles",
  audit: "Audit",
  org: "Org",
  admin: "Admin",
  inbox: "Inbox",
  resources: "Guides",
  help: "Help",
  privacy: "Privacy",
  mandate: "Mandate",
  policies: "Trust",
  incidents: "Safety",
  metrics: "Reports",
};
function bottomnav() {
  const act = PARENT[UI.route] || UI.route;
  const it = navItems()
    .filter(
      (x, i, a) =>
        a.findIndex((y) => y[0].split(":")[0] === x[0].split(":")[0]) === i,
    )
    .slice(0, 4);
  return `<nav class="bnav" aria-label="Primary">${it
    .map(([r, l, i]) => {
      const rt = r.split(":")[0];
      return `<a href="#" class="bn${act === rt ? " on" : ""}" data-a="go" data-r="${rt}"><span class="bi">${ic(i, 20)}</span>${SHORT[rt] || h(l.split(" ")[0])}</a>`;
    })
    .join(
      "",
    )}<a href="#" class="bn" data-a="moreNav"><span class="bi">${ic("more", 20)}</span>More</a></nav>`;
}
function deniedView(m) {
  return `<div class="denied card"><span class="tile t-soft" style="width:56px;height:56px;margin:0 auto">${ic("lock", 24)}</span><h1 class="h2" style="margin-top:12px">You do not have access to this area</h1><p class="muted" style="margin-top:8px">Your effective permission for <b>${h(m)}</b> as ${ROLE[role()]} in ${h(ctx()?.name)} is: <b>${LV[lvl(m)] || "no access"}</b>.</p><p class="cap" style="margin-top:8px">Effective permission = identity + scoped role + context + mandate + object permission + consent + lifecycle state + entitlement. This attempt has been recorded.</p><div style="margin-top:16px">${B("Back to My PHOENIX", "go", { r: "home" }, "btn-p")}</div></div>`;
}
// ---- deep links and notices are re-checked against the active context (BF-01)
const CTX_OBJ = {
  circle: "circles",
  rope: "ropes",
  room: "rooms",
  project: "projects",
  card: "cards",
  match: "matches",
  harvest: "harvests",
  sponsorproject: "projects",
  sponsornew: "projects",
  sproom: "rooms",
  sponsorlisting: "projects",
  sponsorapps: "projects",
  spchat: "spchats",
  dispute: "disputes",
  sponsoralias: "aliasMaps",
};
// The object a detail route opens, when it belongs to a different context than the active one.
function ctxObj() {
  const k = CTX_OBJ[UI.route];
  const o = k && UI.p.id && byId(k, UI.p.id);
  return o && o.ctx && o.ctx !== ctxId() ? o : null;
}
function ctxGateView(o) {
  const mine = roleChoices().filter((x) => x.ctx === o.ctx);
  const ok_ = mine.filter(asgUsable);
  return `<div class="denied card"><span class="tile t-soft" style="width:56px;height:56px;margin:0 auto">${ic("building", 24)}</span><h1 class="h2" style="margin-top:12px">This item belongs to ${h(ctxName(o.ctx))}</h1><p class="muted" style="margin-top:8px">You are working as <b>${h(asgLabel(asg()))}</b>. Items from another context open only after you switch to an active role there. Nothing from this item was loaded.</p>${
    ok_.length
      ? `<div class="col" style="gap:8px;margin-top:16px">${ok_.map((x) => B(`Switch to ${h(ctxShort(x.ctx))} as ${h(roleName(x.role, x.ctx))} and open`, "doSwitch", { id: x.id, then: JSON.stringify({ r: UI.route, p: UI.p }) }, "btn-p")).join("")}</div>`
      : `<p class="cap" style="margin-top:12px">${
          mine.length
            ? "Your role there is " +
              h(
                mine
                  .map((x) => x.status)
                  .join(", ")
                  .toLowerCase(),
              ) +
              ", so it cannot be used for work yet."
            : "You have no role in that context."
        }</p>`
  }<div style="margin-top:12px">${B("Back to My PHOENIX", "go", { r: "home" })}</div><p class="cap" style="margin-top:12px">This attempt has been recorded.</p></div>`;
}
// ---- routes
const ROUTES = {}; // name:{mod, view}
function route(name, mod, view) {
  ROUTES[name] = { mod, view };
}
function render() {
  const el = document.getElementById("app");
  let html;
  syncRoles();
  // Entrance motion only when the screen or the modal actually changes, never on in-place re-renders.
  const rk = UI.route + "|" + (UI.p.id || "");
  const enter = UI._rk !== rk;
  UI._rk = rk;
  const menter = UI.modal && UI._sig !== UI.route + "|" + UI.modal.title;
  const pub = [
    "login",
    "register",
    "invite",
    "verify",
    "pending",
    "forgot",
    "lms",
    "mfa",
  ];
  if (!S.session) {
    html = (PUB[UI.route] || PUB.login)();
  } else {
    const a = asg();
    tick();
    if (!asgUsable(a)) {
      // Personal records stay available while a role or one context is blocked (not when the whole account is).
      html =
        UI.route === "privacy" && acctActive(a.pid)
          ? PUB.ownRecords()
          : PUB.pending();
    } else if (
      !a.onb.agreement ||
      !a.onb.consents ||
      !a.onb.profile ||
      (!a.onb.compass && roleBase(a.role) === "P")
    ) {
      html = ONB();
    } else {
      const R = ROUTES[UI.route] || ROUTES.home;
      let inner;
      const xo = ctxObj();
      const pg = reaccept();
      if (xo) {
        audit(
          "Access denied",
          UI.route + " " + xo.id,
          "Object belongs to " +
            ctxName(xo.ctx) +
            "; active context is " +
            ctxName(ctxId()),
          "denied",
        );
        inner = ctxGateView(xo);
      } else if (pg && !RIGHTS_ROUTES.includes(UI.route)) {
        inner = policyGate(pg);
      } else if (
        R.mod &&
        R.mod !== "any" &&
        !(can(R.mod) || (R.tech && lvl(R.mod).match(/[TM]/)))
      ) {
        audit(
          "Access denied",
          UI.route,
          "Route guard: " + LV[lvl(R.mod)],
          "denied",
        );
        inner = deniedView(R.mod);
      } else {
        try {
          inner = R.view();
        } catch (e) {
          console.error(e);
          inner = banner(
            "err",
            "Something went wrong on this screen",
            h(e.message),
          );
        }
      }
      html = `<div class="ph"><a href="#main" class="skip" data-a="skipMain">Skip to content</a><div class="app${UI.compact ? " is-compact" : ""}${UI.drawer ? " is-drawer" : ""}" data-route="${h(UI.route)}">${sidebar()}${UI.drawer ? '<div class="scrim" data-a="drawerClose" aria-hidden="true"></div>' : ""}<div class="main">${topbar()}<main class="content${enter ? " enter" : ""}" id="main" tabindex="-1">${inner}</main>${bottomnav()}</div></div></div>`;
    }
  }
  if (UI.modal)
    html += `<div class="mback${menter ? " enter" : ""}" data-a="mback"><div class="modal ${UI.modal.wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="mt"><div class="row" style="justify-content:space-between"><h2 class="h2" id="mt">${UI.modal.title}</h2><button class="iconbtn" type="button" data-a="closeM" aria-label="Close">${ic("x")}</button></div>${typeof UI.modal.body === "function" ? UI.modal.body() : UI.modal.body}</div></div>`;
  if (UI.toast)
    html += `<div class="toast" role="${UI.toast.k === "err" ? "alert" : "status"}"><div class="banner b-${UI.toast.k === "err" ? "err" : UI.toast.k === "warn" ? "warn" : "ok"}">${ic(UI.toast.k === "ok" ? "check" : "alert")}<div style="flex:1"><p>${h(UI.toast.t)}</p></div><button class="iconbtn" style="width:28px;height:28px;margin:-4px -6px 0 0" type="button" data-a="toastX" aria-label="Dismiss">${ic("x", 16)}</button></div></div>`;
  if (UI.busy)
    html += `<div class="busy" role="status" aria-live="polite"><div class="busy-box"><span class="spin"></span><b>${h(UI.busy)}</b></div></div>`;
  snapForms();
  const sig = UI.route + "|" + (UI.modal ? UI.modal.title : "");
  const fm = UI.modal && UI._sig !== sig;
  UI._sig = sig;
  UI._cleared = new Set();
  el.innerHTML = `<div class="ph" style="min-height:100vh">${html}</div>`;
  document.body.style.overflow = UI.modal ? "hidden" : "";
  el.querySelectorAll(".tabs").forEach((t) => {
    const on = t.querySelector(".tab.on");
    if (on && on.offsetLeft - t.offsetLeft + on.offsetWidth > t.clientWidth)
      t.scrollLeft = on.offsetLeft - t.offsetLeft - 16;
  });
  if (fm) {
    const f =
      el.querySelector(
        ".modal form input:not([type=hidden]):not([readonly]):not([type=checkbox]),.modal form select,.modal form textarea",
      ) || el.querySelector(".modal .btn");
    if (f) f.focus();
  }
  AFTER.forEach((fn) => {
    try {
      fn(el);
    } catch (e) {
      console.error(e);
    }
  });
}
// Post-render hooks (scroll positions, focus) registered by view modules.
const AFTER = [];
function snapForms() {
  const el = document.getElementById("app");
  if (!el) return;
  const sig = UI.route + "|" + (UI.modal ? UI.modal.title : "");
  if (UI._sig !== sig) return;
  el.querySelectorAll("form[data-f]").forEach((f) => {
    const n = f.dataset.f;
    if (UI._cleared && UI._cleared.has(n)) return;
    const d = { ...(UI.form[n] || {}) };
    f.querySelectorAll("input,select,textarea").forEach((i) => {
      if (
        !i.name ||
        i.type === "password" ||
        i.type === "file" ||
        i.type === "hidden"
      )
        return;
      if (i.type === "checkbox") {
        if (f.querySelectorAll(`[name="${i.name}"]`).length === 1)
          d[i.name] = i.checked ? "yes" : "";
      } else if (i.type === "radio") {
        if (i.checked) d[i.name] = i.value;
      } else d[i.name] = i.value;
    });
    UI.form[n] = d;
  });
}
function busy(t, fn, ms = 700) {
  UI.busy = t;
  render();
  setTimeout(() => {
    UI.busy = null;
    fn();
  }, ms);
}
// ---- events
const A = {},
  F = {};
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el) return;
  const a = el.dataset.a;
  if (a === "mback" && e.target !== el) return;
  if (el.tagName === "A" || el.tagName === "BUTTON") e.preventDefault();
  if (A[a]) A[a](el.dataset, el, e);
});
document.addEventListener("submit", (e) => {
  const f = e.target;
  if (!f.dataset.f) return;
  e.preventDefault();
  const d = {};
  new FormData(f).forEach((v, k) => {
    if (d[k] != null) {
      d[k] = [].concat(d[k], v);
    } else d[k] = v;
  });
  const sb = e.submitter;
  if (sb && sb.name) d[sb.name] = sb.value;
  if (F[f.dataset.f]) F[f.dataset.f](d, f);
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-ch]");
  if (!el) return;
  if (A[el.dataset.ch]) A[el.dataset.ch](el.dataset, el);
});
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    UI.modal &&
    !(e.target.classList && e.target.classList.contains("msel-q"))
  )
    closeM();
  else if (e.key === "Escape" && !UI.modal && UI.drawer) A.drawerClose();
  else if (e.key === "Escape" && !UI.modal && UI.panel) closePanel();
  else if (e.key === "Tab" && UI.drawer && !UI.modal) {
    const f = [
      ...document.querySelectorAll("#side-nav a, #side-nav button"),
    ].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && (i === -1 || i === f.length - 1)) {
      e.preventDefault();
      f[0].focus();
    }
  }
});
// ---- shell: drawer (phones and tablets), compact sidebar (desktop, remembered), theme (remembered per viewer)
A.drawerToggle = () => (UI.drawer ? A.drawerClose() : A.drawerOpen());
A.drawerOpen = () => {
  UI.drawer = true;
  render();
  setTimeout(
    () =>
      (
        document.querySelector("#side-nav .nav.on") ||
        document.querySelector("#side-nav .nav")
      )?.focus(),
    0,
  );
};
A.drawerClose = () => {
  UI.drawer = false;
  render();
  setTimeout(() => document.querySelector(".menubtn")?.focus(), 0);
};
A.sideCompact = () => {
  UI.compact = !UI.compact;
  try {
    localStorage.setItem("phx-compact", UI.compact ? "1" : "");
  } catch (e) {}
  render();
};
A.skipMain = () => document.getElementById("main")?.focus();
const applyTheme = () => {
  const t = UI.theme || "light";
  if (t === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", t);
};
A.setTheme = (d) => {
  UI.theme = d.v;
  try {
    localStorage.setItem("phx-theme", d.v);
  } catch (e) {}
  applyTheme();
  render();
};
try {
  UI.compact = false; // the sidebar is always full width on desktop
  UI.theme = localStorage.getItem("phx-theme") || "light";
} catch (e) {
  UI.theme = "light";
}
applyTheme();
// ---- colour preferences (Profile → Settings), remembered per viewer like the theme.
// Every choice comes from the approved PHOENIX user palette (no free colour picker). "" keeps the default
// Canopy & Ember colour. phoenix.css maps each --pal-* value onto the semantic tokens, so every screen follows.
// Text and state colours (hover, text on light surfaces, focus ring) are derived from the chosen colour only
// as far as WCAG 2.2 AA contrast requires.
const PAL = [
  {
    k: "bg",
    label: "Background",
    help: "Page and section backgrounds behind cards and panels. Applies in the Light theme; the Dark theme keeps its dark surfaces for readability.",
    def: "#f2f5f3",
    opts: [["#F9F3EF", "Warm white"], ["#F9EFD6", "Cream"], ["#E7ECE4", "Sage mist"], ["#E1E9E7", "Sea mist"], ["#E4E8EC", "Cloud grey"]],
  },
  {
    k: "btn",
    label: "Buttons",
    help: "Primary buttons, the outline of secondary buttons, text buttons, on/off switches, option buttons and the current page in lists.",
    def: "#1f6450",
    opts: [["#999A8D", "Stone"], ["#88838A", "Heather"], ["#838F7D", "Sage"], ["#747C79", "Slate"], ["#798C8E", "Steel teal"]],
  },
  {
    k: "banner",
    label: "Banner",
    help: "The brand banner at the top of the menu, the sign-in panel, your profile badge, and dark message strips such as toasts and tooltips.",
    def: "#0f2e25",
    opts: [["#353C35", "Charcoal"], ["#375357", "Deep teal"], ["#324F24", "Forest"], ["#395B51", "Pine"], ["#2E5258", "Petrol"]],
  },
  {
    k: "hl",
    label: "Highlights",
    help: "Active menu marker, counts and badges, section labels, the current step and the keyboard focus ring.",
    def: "#ea5a2a",
    opts: [["#F79F30", "Amber"]],
  },
];
const palRGB = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
const palMix = (a, b, t) => {
  const B2 = palRGB(b);
  return "#" + palRGB(a).map((v, i) => Math.round(v + (B2[i] - v) * t).toString(16).padStart(2, "0")).join("");
};
const palLum = (x) => {
  const [r, g, b] = palRGB(x).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const palCR = (a, b) => {
  const x = palLum(a),
    y = palLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// The colour itself, moved toward `to` in 5% steps only until it reaches `min` contrast on every surface in `on`.
const palInk = (c, on, min, to) => {
  for (let i = 0; i <= 20; i++) {
    const m = palMix(c, to, i / 20);
    if (on.every((s) => palCR(m, s) >= min)) return m;
  }
  return to;
};
// Text on a filled colour: the interface ink when it passes AA, otherwise whichever of black or white reads better.
const palOn = (c) => {
  const w = palCR(c, "#ffffff"),
    d = palCR(c, "#141b17");
  if (Math.max(w, d) >= 4.5) return w >= d ? "#ffffff" : "#141b17";
  return palCR(c, "#000000") > w ? "#000000" : "#ffffff";
};
// ---- text colours (Profile → Settings → Text): Primary, Secondary and Muted text, set separately for the
// Light ("l") and Dark ("d") themes. Separate from the four area colours above, which they never change.
// Options are the interface's own neutrals plus the palette swatches that read as text in that theme: the dark
// Banner colours on light surfaces, the light Background colours on dark surfaces. A colour is offered only
// where it reaches AA (4.5:1) on every surface that text sits on in that theme.
const TX_ROLES = [
  { r: "t1", label: "Primary text", help: "Headings, body copy, form values and table content.", def: { l: "#141b17", d: "#e6ede9" } },
  { r: "t2", label: "Secondary text", help: "Descriptions, supporting copy and labels beside values.", def: { l: "#4c5953", d: "#a9b7b0" } },
  { r: "t3", label: "Muted text", help: "Captions, timestamps, metadata and hints.", def: { l: "#5f6d66", d: "#879690" } },
];
const TX_NEUTRAL = {
  l: [["#141b17", "Ink"], ["#36423c", "Graphite"], ["#4c5953", "Slate grey"], ["#5f6d66", "Stone grey"]],
  d: [["#e6ede9", "Mist white"], ["#a9b7b0", "Mist grey"], ["#879690", "Fog grey"]],
};
const TX_OPTS = {
  l: [...TX_NEUTRAL.l, ...PAL.find((x) => x.k === "banner").opts],
  d: [...TX_NEUTRAL.d, ...PAL.find((x) => x.k === "bg").opts],
};
const TX_THEME = { l: "Light", d: "Dark" };
// Surfaces text sits on: page background (the chosen one in Light), cards, panels, raised and overlay surfaces.
const txSurfaces = (t, p = UI.pal) => (t === "l" ? ["#ffffff", "#f8faf9", p.bg || "#f2f5f3"] : ["#0c1210", "#121a17", "#151e1a", "#18221e", "#1d2924"]);
const txCR = (t, c, p = UI.pal) => Math.min(...txSurfaces(t, p).map((s) => palCR(c, s)));
const txOk = (t, c, p = UI.pal) => TX_OPTS[t].some(([x]) => x === c) && txCR(t, c, p) >= 4.5;
// Automatic: the design's own colour for the role, or — when the chosen background pushes it below AA — the
// nearest neutral that still passes (the passing one with the least contrast, so the hierarchy is kept).
const txAuto = (t, R, p = UI.pal) => {
  if (txCR(t, R.def[t], p) >= 4.5) return R.def[t];
  const ok = TX_NEUTRAL[t].filter(([c]) => txCR(t, c, p) >= 4.5).sort((a, b) => txCR(t, a[0], p) - txCR(t, b[0], p));
  return ok.length ? ok[0][0] : TX_NEUTRAL[t][0][0];
};
const txEff = (t, R, p = UI.pal) => p[R.r + "-" + t] || txAuto(t, R, p);
// Suggested set for a theme, matched to the chosen area colours: Light — ink headings, Banner-tinted secondary
// text; Dark — Background-tinted primary text. Each falls back to Automatic when it would not pass.
const txSuggest = (t, p = UI.pal) => {
  const pick = (c, R) => (c && txOk(t, c, p) ? c : txAuto(t, R, p));
  const [R1, R2, R3] = TX_ROLES;
  return t === "l"
    ? { t1: pick("#141b17", R1), t2: pick(p.banner, R2), t3: txAuto(t, R3, p) }
    : { t1: pick(p.bg, R1), t2: txAuto(t, R2, p), t3: txAuto(t, R3, p) };
};
// Drops any text choice that no longer passes (for example after a new background); returns what was reset.
const txClean = () => {
  const out = [];
  TX_ROLES.forEach((R) =>
    ["l", "d"].forEach((t) => {
      const k = R.r + "-" + t;
      if (UI.pal[k] && !txOk(t, UI.pal[k])) {
        delete UI.pal[k];
        out.push(R.label + " (" + TX_THEME[t] + " theme)");
      }
    }),
  );
  return out;
};
const TX_VARS = TX_ROLES.flatMap((R) => [R.r + "-l", R.r + "-d"]);
const PAL_VARS = ["bg", "btn", "on-btn", "btn-hover", "btn-press", "btn-ink-l", "btn-ink-d", "btn-soft-l", "btn-soft-d", "banner", "on-banner", "on-banner-2", "banner-mark", "hl", "on-hl", "hl-soft-l", "hl-soft-d", "hl-ink-l", "hl-ink-d", "hl-focus-l", "hl-focus-d", ...TX_VARS];
const applyPalette = () => {
  const p = UI.pal || {},
    v = {};
  const light = p.bg || "#f2f5f3"; // the darkest light-theme surface text has to sit on
  const darkS = "#1d2924"; // the lightest dark-theme surface
  if (p.bg) v.bg = p.bg;
  if (p.btn) {
    const on = palOn(p.btn),
      away = on === "#ffffff" ? "#000000" : "#ffffff"; // hover and press move away from the text colour
    const softL = palMix(p.btn, "#ffffff", 0.84),
      softD = palMix(p.btn, "#121a17", 0.78);
    Object.assign(v, {
      btn: p.btn,
      "on-btn": on,
      "btn-hover": palMix(p.btn, away, 0.14),
      "btn-press": palMix(p.btn, away, 0.26),
      "btn-soft-l": softL,
      "btn-soft-d": softD,
      "btn-ink-l": palInk(p.btn, ["#ffffff", light, softL], 4.5, "#000000"),
      "btn-ink-d": palInk(p.btn, [darkS, softD], 4.5, "#ffffff"),
    });
  }
  if (p.banner) {
    const on = palCR(p.banner, "#e3efe9") >= 4.5 ? "#e3efe9" : "#ffffff";
    let on2 = on;
    for (let i = 7; i >= 0; i--) {
      const m = palMix(on, p.banner, i / 20);
      if (palCR(m, p.banner) >= 4.5) {
        on2 = m;
        break;
      }
    }
    Object.assign(v, { banner: p.banner, "on-banner": on, "on-banner-2": on2, "banner-mark": palMix(p.banner, "#ffffff", 0.12) });
  }
  if (p.hl) {
    const softL = palMix(p.hl, "#ffffff", 0.86),
      softD = palMix(p.hl, "#121a17", 0.84);
    Object.assign(v, {
      hl: p.hl,
      "on-hl": palOn(p.hl),
      "hl-soft-l": softL,
      "hl-soft-d": softD,
      "hl-ink-l": palInk(p.hl, ["#ffffff", light, softL], 4.5, "#000000"),
      "hl-ink-d": palInk(p.hl, [darkS, softD], 4.5, "#ffffff"),
      "hl-focus-l": palInk(p.hl, ["#ffffff", light], 3, "#000000"),
      "hl-focus-d": palInk(p.hl, [darkS], 3, "#ffffff"),
    });
  }
  // text: only written when it differs from the design default, so an untouched profile changes nothing
  ["l", "d"].forEach((t) =>
    TX_ROLES.forEach((R) => {
      const c = txEff(t, R, p);
      if (c !== R.def[t]) v[R.r + "-" + t] = c;
    }),
  );
  const st = document.documentElement.style;
  PAL_VARS.forEach((k) => (v[k] ? st.setProperty("--pal-" + k, v[k]) : st.removeProperty("--pal-" + k)));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.banner || "#0f2e25");
};
const palSave = () => {
  try {
    localStorage.setItem("phx-palette", JSON.stringify(UI.pal));
  } catch (e) {}
};
// Called by the swatch radios (data-ch). Anything outside the approved palette is ignored.
A.setPal = (d) => {
  const p = PAL.find((x) => x.k === d.k);
  if (!p || (d.v && !p.opts.some(([c]) => c === d.v))) return;
  if (d.v) UI.pal[d.k] = d.v;
  else delete UI.pal[d.k];
  // a new background can push a chosen text colour below AA: that text goes back to Automatic, and we say so
  const dropped = d.k === "bg" ? txClean() : [];
  palSave();
  applyPalette();
  if (dropped.length) {
    toast(dropped.join(", ") + " set back to Automatic: the chosen colour is below AA contrast on the new background.", "warn");
    render();
    setTimeout(() => document.querySelector(`input[name="pal-${d.k}"][value="${d.v || ""}"]`)?.focus(), 0);
    return;
  }
  // the Text section's samples and ratios depend on the background, so refresh them (focus kept on the swatch)
  if (d.k === "bg" && document.querySelector(".tx-set")) {
    render();
    setTimeout(() => document.querySelector(`input[name="pal-${d.k}"][value="${d.v || ""}"]`)?.focus(), 0);
    return;
  }
  // update the readout in place so keyboard focus stays on the swatch
  const out = document.getElementById("pal-cur-" + d.k);
  if (out) out.textContent = d.v ? (p.opts.find(([c]) => c === d.v) || [])[1] + " · " + d.v : "Default";
  const rs = document.getElementById("pal-reset");
  if (rs) rs.disabled = !Object.keys(UI.pal).length;
};
A.palReset = () => {
  UI.pal = {};
  palSave();
  applyPalette();
  toast("Colours reset to the PHOENIX defaults.");
  render();
  setTimeout(() => document.querySelector('.pal-set input[type="radio"]')?.focus(), 0);
};
// Text radios (data-ch): k is "<role>-<theme>", e.g. "t2-d". Only listed colours that pass AA are accepted.
A.setTx = (d) => {
  const [r, t] = String(d.k).split("-");
  if (!TX_ROLES.some((R) => R.r === r) || !TX_OPTS[t]) return;
  if (d.v) {
    if (!txOk(t, d.v)) return;
    UI.pal[d.k] = d.v;
  } else delete UI.pal[d.k];
  palSave();
  applyPalette();
  render();
  setTimeout(() => document.querySelector(`input[name="pal-${d.k}"][value="${d.v || ""}"]`)?.focus(), 0);
};
// Which theme's text colours the Text section is editing (not saved; opens on the theme in use).
A.txTheme = (d) => {
  UI.palTxT = d.v === "d" ? "d" : "l";
  render();
  setTimeout(() => document.querySelector(`.tx-seg button[data-v="${UI.palTxT}"]`)?.focus(), 0);
};
// Apply the suggested set for one theme. A suggestion equal to Automatic is stored as Automatic so it keeps adapting.
A.txSuggest = (d) => {
  const t = d.t === "d" ? "d" : "l",
    s = txSuggest(t);
  TX_ROLES.forEach((R) => {
    const k = R.r + "-" + t;
    if (s[R.r] === txAuto(t, R)) delete UI.pal[k];
    else UI.pal[k] = s[R.r];
  });
  palSave();
  applyPalette();
  toast("Suggested text colours applied for the " + TX_THEME[t] + " theme.");
  render();
  setTimeout(() => document.querySelector(".tx-suggest")?.focus(), 0);
};
UI.pal = {};
try {
  const s = JSON.parse(localStorage.getItem("phx-palette") || "{}") || {};
  PAL.forEach((p) => {
    if (p.opts.some(([c]) => c === s[p.k])) UI.pal[p.k] = s[p.k];
  });
  TX_VARS.forEach((k) => {
    if (typeof s[k] === "string") UI.pal[k] = s[k];
  });
  txClean();
} catch (e) {}
applyPalette();
A.go = (d) => {
  const p = { ...d };
  delete p.a;
  delete p.r;
  go(d.r, p);
};
A.tab = (d) => {
  UI.tab[d.k] = d.v;
  if (UI.snav && UI.snav[d.k]) UI.snav[d.k].mobile = false; // choosing a section folds the phone panel
  delete UI.p.tab;
  render();
};
A.closeM = closeM;
A.mback = closeM;
// Posting in a review conversation keeps any open dialog open, so the new message shows in place.
F.cv = (d) => {
  const c = CONVO[d.k];
  const o = c && c.get(d.id);
  const pm = o && c.post(o);
  if (!pm) return render();
  if (
    !validate("cv", d, {
      text: [
        ["req", "Write a message first."],
        ["min", 2],
      ],
    })
  )
    return render();
  convoAdd(o, pm.kind, d.text.trim());
  c.notify(o, pm.kind);
  audit(
    pm.kind === "reply"
      ? "Clarification reply posted"
      : "Review comment posted",
    o.id,
    d.text.trim(),
  );
  clearF("cv");
  toast("Message posted.");
  ok();
};
// Confirmation step for destructive or hard-to-reverse actions. The confirmed action still passes the guard layer.
const CB = (label, act, data, msg, cls = "btn-s btn-sm", yes) =>
  B(
    label,
    "confirmAct",
    { ...data, act, msg, yes: yes || String(label).replace(/<[^>]+>/g, "") },
    cls,
  );
A.confirmAct = (d) => {
  const { act, msg, yes, a, ...rest } = d;
  // a row menu left open would re-render on the dialog's first mousedown and swallow the click
  UI.dvMenu = null;
  modal(
    "Please confirm",
    `<p class="muted">${h(msg)}</p><div class="actions">${B("Cancel", "closeM")}${B(h(yes), "confirmYes", { ...rest, act }, "btn-d btn-sm")}</div>`,
  );
};
A.confirmYes = (d) => {
  const { act, a, ...rest } = d;
  UI.modal = null;
  if (A[act]) A[act](rest);
};
A.toastX = () => {
  UI.toast = null;
  snapForms();
  render();
};
document.addEventListener("change", (e) => {
  const i = e.target;
  if (i.type === "file") {
    const l = i.closest(".field,.dz,label,form");
    const t = l && l.querySelector(".fname");
    if (t)
      t.textContent = i.files[0]
        ? i.files[0].name +
          " · " +
          (i.files[0].size / 1048576).toFixed(2) +
          " MB"
        : "No file chosen";
  }
});
const resetUI = () => {
  UI.tab = {};
  UI.form = {};
  UI.err = {};
  UI.q = {};
  UI.p = {};
  UI.modal = null;
  UI.chat = {};
  UI.panel = null;
};
A.logout = () => {
  audit("Signed out", "session", "");
  S.session = null;
  save();
  resetUI();
  UI.route = "login";
  render();
};
/// BF-01: the switcher lists every role assignment with its organisation or programme context. Only Active
// assignments can be chosen for work; pending, expired, suspended or declined ones are shown with their state.
function roleChoices(pid = myId()) {
  return S.assign.filter((x) => x.pid === pid);
}
// JF-10 / BF-29: three separate states decide whether a role can be used for work.
//   1. Account (global identity): Active or Deactivated. Only the Platform Administrator changes it.
//   2. Membership in one context: suspended or not. The Organization Admin of that context changes it; it never
//      touches the person's other contexts, their account or their personal records.
//   3. Role assignment: Active, Deactivated, Pending role approval, … (one role in one context).
// Lifting a suspension leaves each role's own state exactly as it was.
const ctxSusp = (pid, ctx) =>
  (S.membership || []).find(
    (m) => m.pid === pid && m.ctx === ctx && m.state === "Suspended" && !m.ended,
  ) || null;
const acctActive = (pid) => {
  const p = S.people.find((x) => x.id === pid);
  return !!p && (p.status || "Active") === "Active";
};
const asgUsable = (x) =>
  !!x &&
  x.status === "Active" &&
  acctActive(x.pid) &&
  !ctxSusp(x.pid, x.ctx) &&
  (S.contexts.find((c) => c.id === x.ctx) || {}).status !== "Suspended";
// What a person can see about one role: the most important reason it cannot be used, otherwise its own status.
const asgState = (x) =>
  !x
    ? "—"
    : !acctActive(x.pid)
      ? "Account deactivated"
      : ctxSusp(x.pid, x.ctx)
        ? "Suspended in this organization"
        : (S.contexts.find((c) => c.id === x.ctx) || {}).status === "Suspended"
          ? "Context suspended"
          : x.status;
// A form holds unsaved input when any of its text fields has content.
const unsavedForms = () =>
  Object.entries(UI.form || {})
    .filter(
      ([k, v]) =>
        !["login", "cv"].includes(k) &&
        v &&
        Object.values(v).some((x) => String(x || "").trim() && x !== "yes"),
    )
    .map(([k]) => k);
function switcherBody(then) {
  const cur = S.session.aid;
  const list = roleChoices();
  const byCtx = [...new Set(list.map((x) => x.ctx))];
  const prim = primaryAsg().id;
  const inv = myTenantInvites(true).length;
  return `<p class="muted">Choose the tenant and role to work in. Your dashboard, menu, requests, counts and notifications are rebuilt for that choice; nothing from one tenant is carried into another. Switching never changes your primary organization.</p>${unsavedForms().length ? banner("warn", "You have unsaved changes", "Switching discards text you have not saved. Save it first if you want to keep it.") : ""}${inv ? banner("info", inv + " tenant invitation" + (inv > 1 ? "s" : "") + " waiting", L("Review invitations", "myinvites")) : ""}<div class="col" style="gap:14px">${byCtx
    .map(
      (c) =>
        `<section class="col" style="gap:6px"><span class="lbl">${ic("building", 14)} ${h(ctxName(c))}</span>${list
          .filter((x) => x.ctx === c)
          .map((x) => {
            const usable = asgUsable(x);
            const isCur = x.id === cur;
            return `<button class="demo-acc${usable ? "" : " is-off"}" type="button" ${usable && !isCur ? `data-a="doSwitch" data-id="${x.id}"${then ? ` data-then="${h(then)}"` : ""}` : 'disabled aria-disabled="true"'}><span class="tile t-soft">${ic("user", 18)}</span><span class="col" style="flex:1"><b>${h(roleName(x.role, x.ctx))}</b>${x.bundles.length || !usable ? `<span class="cap">${[x.bundles.length ? "Bundles: " + h(x.bundles.join(", ")) : "", usable ? "" : ctxSusp(x.pid, x.ctx) ? "Your access to this organization is suspended; your other organizations are not affected" : "Not available for work until it is active"].filter(Boolean).join(" · ")}</span>` : ""}</span>${x.id === prim ? pill("Primary", "p-navy") : ""}${isCur ? pill("Current", "p-teal") : pill(asgState(x))}</button>`;
          })
          .join("")}</section>`,
    )
    .join("")}</div>`;
}
A.switcher = () => {
  if (roleChoices().length < 2 && !myTenantInvites(true).length) {
    toast("You hold one role in one tenant.", "warn");
    render();
    return;
  }
  UI.panel = null;
  modal("Switch tenant or role", switcherBody());
};
// Merge two copies of the sponsor project discussions: the incoming copy leads; messages either copy has are kept
// (by id), a question answered in either stays answered, and a closed discussion stays closed.
function spSyncMerge(loc, inc) {
  const byL = Object.fromEntries(loc.map((c) => [c.id, c]));
  const out = inc.map((c) => {
    const l = byL[c.id];
    if (!l) return c;
    // matched on id and time, so two messages that were given the same id in different tabs are both kept
    const key = (m) => m.id + "|" + m.at;
    const ids = new Set((c.msgs || []).map(key));
    const lm = Object.fromEntries((l.msgs || []).map((m) => [key(m), m]));
    const extra = (l.msgs || []).filter((m) => !ids.has(key(m)));
    let msgs = (c.msgs || []).map((m) => (lm[key(m)] && lm[key(m)].ans && !m.ans ? { ...m, ans: true } : m));
    if (extra.length) msgs = [...msgs, ...extra].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const pids = new Set((c.members || []).map((m) => m.pid));
    const members = [...(c.members || []), ...(l.members || []).filter((m) => !pids.has(m.pid))];
    const closed = c.state !== "Active" || l.state !== "Active";
    return { ...c, msgs, members, ...(closed && c.state === "Active" ? { state: l.state, closedAt: l.closedAt } : {}) };
  });
  loc.forEach((l) => {
    if (!out.some((c) => c.id === l.id)) out.push(l);
  });
  return out;
}
// Read marks: the later mark per person and conversation.
function spSyncReads(loc, inc) {
  const out = JSON.parse(JSON.stringify(inc));
  Object.entries(loc).forEach(([pid, m]) => {
    out[pid] = out[pid] || {};
    Object.entries(m || {}).forEach(([id, at]) => {
      if ((out[pid][id] || "") < at) out[pid][id] = at;
    });
  });
  return out;
}
// A policy published in another tab reaches this one straight away.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY || !e.newValue || !S || !S.session) return;
  try {
    const n = JSON.parse(e.newValue);
    // ids come from a shared counter (uid): move this tab's counter past the other tab's, so the two never hand out
    // the same id for different records
    if (n && n.seq > S.seq) S.seq = n.seq;
    if (
      n &&
      n.agreements &&
      JSON.stringify(n.agreements) !== JSON.stringify(S.agreements)
    ) {
      S.agreements = n.agreements;
      render();
    }
    // Sponsor project discussions (S.spchats) and read marks: a message sent in another tab (the Sponsor's Chat room
    // or a member's Messages) shows here straight away. What is being typed keeps its text and focus.
    // Every tab saves the whole state, so a tab holding an older copy can overwrite a newer message. Merging (never
    // replacing) and writing the merged copy back keeps every message, whichever tab saved last.
    const sp = JSON.stringify(n && n.spchats);
    if (n && n.spchats && sp !== JSON.stringify(S.spchats)) {
      const merged = spSyncMerge(S.spchats || [], n.spchats);
      S.spchats = merged;
      S.chatRead = spSyncReads(S.chatRead || {}, n.chatRead || {});
      // the other tab's notices, plus this tab's discussion notices it did not have, so neither save drops them
      if (Array.isArray(n.notifs)) {
        const ids = new Set(n.notifs.map((x) => x.id));
        const chatN = (x) => x.r === "spchat" || (x.p && x.p.k === "spchats");
        S.notifs = [...S.notifs.filter((x) => !ids.has(x.id) && chatN(x)), ...n.notifs];
      }
      if (JSON.stringify(merged) !== sp) save();
      const a = document.activeElement;
      const f = a && a.form && a.form.dataset && a.form.dataset.f;
      const fn = f && a.name;
      const val = f && a.value;
      render();
      if (fn) {
        const el = document.querySelector('form[data-f="' + f + '"] [name="' + fn + '"]');
        if (el) {
          el.value = val;
          el.focus();
        }
      }
    }
  } catch (x) {}
});
// Re-evaluate the chosen assignment, close dialogs, drop cached screen state and open My PHOENIX (or the item the
// person asked for, which is checked again under the new context by the route guard and the object's own checks).
A.doSwitch = (d) => {
  const x = S.assign.find((a) => a.id === d.id && a.pid === myId());
  if (!asgUsable(x)) {
    audit("Context switch refused", "session", d.id, "denied");
    toast("That role is not active, so it cannot be used for work.", "err");
    return render();
  }
  const from = asg();
  const then = d.then ? JSON.parse(d.then) : null;
  resetUI();
  UI.drawer = false;
  S.session.aid = x.id;
  me().lastAid = x.id;
  audit(
    "Role/context switched",
    "session",
    asgLabel(from) + " → " + asgLabel(x),
  );
  save();
  if (then) {
    go(then.r, then.p || {});
    toast("Now working as " + asgLabel(x) + ".");
  } else {
    go("home");
    toast("Now working as " + asgLabel(x) + ".");
  }
};
A.moreNav = () =>
  modal(
    "Menu",
    `<div class="col" style="gap:4px">${navItems()
      .filter(
        (x, i, a) =>
          a.findIndex((y) => y[0].split(":")[0] === x[0].split(":")[0]) === i,
      )
      .slice(4)
      .map(([r, l, i]) => {
        const [rt, tb] = r.split(":");
        return `<a href="#" class="nav" data-a="go" data-r="${rt}"${tb ? ` data-tab="${tb}"` : ""}>${ic(i)}<span>${h(l)}</span></a>`;
      })
      .join(
        "",
      )}${can("ai") ? `<a href="#" class="nav" data-a="go" data-r="ask">${ic("sparkle")}<span>Ask PHOENIX</span></a>` : ""}${role() !== "T" ? `<a href="#" class="nav" data-a="go" data-r="privacy">${ic("shield")}<span>My records & consent</span></a>` : ""}<a href="#" class="nav out" data-a="logout">${ic("logout")}<span>Log out</span></a></div>`,
  );
// A notice for another role or context never opens protected content under the current one. It names its context
// and asks for an explicit, safe switch first (BF-01 example: "Switch to Excelsior as Mentor?").
A.read = (d) => {
  const n = S.notifs.find((x) => x.id === d.id);
  if (!n) return;
  n.read = true;
  save();
  if (notifHere(n)) return go(n.r, n.p);
  const x = notifAsg(n);
  UI.panel = null;
  if (!asgUsable(x)) {
    audit(
      "Cross-context notice blocked",
      n.id,
      asgLabel(x) + " is " + (x ? x.status : "missing"),
      "denied",
    );
    return modal(
      "This notice cannot be opened",
      `${banner("warn", "The role it belongs to is not active", `This notice is for your <b>${h(asgLabel(x) || "earlier")}</b> role${x ? ", which is " + h(x.status).toLowerCase() : ""}. Its content stays protected until that role is active again.`)}<div class="actions">${B("Close", "closeM")}${B("Help & support", "go", { r: "help" }, "btn-p btn-sm")}</div>`,
    );
  }
  audit(
    "Cross-context notice opened",
    n.id,
    "switch offered to " + asgLabel(x),
  );
  modal(
    `Switch to ${h(ctxShort(x.ctx))} as ${h(roleName(x.role, x.ctx))}?`,
    `<p class="muted">This notice belongs to your <b>${h(roleName(x.role, x.ctx))}</b> role in <b>${h(ctxName(x.ctx))}</b>. You are working as <b>${h(asgLabel(asg()))}</b>, so it is not opened here.</p><div class="notice-q">${ic("bell", 16)}<span>${h(n.t)}</span></div><p class="cap">After the switch, your menu, requests and counts change to that context, and the item opens with that role's permissions.</p><div class="actions">${B("Stay here", "closeM")}${B(`Switch to ${h(ctxShort(x.ctx))} as ${h(roleName(x.role, x.ctx))} and open`, "doSwitch", { id: x.id, then: JSON.stringify({ r: n.r, p: n.p }) }, "btn-p btn-sm")}</div>`,
  );
};
A.resetDemo = () =>
  modal(
    "Reset local data?",
    '<p class="muted">All changes made in this browser are discarded and the sample data is restored.</p><div class="actions">' +
      B("Cancel", "closeM") +
      B("Reset", "doReset", {}, "btn-d btn-sm") +
      "</div>",
  );
A.doReset = () => {
  try {
    localStorage.removeItem(KEY);
  } catch (e) {}
  S = freshData();
  migrate();
  UI.form = {};
  UI.err = {};
  UI.tab = {};
  UI.chat = {};
  save();
  go("login");
  toast("Demo data reset.");
};
// Seed plus the derived records that boot needs (project sections, migrations).
function freshData() {
  const d = seed();
  d.projects.forEach((p) => {
    if (!p.sections && p.status !== "Draft") {
      const dr = draftSections(p.title, p.desc || p.title + ".", p.type);
      p.desc = p.desc || dr[0];
      p.sections = SECTIONS.map((x, i) => ({
        text: dr[i],
        ai: true,
        st: i % 3 === 1 ? "Edited" : "Accepted",
      }));
    }
  });
  return d;
}

function boot() {
  try {
    S = JSON.parse(localStorage.getItem(KEY));
  } catch (e) {
    S = null;
  }
  if (!S || S.v !== 6) {
    S = freshData();
    save();
  }
  migrate();
  save();
  if (S.session && !S.assign.find((a) => a.id === S.session.aid))
    S.session = null;
  UI.route = S.session ? "home" : "login";
  // A pack's Request access link (#apply?pack=<id>) opens the Request access form (always for the default organization).
  const ap = /^#apply\?(.*)$/.exec(location.hash);
  if (ap && !S.session) {
    UI.route = "apply";
    UI.p = { pack: new URLSearchParams(ap[1]).get("pack") || "", lock: 1 };
  }
  render();
  // A document Share link (#doc?p=<project>&k=<file>) opens once signed in; until then it waits in the address bar.
  docLinkOpen();
}

// ---------- Nested workspace navigation (Circles, Rope Teams, Action Workspaces) ----------
// Same contract as tabs(): returns { cur, html } and selects through A.tab, so views keep their logic. Sections are
// grouped under expandable parents; on phones the whole panel folds behind one "Sections" toggle.
// opts: { label, groups: [[groupLabel, icon, [ids…]], …], others: [[label, route, params], …] (sibling spaces),
//         icons: { id: icon } (an icon before an item's label; used for top-level items such as Overview) }
UI.snav = UI.snav || {};
function subnav(k, items, def, opts = {}) {
  items = items.filter(Boolean);
  const t = tabs(k, items, def);
  const cur = t.cur;
  const byId = Object.fromEntries(items.map((i) => [i[0], i]));
  const used = new Set();
  const groups = (opts.groups || [])
    .map(([gl, gi, ids]) => [
      gl,
      gi,
      ids.filter((id) => byId[id] && !used.has(id) && used.add(id)),
    ])
    .filter((g) => g[2].length);
  const rest = items.map((i) => i[0]).filter((id) => !used.has(id));
  if (rest.length) groups.push([groups.length ? "More" : "", "more", rest]);
  const st = (UI.snav[k] = UI.snav[k] || {});
  const sid = String(k).replace(/[^\w-]/g, "_");
  const item = (id) => {
    const [, l, c] = byId[id];
    const on = id === cur;
    const ico = (opts.icons || {})[id];
    return `<li><button type="button" class="snav-i${on ? " on" : ""}" data-a="tab" data-k="${h(k)}" data-v="${h(id)}"${on ? ' aria-current="page"' : ""}>${ico ? ic(ico, 16) : ""}<span class="snav-l">${l}</span>${c != null ? `<span class="cnt">${c}</span>` : ""}</button></li>`;
  };
  const list = groups
    .map(([gl, gi, ids], n) => {
      if (!gl)
        return `<ul class="snav-sub" role="list">${ids.map(item).join("")}</ul>`;
      const hasCur = ids.includes(cur);
      const open = st[n] != null ? st[n] : true;
      const gid = `snav-${sid}-${n}`;
      return `<li class="snav-g${hasCur ? " has-cur" : ""}"><button type="button" class="snav-p" data-a="snavGroup" data-k="${h(k)}" data-v="${n}" aria-expanded="${open}" aria-controls="${gid}">${ic(gi, 16)}<span class="snav-l">${h(gl)}</span>${hasCur && !open ? '<span class="snav-dot" aria-hidden="true"></span>' : ""}<span class="snav-chev">${ic("chev", 14)}</span></button><ul class="snav-sub" id="${gid}" role="list"${open ? "" : " hidden"}>${ids.map(item).join("")}</ul></li>`;
    })
    .join("");
  const others = (opts.others || []).length
    ? `<div class="snav-others"><span class="snav-h">${h(opts.othersLabel || "Switch to")}</span><ul role="list">${opts.others.map(([l, r, p]) => `<li>${L(`<span class="snav-l">${l}</span>`, r, p, "snav-o")}</li>`).join("")}</ul></div>`
    : "";
  const open = !!st.mobile;
  const label = opts.label || "Sections";
  return {
    cur,
    html: `<nav class="snav" aria-label="${h(label)}"><button type="button" class="snav-toggle" data-a="snavToggle" data-k="${h(k)}" aria-expanded="${open}" aria-controls="snav-${sid}"><span class="cap">${h(label)}</span><b>${byId[cur] ? byId[cur][1] : ""}</b>${ic("chev", 16)}</button><div class="snav-panel${open ? " open" : ""}" id="snav-${sid}"><ul class="snav-list" role="list">${list}</ul>${others}</div></nav>`,
  };
}
// Lay a section body beside its sub-navigation.
const withSubnav = (t, body) =>
  `<div class="snav-layout">${t.html}<div class="snav-main">${body}</div></div>`;
A.snavGroup = (d) => {
  const st = (UI.snav[d.k] = UI.snav[d.k] || {});
  st[d.v] = !(st[d.v] != null ? st[d.v] : true);
  render();
  document
    .querySelector(`.snav-p[data-k="${CSS.escape(d.k)}"][data-v="${d.v}"]`)
    ?.focus();
};
A.snavToggle = (d) => {
  const st = (UI.snav[d.k] = UI.snav[d.k] || {});
  st.mobile = !st.mobile;
  render();
  document.querySelector(`.snav-toggle[data-k="${CSS.escape(d.k)}"]`)?.focus();
};
// ---------- PHOENIX Data View ----------
// One pattern for every collection: toolbar (search, quick filters, advanced filters, sort, actions), active-filter
// chips, a purpose-built list (or a table where columns earn it), row menus, optional selection with bulk actions,
// pagination with range, page numbers, rows per page and go-to-page, and announced results. View state only —
// it never changes the records it is given.
// o = {
//   label: 'projects' (plural noun), items: [...],
//   search: it => 'text to match', searchLabel?: 'Search projects',
//   quick: { label, options: [[value, label]], test: (it, v) => bool },            // chips / segmented, '' = all
//   filters: [{ key, label, options: [[value, label]], test: (it, v) => bool }],   // advanced (popover / drawer)
//   sorts: [[id, label, (a, b) => number]], defaultSort?: id, defaultDir?: 'asc' | 'desc' (e.g. newest first),
//   layout: 'list' | 'table',
//   row: it => ({ lead, title, sub, meta: [html], badges, primary, menu }),         // list layout
//   columns: [{ label, cell: it => html, sort?: sortId, num?: bool, hideSm?: bool }], // table layout
//   rowId: it => id, bulk: [{ label, icon?, danger?, confirm?: 'question', run: ids => void }],
//   actions: 'toolbar html', empty: [icon, title, text, actionsHtml], pageSize: 10, dense?: bool
// }
const DV = {};
UI.dv = UI.dv || {};
UI.dvOpen = UI.dvOpen || null;
UI.dvMenu = UI.dvMenu || null;
try {
  Object.assign(UI.dv, JSON.parse(sessionStorage.getItem("phx-dv") || "{}"));
} catch (e) {}
const dvSave = () => {
  try {
    const keep = {};
    Object.entries(UI.dv).forEach(([k, v]) => (keep[k] = { ...v, sel: [] }));
    sessionStorage.setItem("phx-dv", JSON.stringify(keep));
  } catch (e) {}
};
const dvState = (k, o) => {
  const st = (UI.dv[k] = UI.dv[k] || {});
  if (st.q == null) st.q = "";
  if (st.quick == null) st.quick = "";
  st.f = st.f || {};
  if (st.sort == null) st.sort = o.defaultSort || "";
  st.dir = st.dir || o.defaultDir || "asc";
  st.page = st.page || 1;
  st.size = st.size || o.pageSize || 10;
  st.sel = st.sel || [];
  return st;
};
const dvPages = (cur, n) => {
  if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
  const out = [1];
  const lo = Math.max(2, cur - 1),
    hi = Math.min(n - 1, cur + 1);
  if (lo > 2) out.push("…");
  for (let i = lo; i <= hi; i++) out.push(i);
  if (hi < n - 1) out.push("…");
  out.push(n);
  return out;
};
const dvLive = (msg) => {
  let el = document.getElementById("phx-live");
  if (!el) {
    el = document.createElement("div");
    el.id = "phx-live";
    el.className = "sr";
    el.setAttribute("aria-live", "polite");
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = "";
  setTimeout(() => (el.textContent = msg), 60);
};
function dataView(k, o) {
  DV[k] = o;
  const st = dvState(k, o);
  const noun = o.label || "items";
  const all = o.items || [];
  const filters = o.filters || [];
  const qn = st.q.trim().toLowerCase();
  const fOn = Object.entries(st.f).filter(
    ([fk, v]) => v && filters.some((x) => x.key === fk),
  );
  const quickTest = (it, v) => !v || !o.quick || o.quick.test(it, v);
  const base = all.filter(
    (it) =>
      (!qn ||
        String(o.search ? o.search(it) : "")
          .toLowerCase()
          .includes(qn)) &&
      fOn.every(([fk, v]) => filters.find((x) => x.key === fk).test(it, v)),
  );
  let rows = base.filter((it) => quickTest(it, st.quick));
  const srt = (o.sorts || []).find((x) => x[0] === st.sort);
  if (srt)
    rows = rows
      .slice()
      .sort((a, b) => srt[2](a, b) * (st.dir === "desc" ? -1 : 1));
  const n = rows.length;
  const pages = Math.max(1, Math.ceil(n / st.size));
  if (st.page > pages) st.page = pages;
  const from = n ? (st.page - 1) * st.size + 1 : 0;
  const to = Math.min(n, st.page * st.size);
  const pageRows = rows.slice(from ? from - 1 : 0, to);
  const ids = o.rowId ? pageRows.map(o.rowId) : [];
  st.sel = st.sel.filter((id) =>
    all.some((it) => o.rowId && o.rowId(it) === id),
  );
  const kk = h(k);
  // toolbar
  const search = o.search
    ? `<div class="dv-search">${ic("search", 16)}<input type="search" class="input" data-dvq="${kk}" value="${h(st.q)}" placeholder="${h(o.searchLabel || "Search " + noun)}" aria-label="${h(o.searchLabel || "Search " + noun)}"></div>`
    : "";
  const quick = o.quick
    ? `<div class="seg dv-quick" role="group" aria-label="${h(o.quick.label)}">${[
        ["", "All"],
        ...o.quick.options,
      ]
        .map(
          ([v, l]) =>
            `<button type="button" data-a="dvQuick" data-k="${kk}" data-v="${h(v)}" aria-pressed="${st.quick === v}">${h(l)}<span class="cnt">${base.filter((it) => quickTest(it, v)).length}</span></button>`,
        )
        .join("")}</div>`
    : "";
  const fOpen = UI.dvOpen === k;
  const fbtn = filters.length
    ? `<div class="dv-fwrap"><button type="button" class="btn btn-s btn-sm${fOn.length ? " is-on" : ""}" data-a="dvFilters" data-k="${kk}" aria-expanded="${fOpen}" aria-controls="dvf-${kk}">${ic("panel", 16)}Filters${fOn.length ? `<span class="cnt">${fOn.length}</span>` : ""}</button>${
        fOpen
          ? `<div class="dv-fpanel" id="dvf-${kk}" role="dialog" aria-label="Filter ${h(noun)}"><div class="dv-fpanel-h"><b>Filters</b><button type="button" class="iconbtn" data-a="dvFilters" data-k="${kk}" aria-label="Close filters">${ic("x", 16)}</button></div>${filters
              .map(
                (x) =>
                  `<label class="field"><span class="lbl">${h(x.label)}</span><select class="input" data-ch="dvFilter" data-k="${kk}" data-f="${h(x.key)}"><option value="">Any</option>${x.options.map(([v, l]) => `<option value="${h(v)}"${st.f[x.key] === v ? " selected" : ""}>${h(l)}</option>`).join("")}</select></label>`,
              )
              .join(
                "",
              )}<div class="dv-fpanel-f">${B("Clear all", "dvClear", { k }, "btn-g btn-sm")}${B("Show " + n + " " + noun, "dvFilters", { k }, "btn-p btn-sm")}</div></div>`
          : ""
      }</div>`
    : "";
  const sorts = (o.sorts || []).length
    ? `<div class="dv-sort"><label class="cap" for="dvs-${kk}">Sort</label><select class="input" id="dvs-${kk}" data-ch="dvSort" data-k="${kk}">${o.defaultSort ? "" : '<option value="">Default order</option>'}${o.sorts.map(([v, l]) => `<option value="${h(v)}"${st.sort === v ? " selected" : ""}>${h(l)}</option>`).join("")}</select>${st.sort ? `<button type="button" class="iconbtn" data-a="dvDir" data-k="${kk}" aria-label="${st.dir === "asc" ? "Ascending — switch to descending" : "Descending — switch to ascending"}">${ic("arrow", 16)}</button>` : ""}</div>`
    : "";
  // nothing to search yet: the empty state stands alone (toolbar actions such as 'New …' stay available)
  const bar = !all.length
    ? o.actions
      ? `<div class="dv-bar"><div class="dv-find"></div><div class="dv-tools">${o.actions}</div></div>`
      : ""
    : search || quick || fbtn || sorts || o.actions
      ? `<div class="dv-bar"><div class="dv-find">${search}${quick}${fbtn}</div><div class="dv-tools">${sorts}${o.actions || ""}</div></div>`
      : "";
  const chipList = [
    ...(st.q.trim() ? [[`“${h(st.q.trim())}”`, "q"]] : []),
    ...fOn.map(([fk, v]) => {
      const x = filters.find((y) => y.key === fk);
      return [
        `${h(x.label)}: ${h((x.options.find((op) => op[0] === v) || [v, v])[1])}`,
        fk,
      ];
    }),
  ];
  const chips = chipList.length
    ? `<div class="dv-chips" role="group" aria-label="Active filters"><span class="cap">Filtered by</span>${chipList.map(([l, fk]) => `<button type="button" class="dv-chip" data-a="dvRemove" data-k="${kk}" data-f="${h(fk)}" aria-label="Remove filter ${l.replace(/<[^>]+>/g, "")}">${l}${ic("x", 14)}</button>`).join("")}${B("Clear all", "dvClear", { k }, "btn-g btn-sm")}</div>`
    : "";
  const bulkBar =
    o.bulk && st.sel.length
      ? `<div class="dv-bulk" role="region" aria-label="Bulk actions"><b>${st.sel.length} selected</b>${o.bulk.map((b, i) => B((b.icon ? ic(b.icon, 14) : "") + h(b.label), "dvBulk", { k, i }, b.danger ? "btn-d btn-sm" : "btn-s btn-sm")).join("")}${B("Clear selection", "dvSelNone", { k }, "btn-g btn-sm")}</div>`
      : "";
  // body
  const selBox = (it) => {
    if (!o.bulk || !o.rowId) return "";
    const id = o.rowId(it);
    return `<input type="checkbox" class="chk dv-sel" data-ch="dvSel" data-k="${kk}" data-id="${h(id)}"${st.sel.includes(id) ? " checked" : ""} aria-label="Select">`;
  };
  const menu = (it, m) => {
    if (!m) return "";
    const id = o.rowId ? o.rowId(it) : pageRows.indexOf(it);
    const on = UI.dvMenu === k + "|" + id;
    return `<div class="dv-menuwrap"><button type="button" class="iconbtn" data-a="dvMenu" data-k="${kk}" data-id="${h(id)}" aria-haspopup="menu" aria-expanded="${on}" aria-label="More actions">${ic("more")}</button>${on ? `<div class="menu dv-menu" role="menu">${m}</div>` : ""}</div>`;
  };
  let body;
  if (!all.length) {
    const [ei, et, ex, ea] = o.empty || ["inbox", "Nothing here yet", "", ""];
    body = empty(ei, et, ex, ea);
  } else if (!n) {
    body = empty(
      "search",
      `No ${h(noun)} match`,
      "Try another search or remove a filter.",
      B("Clear all", "dvClear", { k }, "btn-s btn-sm"),
    );
  } else if (o.layout === "table") {
    const cols = o.columns || [];
    const sm = cols.filter((c) => c.hideSm);
    const th = cols
      .map((c) => {
        const sc =
          c.sort && st.sort === c.sort
            ? st.dir === "asc"
              ? "ascending"
              : "descending"
            : null;
        return `<th scope="col"${c.num ? ' class="num"' : ""}${sc ? ` aria-sort="${sc}"` : ""}${c.hideSm ? ' data-sm="hide"' : ""}>${c.sort ? `<button type="button" class="dv-th" data-a="dvColSort" data-k="${kk}" data-v="${h(c.sort)}">${c.label}${ic(sc === "descending" ? "chev" : "chevr", 12)}</button>` : c.label || '<span class="sr">Actions</span>'}</th>`;
      })
      .join("");
    body = `<div class="tblwrap dv-tblwrap"><table class="tbl dv-tbl${o.dense ? " compact" : ""}"><thead><tr>${o.bulk ? `<th scope="col" class="dv-selc"><input type="checkbox" class="chk" data-ch="dvSelAll" data-k="${kk}" aria-label="Select all on this page"${ids.length && ids.every((id) => st.sel.includes(id)) ? " checked" : ""}></th>` : ""}${th}</tr></thead><tbody>${pageRows
      .map(
        (it) =>
          `<tr${o.rowId && st.sel.includes(o.rowId(it)) ? ' class="is-sel"' : ""}>${o.bulk ? `<td class="dv-selc">${selBox(it)}</td>` : ""}${cols
            .map((c, i) => {
              const extra =
                i === 0 && sm.length
                  ? `<details class="dv-more"><summary>More details</summary><dl class="kv2">${sm.map((x) => `<dt>${x.label}</dt><dd>${x.cell(it)}</dd>`).join("")}</dl></details>`
                  : "";
              return `<td data-label="${h(String(c.label || "").replace(/<[^>]+>/g, ""))}"${c.num ? ' class="num"' : c.label ? "" : ' class="act"'}${c.hideSm ? ' data-sm="hide"' : ""}>${c.cell(it)}${extra}</td>`;
            })
            .join("")}</tr>`,
      )
      .join("")}</tbody></table></div>`;
  } else {
    body = `<ul class="dv-list${o.dense ? " dense" : ""}" role="list">${pageRows
      .map((it) => {
        const r = o.row(it);
        const sel = o.rowId && st.sel.includes(o.rowId(it));
        return `<li class="dv-row${sel ? " is-sel" : ""}">${selBox(it)}${r.lead ? `<div class="dv-lead">${r.lead}</div>` : ""}<div class="dv-main"><div class="dv-title">${r.title || ""}</div>${r.sub ? `<div class="dv-sub">${r.sub}</div>` : ""}${
          (r.meta || []).filter(Boolean).length
            ? `<div class="dv-meta">${r.meta
                .filter(Boolean)
                .map((m) => `<span>${m}</span>`)
                .join("")}</div>`
            : ""
        }${r.extra || ""}</div>${r.badges ? `<div class="dv-badges">${r.badges}</div>` : ""}<div class="dv-act${r.wrap ? " is-wrap" : ""}">${r.primary || ""}${menu(it, r.menu)}</div></li>`;
      })
      .join("")}</ul>`;
  }
  // pagination (always visible once there are results): rows per page and the range on the left, page navigation
  // (and Go to page on long lists) at the far right
  const pg = n
    ? `<nav class="dv-pager" aria-label="Pagination for ${h(noun)}"><div class="dv-pager-info"><div class="dv-size"><label class="cap" for="dvz-${kk}">Rows per page</label><select class="input" id="dvz-${kk}" data-ch="dvSize" data-k="${kk}">${[10, 25, 50, 100].map((z) => `<option${z === st.size ? " selected" : ""}>${z}</option>`).join("")}</select></div><span class="dv-range">Showing <b>${from}–${to}</b> of <b>${n}</b>${n !== all.length ? ` <span class="cap">(${all.length} in total)</span>` : ""}</span></div><div class="dv-pages">${pages > 7 ? `<form class="dv-go" data-f="dvgo" novalidate><input type="hidden" name="k" value="${kk}"><label class="cap" for="dvg-${kk}">Go to page</label><input class="input" id="dvg-${kk}" name="p" type="number" min="1" max="${pages}" inputmode="numeric"><button type="submit" class="btn btn-s btn-sm">Go</button></form>` : ""}<button type="button" class="btn btn-s btn-sm" data-a="dvPage" data-k="${kk}" data-v="${st.page - 1}"${st.page <= 1 ? " disabled" : ""} aria-label="Previous page">${ic("chevl", 16)}<span class="hide-sm">Previous</span></button><span class="dv-nums">${dvPages(
        st.page,
        pages,
      )
        .map((p) =>
          p === "…"
            ? '<span class="dv-gap" aria-hidden="true">…</span>'
            : `<button type="button" class="dv-num${p === st.page ? " on" : ""}" data-a="dvPage" data-k="${kk}" data-v="${p}"${p === st.page ? ' aria-current="page"' : ""} aria-label="Page ${p}">${p}</button>`,
        )
        .join(
          "",
        )}</span><span class="dv-pos">Page ${st.page} of ${pages}</span><button type="button" class="btn btn-s btn-sm" data-a="dvPage" data-k="${kk}" data-v="${st.page + 1}"${st.page >= pages ? " disabled" : ""} aria-label="Next page"><span class="hide-sm">Next</span>${ic("chevr", 16)}</button></div></nav>`
    : "";
  st._msg = n
    ? `Showing ${from} to ${to} of ${n} ${noun}${fOn.length || st.q.trim() || st.quick ? ", filtered" : ""}. Page ${st.page} of ${pages}.`
    : `No ${noun} match.`;
  return `<section class="dv${fOpen ? " has-fpanel" : ""}" data-dv="${kk}" aria-label="${h(o.title || noun)}">${bar}${chips}${bulkBar}${body}${pg}</section>`;
}
// Owner edits: which fields changed, as readable labels for the history, audit log and notifications.
//   labels = { field: 'label', … }
const changedFields = (before, after, labels) =>
  Object.keys(labels)
    .filter((k) => String(before[k] ?? "") !== String(after[k] ?? ""))
    .map((k) => labels[k]);
// A menu item with the action on top and what it applies to underneath.
const menuT = (action, detail) =>
  `<span class="menu-t"><b>${action}</b>${detail ? `<span>${detail}</span>` : ""}</span>`;
const dvAfter = (k, focusSel) => {
  dvSave();
  render();
  const st = UI.dv[k];
  if (st && st._msg) dvLive(st._msg);
  if (focusSel) document.querySelector(focusSel)?.focus();
};
const dvq = (k) => `[data-dv="${CSS.escape(k)}"]`;
A.dvQuick = (d) => {
  const st = UI.dv[d.k];
  st.quick = d.v;
  st.page = 1;
  dvAfter(d.k, `${dvq(d.k)} [data-a="dvQuick"][data-v="${CSS.escape(d.v)}"]`);
};
A.dvFilters = (d) => {
  UI.dvOpen = UI.dvOpen === d.k ? null : d.k;
  render();
  document
    .querySelector(
      UI.dvOpen
        ? `#dvf-${CSS.escape(d.k)} select`
        : `${dvq(d.k)} [data-a="dvFilters"]`,
    )
    ?.focus();
};
A.dvFilter = (d, el) => {
  const st = UI.dv[d.k];
  st.f[d.f] = el.value;
  st.page = 1;
  dvAfter(d.k, `#dvf-${CSS.escape(d.k)} [data-f="${CSS.escape(d.f)}"]`);
};
A.dvRemove = (d) => {
  const st = UI.dv[d.k];
  if (d.f === "q") st.q = "";
  else delete st.f[d.f];
  st.page = 1;
  dvAfter(d.k, `${dvq(d.k)} .dv-chip, ${dvq(d.k)} input[data-dvq]`);
};
A.dvClear = (d) => {
  const st = UI.dv[d.k];
  st.q = "";
  st.f = {};
  st.quick = "";
  st.page = 1;
  dvAfter(d.k, `${dvq(d.k)} input[data-dvq], ${dvq(d.k)} [data-a="dvFilters"]`);
};
A.dvSort = (d, el) => {
  const st = UI.dv[d.k];
  st.sort = el.value;
  st.page = 1;
  dvAfter(d.k, `#dvs-${CSS.escape(d.k)}`);
};
A.dvColSort = (d) => {
  const st = UI.dv[d.k];
  if (st.sort === d.v) st.dir = st.dir === "asc" ? "desc" : "asc";
  else {
    st.sort = d.v;
    st.dir = "asc";
  }
  st.page = 1;
  dvAfter(d.k, `${dvq(d.k)} [data-a="dvColSort"][data-v="${CSS.escape(d.v)}"]`);
};
A.dvDir = (d) => {
  const st = UI.dv[d.k];
  st.dir = st.dir === "asc" ? "desc" : "asc";
  dvAfter(d.k, `${dvq(d.k)} [data-a="dvDir"]`);
};
A.dvPage = (d) => {
  const st = UI.dv[d.k];
  st.page = Math.max(1, +d.v || 1);
  dvAfter(d.k, `${dvq(d.k)} .dv-num.on`);
  document
    .querySelector(dvq(d.k))
    ?.scrollIntoView({ block: "start", behavior: "smooth" });
};
A.dvSize = (d, el) => {
  const st = UI.dv[d.k];
  st.size = +el.value || 10;
  st.page = 1;
  dvAfter(d.k, `#dvz-${CSS.escape(d.k)}`);
};
F.dvgo = (d) => {
  const st = UI.dv[d.k];
  if (st) st.page = Math.max(1, Math.floor(+d.p) || 1);
  dvAfter(d.k, `${dvq(d.k)} .dv-num.on`);
};
A.dvMenu = (d) => {
  const key = d.k + "|" + d.id;
  UI.dvMenu = UI.dvMenu === key ? null : key;
  render();
  if (UI.dvMenu)
    document
      .querySelector(
        `${dvq(d.k)} .dv-menu .menu-i, ${dvq(d.k)} .dv-menu button`,
      )
      ?.focus();
};
A.dvSel = (d, el) => {
  const st = UI.dv[d.k];
  st.sel = el.checked
    ? [...new Set([...st.sel, d.id])]
    : st.sel.filter((x) => x !== d.id);
  render();
  dvLive(st.sel.length + " selected");
};
A.dvSelAll = (d, el) => {
  const st = UI.dv[d.k];
  const o = DV[d.k];
  const ids = [...document.querySelectorAll(`${dvq(d.k)} .dv-sel`)].map(
    (x) => x.dataset.id,
  );
  st.sel = el.checked
    ? [...new Set([...st.sel, ...ids])]
    : st.sel.filter((x) => !ids.includes(x));
  render();
  dvLive(st.sel.length + " selected");
};
A.dvSelNone = (d) => {
  UI.dv[d.k].sel = [];
  render();
  dvLive("Selection cleared");
};
A.dvBulk = (d) => {
  const o = DV[d.k],
    b = o && o.bulk && o.bulk[+d.i];
  if (!b) return;
  const ids = UI.dv[d.k].sel.slice();
  if (b.confirm) {
    modal(
      h(b.label),
      `<p>${h(b.confirm)}</p><p class="cap">${ids.length} selected.</p><div class="actions">${B("Cancel", "closeM", {}, "btn-g")}${B(h(b.label), "dvBulkYes", { k: d.k, i: d.i }, b.danger ? "btn-d" : "btn-p")}</div>`,
    );
    return;
  }
  A.dvBulkYes(d);
};
A.dvBulkYes = (d) => {
  const o = DV[d.k],
    b = o.bulk[+d.i];
  const ids = UI.dv[d.k].sel.slice();
  UI.modal = null;
  UI.dv[d.k].sel = [];
  b.run(ids);
  render();
};
// search: debounced, focus and caret kept across the re-render
let dvT = null;
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.dataset || !el.dataset.dvq) return;
  const k = el.dataset.dvq;
  clearTimeout(dvT);
  dvT = setTimeout(() => {
    const st = UI.dv[k];
    if (!st) return;
    st.q = el.value;
    st.page = 1;
    dvSave();
    render();
    const n = document.querySelector(`input[data-dvq="${CSS.escape(k)}"]`);
    if (n) {
      n.focus();
      n.setSelectionRange(n.value.length, n.value.length);
    }
    if (st._msg) dvLive(st._msg);
  }, 220);
});
// menus and the filter popover close on outside click and Escape
document.addEventListener("mousedown", (e) => {
  const t = e.target;
  if (UI.dvMenu && !(t.closest && t.closest(".dv-menuwrap"))) {
    UI.dvMenu = null;
    snapForms();
    render();
  }
  if (UI.dvOpen && !(t.closest && t.closest(".dv-fwrap"))) {
    UI.dvOpen = null;
    render();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || UI.modal) return;
  if (UI.dvMenu) {
    const [k] = UI.dvMenu.split("|");
    UI.dvMenu = null;
    render();
    document.querySelector(`${dvq(k)} [data-a="dvMenu"]`)?.focus();
  } else if (UI.dvOpen) A.dvFilters({ k: UI.dvOpen });
});
// navigating away closes menus and popovers
(() => {
  const g0 = go;
  go = (r, p) => {
    UI.dvMenu = null;
    UI.dvOpen = null;
    return g0(r, p);
  };
})();
// a loading placeholder in the shape of the list it replaces
const dvSkeleton = (n = 4) =>
  `<ul class="dv-list" aria-busy="true" aria-label="Loading">${Array.from({ length: n }, () => '<li class="dv-row"><span class="skel av"></span><div class="dv-main col" style="gap:6px"><span class="skel" style="width:46%"></span><span class="skel" style="width:28%"></span></div></li>').join("")}</ul>`;
