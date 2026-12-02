// ---------- INCIDENTS (F11) ----------
const INC_STATES = [
  "Reported",
  "Triaged",
  "Under review",
  "Decision recorded",
  "Appealed",
  "Closed",
  "Reopened",
];
route("incidents", "governance", () => {
  // Cases are handled by whoever they were routed to (incOwnerOf): the Organization Admins of the context for a
  // member's report, the Platform Administrator for an Organization Admin's. Everyone sees their own reports.
  const plat = role() === "T";
  const own = isSafetyOwner() || plat;
  const cases = S.incidents.filter(incOwnerOf);
  const mine = S.incidents.filter((i) => i.by === myId());
  const sel = UI.p.id && byId("incidents", UI.p.id);
  if (sel && (incOwnerOf(sel) || sel.by === myId())) return incDetail(sel, incOwnerOf(sel));
  return (
    head(
      "Report a concern",
      plat
        ? "Concerns Organization Admins reported, and members’ concerns they forwarded because they could not resolve them, from every tenant. Reports are confidential. No automated sanctions."
        : "Reports are confidential. No automated sanctions.",
      plat ? "" : B(ic("plus", 16) + "Report an incident", "incNew", {}, "btn-p"),
    ) +
    (own ? card("Cases", "", incList("all", cases, true)) : "") +
    (own && !plat ? `<div class="section-gap"></div>` : "") +
    (plat
      ? ""
      : card(
          "Your reports",
          own ? "Concerns you report go to the Platform Administrator, not to admins of this organization." : "",
          incList("mine", mine, false),
        ))
  );
});
function incList(key, list, own) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean))].sort().map((v) => [v, v]);
  const rep = (i) => i.timeline[0]?.at || "";
  const plat = own && role() === "T";
  return dataView("incidents:" + key, {
    label: own ? "cases" : "reports",
    items: list,
    search: (i) => i.kind + " " + i.desc + " " + i.where + " " + i.id,
    quick: {
      label: "Status",
      options: [["open", "Open"], ["closed", "Closed"]],
      test: (i, v) => (v === "closed" ? i.state === "Closed" : i.state !== "Closed"),
    },
    filters: [
      { key: "kind", label: "Category", options: uniq(list.map((i) => i.kind)), test: (i, v) => i.kind === v },
      { key: "state", label: "State", options: INC_STATES.filter((s) => list.some((i) => i.state === s)).map((s) => [s, s]), test: (i, v) => i.state === v },
      { key: "pause", label: "Emergency pause", options: [["yes", "Applied"], ["no", "Not applied"]], test: (i, v) => (v === "yes" ? !!i.paused : !i.paused) },
      plat && { key: "via", label: "Received as", options: [["admin", "From an Organization Admin"], ["fwd", "Forwarded"]], test: (i, v) => (v === "admin") === (i.to === "platform") },
    ].filter(Boolean),
    sorts: [
      ["new", "Newest reported", (a, b) => rep(b).localeCompare(rep(a))],
      ["old", "Oldest reported", (a, b) => rep(a).localeCompare(rep(b))],
      ["kind", "Category", (a, b) => a.kind.localeCompare(b.kind)],
      ["state", "State", (a, b) => INC_STATES.indexOf(a.state) - INC_STATES.indexOf(b.state)],
    ],
    row: (i) => ({
      lead: `<span class="tile${i.state === "Closed" ? " t-soft" : ""}" aria-hidden="true">${ic("shield", 18)}</span>`,
      title: L(h(i.kind), "incidents", { id: i.id }, ""),
      sub: h(i.desc.slice(0, 80)),
      meta: [plat && h(ctxName(i.ctx)), plat && "By " + nm(i.by), plat && i.fwd && "Forwarded by " + nm(i.fwd.by), h(i.where), "Reported " + fmt(rep(i)), `<span class="mono">${h(i.id)}</span>`].filter(Boolean),
      badges: pill(i.state) + (i.paused ? pill("Emergency pause", "p-red") : "") + (own && i.fwd ? pill("Forwarded", "p-navy") : ""),
      primary: L("Open", "incidents", { id: i.id }, "btn btn-s btn-sm"),
    }),
    empty: ["shield", own ? "No incidents." : "You have not reported anything.", "", ""],
  });
}
function incDetail(i, own) {
  const acts = own
    ? `${i.state === "Reported" ? B("Triage", "incAct", { id: i.id, v: "Triaged" }) : ""}${["Reported", "Triaged"].includes(i.state) && !i.paused ? CB(ic("pause", 14) + "Apply emergency pause", "incPause", { id: i.id }, "Apply an emergency pause? The linked Circle becomes read-only for members until a decision is recorded.", "btn-d btn-sm", "Apply emergency pause") : ""}${["Triaged", "Reopened", "Appealed"].includes(i.state) ? B("Assign to me & review", "incAct", { id: i.id, v: "Under review" }) : ""}${i.state === "Under review" ? B("Record decision / remedy", "incDecide", { id: i.id }, "btn-p btn-sm") : ""}${["Decision recorded"].includes(i.state) ? B("Close case", "incAct", { id: i.id, v: "Closed" }) : ""}${i.state === "Closed" ? B("Reopen", "incAct", { id: i.id, v: "Reopened" }) : ""}`
    : "";
  return (
    crumbsHtml([["Report a concern", "incidents"], ["Case"]]) +
    `<div class="shead-main inc-head"><span class="tile" aria-hidden="true">${ic("shield", 20)}</span><div class="shead-t"><div class="shead-kind">Incident case · <span class="mono">${h(i.id)}</span></div><div class="row wrap inc-title"><h1 class="h1">${h(i.kind)}</h1>${pill(i.state)}${i.paused ? pill("Emergency pause", "p-red") : ""}</div><div class="shead-meta"><span>${h(i.where)}</span><span>${h(i.conf)}</span><span>Reported ${fmt(i.timeline[0]?.at)}</span></div></div></div>` +
    `<div class="g12 inc-body"><div class="c8 col inc-main">${card(
      "Case",
      "",
      dl([
        ["Description", h(i.desc)],
        ["Reported by", own ? nm(i.by) : "You"],
        i.about && ["Person this concerns", nm(i.about)],
        ["Organization", h(ctxName(i.ctx))],
        ["Handled by", i.to === "platform" ? "Platform Administrator" : "Organization Admins of " + h(ctxName(i.ctx)) + (i.fwd ? " · forwarded to the Platform Administrator" : "")],
        ["Assigned to", i.owner ? nm(i.owner) : "Unassigned"],
        ["Emergency pause", i.paused ? "Applied" : "No"],
        ["Decision / remedy", h(i.decision || "—")],
      ]),
    )}</div>
 <div class="c4 col inc-side">${own ? card("Actions", "A human decides every outcome.", `<div class="inc-acts">${acts || '<span class="cap">No action is due in this state.</span>'}</div>`, "", "accent") : ""}
 ${own ? incFwdCard(i) : ""}
 ${!own && i.state === "Decision recorded" ? card("Appeal", "You can appeal or ask for reconsideration.", B("Appeal decision", "incAct", { id: i.id, v: "Appealed" }, "btn-p btn-sm"), "", "accent") : ""}
 ${card("Timeline", "", `<ol class="timeline inc-tl">${i.timeline.map((x) => `<li class="tl"><b>${h(x.t)}</b><span class="cap">${fmt(x.at)}</span></li>`).join("")}</ol>`)}</div></div>`
  );
}
// Forwarding mirrors Support requests (views/freeze.js sqFwdCard): optional and one-way. The Organization Admin keeps
// the case and can still act on it; the Platform Administrator can then act on it too. The reporter sees that it was
// passed on (Handled by, Timeline), never the reason, which is written for the Platform Administrator.
function incFwdCard(i) {
  if (i.fwd)
    return card("Forwarded to the Platform Administrator", `${role() === "T" ? "By " + nm(i.fwd.by) + " · " : ""}${fmt(i.fwd.at)}`, i.fwd.why ? `<p class="sq-msg">${h(i.fwd.why)}</p>` : '<p class="cap">No reason given.</p>');
  if (role() !== "A" || i.to === "platform" || i.state === "Closed") return "";
  const f = "incfwd";
  return card(
    "Cannot resolve this?",
    "Forward it to the Platform Administrator. You keep it too, and can still act on it.",
    `${errSum(f)}<form data-f="incfwd" class="col fgap" novalidate><input type="hidden" name="id" value="${i.id}">${fi(f, "why", "What you tried and what is needed", { type: "textarea", rows: 3, req: true, max: 1000, vis: "Platform Administrator only" })}<div class="actions"><span></span><button class="btn btn-s btn-sm" type="submit">${ic("send", 14)}Forward to Platform Administrator</button></div></form>`,
  );
}
F.incfwd = (d) => {
  if (!validate("incfwd", d, { why: ["req"] })) return render();
  const i = byId("incidents", d.id);
  i.fwd = { at: today(), by: myId(), why: d.why.trim() };
  i.conf = "Restricted to Organization Admin and Platform Administrator";
  i.timeline.push({ at: i.fwd.at, t: "Forwarded to the Platform Administrator" });
  platformAdmins().forEach((p) =>
    notify(p, `Concern forwarded from ${ctxName(i.ctx)} by ${me().name}: ${i.kind}`, "incidents", { id: i.id }),
  );
  audit("Incident forwarded to Platform Administrator", i.id, i.kind);
  clearF("incfwd");
  toast("Forwarded to the Platform Administrator.");
  ok();
};
// JF-44: the optional person a concern is about — people active in this context, never the reporter.
const incAboutOpts = () =>
  [...new Set(S.assign.filter((a) => a.ctx === ctxId() && a.status === "Active" && a.pid !== myId()).map((a) => a.pid))].map((p) => [p, P(p).name]);
// JF-44: an open (not Closed) concern in context c that one of the two people raised about the other.
const incBetween = (x, y, c) => S.incidents.some((i) => i.ctx === c && i.state !== "Closed" && ((i.by === x && i.about === y) || (i.by === y && i.about === x)));
A.incNew = () => {
  clearF("inc");
  modal(
    "Report an incident",
    () =>
      `<form data-f="inc" class="col fgap" novalidate>${fi("inc", "kind", "Type", { type: "select", req: true, ph: "Select", opts: ["Conduct concern", "Safety risk", "Privacy / data concern", "AI output concern", "Rights or access issue", "Other"] })}${fi("inc", "where", "Where did it happen?", { req: true })}${fi("inc", "about", "Person this concerns (optional)", { type: "select", ph: "Not about a specific person", opts: incAboutOpts(), help: "Only the people who handle this report see it. While it is open, direct invitations between you and this person are not allowed." })}${fi("inc", "desc", "What happened?", { type: "textarea", rows: 4, req: true })}${banner("info", "", (routeTo() === "platform" ? "Only the Platform Administrator sees this report, not the other admins of your organization." : "Only your Organization Admin sees this report.") + " Reporting never depends on payment status.")}<div class="actions"><span></span><button class="btn btn-p" type="submit">Submit report</button></div></form>`,
  );
};
F.inc = (d) => {
  if (
    !validate("inc", d, {
      kind: ["req"],
      where: ["req"],
      desc: ["req", ["min", 10]],
    })
  )
    return render();
  const to = routeTo();
  const i = {
    id: uid("in"),
    by: myId(),
    ctx: ctxId(),
    to,
    where: d.where,
    about: d.about || null,
    kind: d.kind,
    desc: d.desc,
    state: "Reported",
    owner: null,
    paused: false,
    conf: to === "platform" ? "Restricted to Platform Administrator" : "Restricted to Organization Admin",
    timeline: [{ at: today(), t: "Reported" }],
    decision: null,
  };
  S.incidents.push(i);
  (to === "platform" ? platformAdmins() : safetyOwners(i.ctx))
    .filter((p) => p !== myId())
    .forEach((p) =>
      notify(p, "New incident reported: " + d.kind, "incidents", {
        id: i.id,
      }),
    );
  audit("Incident reported", i.id, d.kind);
  UI.modal = null;
  clearF("inc");
  toast("Report submitted confidentially.");
  ok();
};
A.incAct = (d) => {
  const i = byId("incidents", d.id);
  i.state = d.v;
  if (d.v === "Under review") i.owner = myId();
  i.timeline.push({
    at: today(),
    t: d.v + (d.v === "Under review" ? " — " + me().name : ""),
  });
  if (d.v === "Closed") i.paused = false;
  notify(i.by, "Your report is now: " + d.v, "incidents", { id: i.id });
  audit("Incident " + d.v, i.id, "");
  ok();
};
A.incPause = (d) => {
  const i = byId("incidents", d.id);
  i.paused = true;
  i.timeline.push({ at: today(), t: "Emergency pause applied" });
  // only a Circle of the tenant the case came from: the Platform Administrator handles cases from every tenant
  const c = S.circles.find((c) => c.ctx === i.ctx && i.where.includes(c.name));
  if (c && c.state === "Active") {
    c.state = "Paused/Repair";
    c.pause = {
      reason: "Emergency pause during incident review",
      who: myId(),
      restart: "Incident decision recorded",
    };
  }
  audit("Emergency pause", i.id, c ? c.id : "");
  toast("Emergency pause applied" + (c ? " to " + c.name : "") + ".");
  ok();
};
A.incDecide = (d) => {
  clearF("icd");
  modal(
    "Record decision or remedy",
    () =>
      `<form data-f="icd" class="col fgap" novalidate><input type="hidden" name="id" value="${d.id}">${fi("icd", "t", "Decision and remedy", { type: "textarea", rows: 4, req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Record</button></div></form>`,
  );
};
F.icd = (d) => {
  if (!validate("icd", d, { t: ["req"] })) return render();
  const i = byId("incidents", d.id);
  i.decision = d.t;
  i.state = "Decision recorded";
  i.timeline.push({ at: today(), t: "Decision recorded" });
  notify(
    i.by,
    "A decision was recorded on your report. You can appeal.",
    "incidents",
    { id: i.id },
  );
  audit("Incident decision", i.id, "");
  UI.modal = null;
  clearF("icd");
  ok();
};
// ---------- REVIEW INBOX / METRICS / AUDIT ----------
A.aiRev = (d) => {
  const j = byId("ai", d.id);
  j.status = d.v;
  j.reviewed = true;
  notify(j.by, "AI output " + d.v.toLowerCase() + ": " + j.purpose, "home");
  audit("AI output " + d.v, j.id, "");
  ok();
};
route(
  "metrics",
  "metrics",
  () =>
    head(
      "Metrics & reports",
      role() === "S"
        ? "Approved aggregate only"
        : "Starter metrics registry",
    ) + reportsView(role() !== "A"),
);
// Event type for filtering the audit log, read from the recorded action name (first match wins).
const AUD_TYPES = [
  ["Access", /denied|sign|login|log out|logout|mfa|session|access/i],
  ["Consent & agreements", /consent|agreement|polic/i],
  ["Roles & invitations", /role|invitation|invite|bundle|assign|member/i],
  ["AI", /\bAI\b/],
  ["Payments & funding", /payment|entitlement|seat|webhook|product|funding|tranche|pitch|donation|invoice|refund|reconcil|renewal/i],
  ["Export & deletion", /export|delet|download|erase|retention/i],
  ["Records", /./],
];
const audType = (a) => (AUD_TYPES.find(([, re]) => re.test(a.a || "")) || ["Records"])[0];
route("audit", "any", () => {
  if (!["A", "T"].includes(role())) return deniedView("audit");
  const q = UI.q.aud || "";
  const list = S.audit.filter(
    (a) =>
      (!q || JSON.stringify(a).toLowerCase().includes(q.toLowerCase())),
  );
  return (
    head(
      "Audit log",
      "Access, consent, role, record, AI, payment, export and deletion events.",
      B(ic("download", 14) + "Export", "doExport", { n: "Audit log" }),
    ) +
    `<section class="card audlog">` +
    dataView("audit", {
      label: "events",
      items: list,
      search: (a) => [a.a, a.o, a.d, a.by ? P(a.by).name : "", fmt(a.at)].join(" "),
      searchLabel: "Search the audit log",
      quick: {
        label: "Result",
        options: [["done", "Done"], ["rejected", "Rejected"]],
        test: (a, v) => (v === "rejected" ? a.r === "denied" : a.r !== "denied"),
      },
      filters: [
        { key: "type", label: "Event type", options: AUD_TYPES.map(([l]) => [l, l]), test: (a, v) => audType(a) === v },
        { key: "act", label: "Action", options: [...new Set(list.map((a) => a.a).filter(Boolean))].sort().map((v) => [v, v]), test: (a, v) => a.a === v },
        { key: "who", label: "Who", options: [...new Set(list.map((a) => a.by).filter(Boolean))].map((p) => [p, P(p).name]).sort((x, y) => x[1].localeCompare(y[1])), test: (a, v) => a.by === v },
      ],
      sorts: [
        ["new", "Newest first", (a, b) => String(b.at || "").localeCompare(String(a.at || ""))],
        ["old", "Oldest first", (a, b) => String(a.at || "").localeCompare(String(b.at || ""))],
        ["act", "Action", (a, b) => String(a.a || "").localeCompare(String(b.a || ""))],
        ["who", "Who", (a, b) => (a.by ? P(a.by).name : "").localeCompare(b.by ? P(b.by).name : "")],
      ],
      defaultSort: "new",
      layout: "table",
      dense: true,
      pageSize: 25,
      columns: [
        { label: "When", sort: "new", cell: (a) => `<span class="aud-when">${fmt(a.at)}</span>` },
        { label: "Who", sort: "who", cell: (a) => (a.by ? nm(a.by) : "—") },
        { label: "Action", sort: "act", cell: (a) => `<b class="aud-a">${h(a.a)}</b><span class="aud-t">${h(audType(a))}</span>` },
        { label: "Object", hideSm: true, cell: (a) => `<span class="mono aud-o">${h(a.o)}</span>` },
        { label: "Detail", hideSm: true, cell: (a) => `<span class="aud-d">${h(a.d)}</span>` },
        { label: "Result", cell: (a) => pill(a.r === "denied" ? "Rejected" : "Done") },
      ],
      empty: ["file", "No audit events yet", "Access, consent, role, record, AI, payment, export and deletion events appear here.", ""],
    }) +
    `</section>`
  );
});
A.audQ = (d, el) => {
  UI.q.aud = el.value;
  render();
};

A.alertToggle = (d) => {
  if (role() !== "T") return deny("not permitted");
  const a = S.health.alerts[d.i];
  a.on = !a.on;
  audit("Alert rule " + (a.on ? "enabled" : "disabled"), a.rule, "");
  ok();
};
F.prov = (d) => {
  if (role() !== "T") return deny("not permitted");
  if (
    !validate("prov", d, {
      ai: ["req"],
      quota: ["req", "num"],
      pay: ["req"],
      email: ["req"],
    })
  )
    return render();
  S.providers = {
    ai: { name: d.ai, mode: d.aimode },
    pay: { name: d.pay, mode: d.paymode },
    email: { name: d.email, mode: "Production" },
  };
  S.settings.aiQuota = +d.quota;
  audit("Provider settings changed", "platform", d.paymode + " payments");
  toast("Provider settings saved.");
  ok();
};

// ---------- GAP CLOSURE (Section 6 user-story audit) ----------
function migrate() {
  ensurePlatformData();
  syncCtxNames();
  tenantMigrate(); // second tenant's admin, sample tenant invitations, primary memberships (views/admin.js)
  invMigrate(); // JF-06: valid-link fixtures dated from today (views/public.js)
  metricsMigrate(); // JF-90: metric layers and outcome indicators (views/home.js)
  // JF-31: the sample Circle proposal is added once to stored data.
  if (!S.jf31) {
    const ci4 = seed().circles.find((x) => x.id === "ci4");
    if (ci4 && !byId("circles", "ci4") && byId("people", "p9") && byId("people", "p13")) S.circles.push(ci4);
    S.jf31 = 1;
  }
  // JF-10: membership suspensions and role history live in their own lists; Kofi's Seva membership is added once.
  S.membership = S.membership || [];
  S.assignHist = S.assignHist || [];
  if (!S.jf10) {
    const sd = seed();
    ["assign", "invites"].forEach((k) =>
      sd[k].filter((x) => ["a13b", "ti4"].includes(x.id) && !byId(k, x.id)).forEach((x) => S[k].push(x)),
    );
    const k = byId("people", "p13");
    if (k && byId("assign", "a13")) k.primary = "a13";
    S.jf10 = 1;
  }
  // accounts that are not in the seed were created in this browser (registration or Programme admin)
  const seedIds = new Set(seed().people.map((p) => p.id));
  S.people.forEach((p) => {
    if (!seedIds.has(p.id) && !p.createdVia) p.createdVia = "earlier";
  });
  // review conversations: earlier clarification requests become the first messages of the project's conversation
  S.projects.forEach((p) => {
    if (p.thread) return;
    p.thread = (p.clar || []).map((c) => ({ id: uid("m"), at: c.at, by: c.by, kind: "clarify", text: c.text }));
    if (p.thread.length) p.history = (p.history || []).filter((x) => x.t !== "Clarification requested");
  });
  S.pathways.forEach((p) => {
    p.thread = p.thread || [];
    if (p.state === "Changes requested") p.state = "Clarification requested";
    // custom pathways without a reviewer wait in the shared Reviewer queue
    if (p.state === "In review" && !p.reviewer) p.state = "Awaiting reviewer";
  });
  sqMigrate(); // support requests: ID, context, statuses, history (views/freeze.js)
  // Country name became required on projects and Opportunity Cards: earlier records take their organization’s country
  [...S.projects, ...S.cards].forEach((x) => {
    if (!x.country) x.country = (x.project && (byId("projects", x.project) || {}).country) || ctxCountry(x.ctx) || "";
  });
  // JF-39: Opportunity Cards gained a continent (and an optional region); earlier cards take it from their country where
  // it is known, otherwise the owner chooses it on the next edit
  S.cards.forEach((x) => {
    if (x.continent == null) x.continent = CONTINENT_HINT[x.country] || "";
    if (x.region == null) x.region = "";
  });
  docsMigrate(); // project and document visibility, demo files (views/documents.js)
  reviewAuthMigrate(); // JF-56: Evidence Review Authority dates, evidence roles and reviewer assignment (below)
  filesSeed(); // JF-53: one stored file per holder; a sample file filed in two folders (views/documents.js)
  pubMigrate(); // the seeded Public project gets its approved team vote (views/publish.js)
  profileMigrate(); // pathway step rules, candidate source/audience (views/profile.js)
  // Milestones hold a list of evidence, each approved by the Steward; the project's Steward facilitates its Action Room
  S.rooms.forEach((x) => {
    (x.milestones || []).forEach((m) => {
      if (m.evs) return;
      const e = m.evidence && byId("evidence", m.evidence);
      const ok_ = e && (m.status === "Achieved" || e.review === "Approved");
      m.evs = e ? [{ ev: e.id, st: ok_ ? "Approved" : "Awaiting Steward review", by: x.lead, at: m.due || today(), ...(ok_ && e.reviewer ? { rv: e.reviewer, rvAt: m.due || today() } : {}) }] : [];
      delete m.evidence;
    });
    const pr = roomProject(x);
    (pr ? pr.stewards : []).forEach((s) => {
      if (!x.members.some((m) => m.pid === s)) x.members.push({ pid: s, role: "Facilitator", status: "Active" });
    });
  });
  // Rope Teams hold only their own documents; earlier copies of a linked Circle's documents are removed
  // (WSS clarification 6: a link is a reference, never a data copy). Protected content is ROPE_TEAM_ONLY.
  S.ropes.forEach((x) => {
    x.docs = x.docs || [];
    delete x.circleDocs;
    x.contentVis = ROPE_ONLY;
  });
  // Circle, Rope Team and Action Room relationships are explicit ObjectLinks (derived once from older fields)
  allLinks();
  // integrations are adapters with enabled / provider_status / consent_required / data_scope / purpose / last_* fields
  adaptersMigrate();
  scopeStore();
  relMigrate(); // dated claims and a past workspace for My collaborations (views/freeze.js)
  spMigrate(); // sponsor projects: earlier Open Challenges become sponsor projects, their milestones, payments and disputes (views/sponsor.js)
  // Role approvals moved into Programme admin → Users
  S.notifs.forEach((n) => {
    if (n.r === "admin" && n.p && n.p.tab === "approvals") n.p.tab = "users";
    if (n.r === "rope" && n.p && n.p.tab === "contrib") n.p.tab = "about";
  });
  // policies carry structured text; optional purposes always stay separate from the required agreement (BF-02)
  S.agreements.forEach((g) => {
    if (!g.text) g.text = polSeedText(g);
    // Riverside Participant Agreement v2: the stored wording must contain the photo clause its summary describes (JF-14)
    if (g.id === "g12" && !/Photos at Riverside/.test(g.text)) g.text = polSeedText(g);
  });
  // Purpose Compass questions are fixed (onboarding.js compassQs); earlier stored edits are dropped.
  delete S.compassQs;
  // Programme-level optional purposes are no longer configurable: earlier programme overrides are cleared.
  if (S.scopes) S.scopes.programme = {};
  // Roles have no expiry date: stored expiry dates are dropped and roles that had expired are active again.
  S.assign.forEach((a) => {
    delete a.until;
    if (a.status === "Expired") a.status = "Active";
  });
  (S.invites || []).forEach((i) => delete i.until);
  // The Trust/Data Steward, Finance Owner, AI Owner and Incident/Safety Owner bundles and their demo accounts are gone:
  // policies and products & payments belong to the Platform Administrator, release and incidents to the Organization Admin.
  const GONE_B = ["Trust/Data Steward", "Finance Owner", "AI Owner", "Incident/Safety Owner"];
  const GONE_A = ["a14", "a15", "a16", "a17"];
  S.bundles = (S.bundles || []).filter((b) => !GONE_B.includes(b.name));
  S.assign.forEach((a) => (a.bundles = (a.bundles || []).filter((b) => !GONE_B.includes(b))));
  if (S.session && GONE_A.includes(S.session.aid)) S.session = null;
  S.assign = S.assign.filter((a) => !GONE_A.includes(a.id));
  ["p14", "p15", "p16", "p17"].forEach((pid) => {
    const p = S.people.find((x) => x.id === pid && /@demo\.phoenix$/.test(x.email || ""));
    if (p && !S.assign.some((a) => a.pid === pid)) {
      S.people = S.people.filter((x) => x !== p);
      delete S.pw[pid];
    }
  });
  // Collaborator is the role's only label: resources for the role use it as their audience.
  [...S.circles, ...S.ropes, ...S.rooms].forEach((o) =>
    (o.members || []).forEach((m) => {
      if (m.role === "Partner") m.role = "Collaborator";
    }),
  );
  (S.resources || []).forEach((x) => {
    if (x.audience === "Partners") x.audience = "Collaborators";
    if (x.title === "Partner onboarding pack") x.title = "Collaborator onboarding pack";
  });
  // one default programme for self-registration (there is no programme choice)
  S.settings.defaultCtx = S.settings.defaultCtx || "c1";
  // two-person conversations (sponsor ↔ project owner)
  S.dms = S.dms || [];
  // deliverables → evidence → Learning Harvest → profile evolution
  S.evolution = S.evolution || [];
  S.rooms.forEach((x) =>
    (x.resources || []).forEach((r) => {
      if (!r.id) r.id = uid("res");
    }),
  );
  const sd = seed();
  if (!byId("rooms", "ar2")) S.rooms.push(sd.rooms.find((r) => r.id === "ar2"));
  if (S.compass.p1)
    Object.entries(sd.compass.p1).forEach(([k, v]) => {
      if (S.compass.p1[k] == null) S.compass.p1[k] = v;
    });
  S.resources = S.resources || [
    {
      id: "rs1",
      title: "Programme handbook 2026",
      kind: "Guide",
      audience: "All roles",
      status: "Published",
      by: "p7",
      desc: "How the Excelsior University runs: stages, roles and timelines.",
    },
    {
      id: "rs2",
      title: "Circle facilitation guide",
      kind: "Template guidance",
      audience: "Facilitators",
      status: "Published",
      by: "p7",
      desc: "Running sessions, recording commitments and handling concerns.",
    },
    {
      id: "rs3",
      title: "Mentor guidelines",
      kind: "Governance guidance",
      audience: "Mentors",
      status: "Published",
      by: "p7",
      desc: "Boundaries, confidentiality and when to escalate.",
    },
    {
      id: "rs4",
      title: "Evidence guidance (E0–E4)",
      kind: "Guide",
      audience: "All roles",
      status: "Published",
      by: "p7",
      desc: "What each Evidence Support Level means, with examples.",
    },
    {
      id: "rs5",
      title: "Collaborator onboarding pack",
      kind: "Guide",
      audience: "Collaborators",
      status: "Published",
      by: "p7",
      desc: "Publishing cards, mandates and joining workspaces.",
    },
    {
      id: "rs6",
      title: "Heat-mapping methods (draft)",
      kind: "Learning resource",
      audience: "Participants",
      status: "In review",
      by: "p2",
      desc: "Comparing street-level temperature methods.",
    },
  ];
  S.initiatives = S.initiatives || [
    {
      id: "iv1",
      title: "Spring 2027 urban heat cohort",
      summary:
        "Twenty new participants across three wards. Seat sponsorship is welcome; sponsors follow approved outcomes through funder-safe reports.",
      by: "p7",
      at: "2026-09-25",
      status: "Published",
    },
  ];
  S.xorg = S.xorg || [
    {
      id: "xo1",
      from: "o4",
      to: "o1",
      what: "Share GreenGrid canopy GIS layer with Excelsior University reporting",
      by: "p4",
      status: "Pending",
      at: "2026-09-30",
    },
  ];
  S.feedback = S.feedback || [];
  S.ropes.forEach((r) => {
    r.contribs = r.contribs || [
      {
        by: r.mentor,
        kind: "Guidance",
        t: "Agreed GIS layer structure with the team",
        at: "2026-09-27",
      },
    ];
  });
  S.orgTemplates = S.orgTemplates || {
    circle: "Purpose · agenda · commitments · concerns · decisions",
    room: "Charter · tasks · milestones · decisions · risks · evidence",
    categories: [
      "Volunteering",
      "Expertise",
      "Equipment",
      "Skills",
      "Livelihood",
      "Funding",
      "Learning",
      "Community action",
    ],
  };
  S.health = S.health || {
    uptime: "99.96% (30 days)",
    p95: "420 ms",
    errors: [
      {
        at: "2026-10-02T07:12",
        lvl: "Warning",
        t: "Slow query on evidence search (1.8 s)",
      },
      {
        at: "2026-10-01T19:40",
        lvl: "Error",
        t: "Email provider timeout — 3 messages retried and delivered",
      },
    ],
    alerts: [
      { rule: "Error rate > 2% for 5 min", to: "On-call email", on: true },
      { rule: "Storage > 80% of quota", to: "Platform admin", on: true },
      {
        rule: "AI provider unavailable",
        to: "Platform admin",
        on: true,
      },
    ],
  };
  S.providers = S.providers || {
    ai: {
      name: "[Model provider via AI gateway]",
      mode: "Production",
      quota: 200,
    },
    pay: { name: "Payment provider", mode: "Sandbox" },
    email: { name: "Transactional email service", mode: "Production" },
  };
  if (typeof evMigrate === "function") evMigrate(); // BF-04: evidence review / confidentiality / lifecycle / release split
}
// ---- Resources & guidance (PGA-05, FCS-02)
const AUD = {
  P: "Participants",
  F: "Facilitators",
  M: "Mentors",
  C: "Collaborators",
  S: "Sponsors",
  A: "All roles",
  T: "All roles",
};
route("resources", "any", () => {
  const r = role();
  const admin = r === "A";
  const list = S.resources.filter(
    (x) =>
      admin ||
      (x.status === "Published" &&
        (x.audience === "All roles" || x.audience === AUD[r])) ||
      x.by === myId(),
  );
  return (
    head(
      "Resources & guidance",
      "Approved guides, templates and learning resources for your role.",
      admin || ["F", "M"].includes(r)
        ? B(
            ic("upload", 16) + (admin ? "Add resource" : "Suggest a resource"),
            "resNew",
            {},
            "btn-p",
          )
        : "",
    ) +
    `${card(
      "Resources",
      list.length + " resource" + (list.length === 1 ? "" : "s") + " · " + list.filter((x) => x.status === "Published").length + " active · " + list.filter((x) => x.status === "In review").length + " in review. Published resources are approved sources for Ask PHOENIX.",
      // Content library: a Data View over the same visible list; type is the quick filter.
      dataView("resources:" + r, {
        label: "resources",
        items: list,
        search: (x) => x.title + " " + x.desc + " " + x.kind + " " + x.audience,
        quick: { label: "Type", options: [...new Set(list.map((x) => x.kind))].map((k) => [k, k]), test: (x, v) => x.kind === v },
        filters: [
          { key: "aud", label: "Audience", options: [...new Set(list.map((x) => x.audience))].map((v) => [v, v]), test: (x, v) => x.audience === v },
          { key: "st", label: "Status", options: [...new Set(list.map((x) => x.status))].map((v) => [v, v === "Published" ? "Active" : v]), test: (x, v) => x.status === v },
        ],
        sorts: [
          ["title", "Title", (a, b) => a.title.localeCompare(b.title)],
          ["kind", "Type", (a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title)],
        ],
        rowId: admin ? (x) => x.id : undefined,
        row: (x) => ({
          lead: `<span class="tile t-soft" aria-hidden="true">${ic({ Guide: "file", "Template guidance": "layers", "Governance guidance": "shield", "Learning resource": "award" }[x.kind] || "file", 18)}</span>`,
          title: h(x.title),
          sub: h(x.desc),
          meta: [ic("users", 13) + h(x.audience), h(x.kind)],
          badges: pill(x.status === "Published" ? "Active" : x.status),
          primary: admin
            ? x.status === "In review"
              ? B("Publish", "resState", { id: x.id, v: "Published" }, "btn-p btn-sm")
              : x.status === "Published"
                ? B("Unpublish", "resState", { id: x.id, v: "Unpublished" })
                : ""
            : B("Open", "resOpen", { id: x.id }),
          menu: admin && x.status === "In review" ? B(ic("x", 16) + "Reject", "resState", { id: x.id, v: "Rejected" }, "menu-i") : "",
        }),
        empty: ["file", "No resources for your role yet.", "", ""],
      })
    )}${
      r === "F"
        ? card(
            "Use-case pack: " + h(pack().name),
            "Templates you can use in this programme",
            dl([
              ["Circle template", h(S.orgTemplates.circle)],
              [WL() + " template", h(S.orgTemplates.room)],
              [
                "Opportunity categories",
                S.orgTemplates.categories.map(h).join(", "),
              ],
            ]),
            "",
            "res-pack res-pack-below",
          )
        : ""
    }`
  );
});
A.resOpen = (d) => {
  const x = byId("resources", d.id);
  modal(
    h(x.title),
    `${dl([
      ["Type", h(x.kind)],
      ["Audience", h(x.audience)],
      ["Published by", nm(x.by)],
    ])}<p class="muted">${h(x.desc)}</p>${banner("info", "", "Resources are approved sources for Ask PHOENIX once published.")}`,
  );
};
A.resNew = () => {
  clearF("res");
  modal(
    role() === "A" ? "Add resource" : "Suggest a resource",
    () =>
      `<form data-f="res" class="col fgap" novalidate>${fi("res", "title", "Title", { req: true })}${fi("res", "kind", "Type", { type: "select", req: true, opts: ["Guide", "Learning resource", "Template guidance", "Governance guidance"] })}${fi("res", "audience", "Audience", { type: "select", req: true, opts: ["All roles", "Participants", "Facilitators", "Mentors", "Collaborators", "Organization representatives", "Sponsors"] })}${fi("res", "desc", "Description", { type: "textarea", rows: 3, req: true })}<div class="field"><label class="lbl">File or link</label><input type="file" name="f" class="input res-file" accept="${uploadAccept()}"><span class="help">${uploadRuleText()}.</span></div>${role() !== "A" ? banner("info", "", "An Organization Admin reviews suggestions before they are published.") : ""}<div class="actions"><span></span><button class="btn btn-p" type="submit">${role() === "A" ? "Publish" : "Submit for review"}</button></div></form>`,
  );
};
F.res = (d, form) => {
  if (!validate("res", d, { title: ["req"], desc: ["req", ["min", 10]] }))
    return render();
  // JF-52: approved types, the programme's size limit and the malware scan
  const file = form && form.querySelector("input[type=file]")?.files?.[0];
  const chk = file && uploadCheck([file], { where: "Learning resource" });
  if (chk && !chk.pass) {
    UI.err.res = { desc: chk.msg };
    if (chk.quarantined.length) {
      UI.modal = null;
      clearF("res");
      toast(chk.msg, "err");
      return ok();
    }
    return render();
  }
  const x = {
    id: uid("rs"),
    title: d.title,
    kind: d.kind,
    audience: d.audience,
    desc: d.desc,
    by: myId(),
    status: role() === "A" ? "Published" : "In review",
  };
  S.resources.push(x);
  if (x.status === "Published")
    S.aiSources.push({ id: uid("src"), title: x.title, status: "Approved" });
  else
    S.assign
      .filter((a) => roleBase(a.role) === "A")
      .forEach((a) =>
        notify(a.pid, "Resource suggested: " + x.title, "resources"),
      );
  audit("Resource " + x.status, x.id, x.title);
  UI.modal = null;
  clearF("res");
  ok();
};
A.resState = (d) => {
  const x = byId("resources", d.id);
  x.status = d.v;
  if (d.v === "Published" && !S.aiSources.some((s) => s.title === x.title))
    S.aiSources.push({ id: uid("src"), title: x.title, status: "Approved" });
  if (d.v !== "Published")
    S.aiSources
      .filter((s) => s.title === x.title)
      .forEach((s) => (s.status = "Not approved"));
  notify(x.by, "Resource " + d.v.toLowerCase() + ": " + x.title, "resources");
  audit("Resource moderated", x.id, d.v);
  ok();
};
// ---- Sponsor initiatives (SFO-06)
A.initNew = () => {
  clearF("ini");
  modal(
    "Publish an initiative summary for sponsors",
    () =>
      `<form data-f="ini" class="col fgap" novalidate>${fi("ini", "title", "Title", { req: true })}${fi("ini", "summary", "Summary (approved for sponsor visibility)", { type: "textarea", rows: 4, req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Publish</button></div></form>`,
  );
};
F.ini = (d) => {
  if (!validate("ini", d, { title: ["req"], summary: ["req", ["min", 20]] }))
    return render();
  S.initiatives.unshift({
    id: uid("iv"),
    title: d.title,
    summary: d.summary,
    by: myId(),
    at: today(),
    status: "Published",
  });
  S.assign
    .filter((a) => a.ctx === ctxId() && roleBase(a.role) === "S")
    .forEach((a) =>
      notify(a.pid, "New initiative for sponsors: " + d.title, "home"),
    );
  audit("Sponsor initiative published", d.title, "");
  UI.modal = null;
  clearF("ini");
  ok();
};
const initiativesView = () =>
  S.initiatives
    .filter((i) => i.status === "Published")
    .map((i) =>
      card(
        h(i.title),
        "Published " + fmt(i.at) + " by " + nm(i.by),
        `<p class="muted">${h(i.summary)}</p><div class="row wrap ini-acts">${B("Approved initiatives", "go", { r: "funding", tab: "initiatives" }, "btn-p btn-sm")}</div>`,
      ),
    )
    .join('<div class="section-gap"></div>') ||
  empty("megaphone", "No initiatives published yet", "");
// ---- Cross-organization approvals (PGA-12)
const xorgView = () =>
  card(
    "Cross-organization approvals",
    "Visibility across organizations only through explicit authorisation.",
    table(
      ["Request", "From", "To", "Requested by", "Status", ""],
      S.xorg.map((x) => [
        h(x.what),
        h(S.orgs.find((o) => o.id === x.from)?.name),
        h(S.orgs.find((o) => o.id === x.to)?.name),
        nm(x.by),
        pill(x.status),
        x.status === "Pending"
          ? B("Decline", "xoDecide", { id: x.id, v: "Declined" }) +
            B(
              "Approve",
              "xoDecide",
              { id: x.id, v: "Approved" },
              "btn-p btn-sm",
            )
          : "",
      ]),
    ),
  );
A.xoDecide = (d) => {
  if (role() !== "A")
    return deny(
      "only an Organization Admin approves cross-organization activity",
    );
  const x = byId("xorg", d.id);
  x.status = d.v;
  notify(
    x.by,
    "Cross-organization request " + d.v.toLowerCase() + ": " + x.what,
    "home",
  );
  audit("Cross-organization request " + d.v, x.id, x.what);
  ok();
};
A.xoNew = () => {
  clearF("xo");
  modal(
    "Request cross-organization sharing",
    () =>
      `<form data-f="xo" class="col fgap" novalidate>${fi("xo", "to", "Share with organization", { type: "select", req: true, opts: S.orgs.filter((o) => o.id !== me().org).map((o) => [o.id, o.name]) })}${fi("xo", "what", "What would be shared, and why", { type: "textarea", rows: 3, req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Send for approval</button></div></form>`,
  );
};
F.xo = (d) => {
  if (!validate("xo", d, { to: ["req"], what: ["req", ["min", 10]] }))
    return render();
  S.xorg.push({
    id: uid("xo"),
    from: me().org,
    to: d.to,
    what: d.what,
    by: myId(),
    status: "Pending",
    at: today(),
  });
  S.assign
    .filter((a) => roleBase(a.role) === "A")
    .forEach((a) =>
      notify(a.pid, "Cross-organization request from " + me().name, "admin", {
        tab: "xorg",
      }),
    );
  audit("Cross-organization request", me().org, d.what);
  UI.modal = null;
  clearF("xo");
  toast("Sent to the Organization Admin.");
  ok();
};
// ---- MFA for administrators (PFA-01)
PUB.mfa = () => {
  const f = "mfa";
  return authWrap(
    `<span class="tile t-navy mfa-tile">${ic("lock", 22)}</span><div class="col mfa-h"><h1 class="h1">Two-step verification</h1><p class="sub">Administrator accounts need a code from your authenticator app.</p></div>${errSum(f)}<form data-f="mfa" class="col mfa-f" novalidate>${fi(f, "code", "6-digit code", { req: true, ph: "123456", auto: "one-time-code", help: "Use the code from your authenticator app." })}<button class="btn btn-p btn-block" type="submit">Verify and sign in</button></form>${L("Back to sign in", "login")}`,
  );
};
F.mfa = (d) => {
  if (
    !validate("mfa", d, {
      code: [
        "req",
        [
          "fn",
          {
            f: (v) => /^\d{6}$/.test(v),
            m: "Enter the 6 digits from your app.",
          },
        ],
      ],
    })
  )
    return render();
  if (d.code !== "123456") {
    UI.err.mfa = { code: "That code is not valid. Try again." };
    audit("MFA failed", UI.pre?.mfaPid, "", "denied");
    return render();
  }
  const p = P(UI.pre.mfaPid);
  // keep a pending "add this role to my account" request through two-step verification
  UI.pre = UI.pre.addRole ? { addRole: UI.pre.addRole } : null;
  clearF("mfa");
  startSession(p, true);
};
// ---- Mentor: contributions, feedback, suggest opportunity (MAC-05/09/11)
A.ropeContrib = (d) => {
  clearF("rcb");
  modal(
    "Record a contribution",
    () =>
      `<form data-f="rcb" class="col fgap" novalidate><input type="hidden" name="id" value="${d.id}">${fi("rcb", "kind", "Type", { type: "select", req: true, opts: ["Guidance", "Review of deliverable", "Recommendation", "Issue resolved", "Resource shared"] })}${fi("rcb", "t", "What you contributed", { type: "textarea", rows: 3, req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Save</button></div></form>`,
  );
};
F.rcb = (d) => {
  if (!validate("rcb", d, { t: ["req"] })) return render();
  const x = byId("ropes", d.id);
  if (x.mentor !== myId()) return deny("only the mentor records contributions");
  x.contribs.push({ by: myId(), kind: d.kind, t: d.t, at: today() });
  audit("Mentor contribution recorded", x.id, d.kind);
  UI.modal = null;
  clearF("rcb");
  ok();
};
A.ropeFeedback = (d) => {
  clearF("fb");
  modal(
    "Feedback to the facilitator",
    () =>
      `<form data-f="fb" class="col fgap" novalidate><input type="hidden" name="id" value="${d.id}">${fi("fb", "t", "Your feedback on outcomes and next steps", { type: "textarea", rows: 4, req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Send</button></div></form>`,
  );
};
F.fb = (d) => {
  if (!validate("fb", d, { t: ["req"] })) return render();
  const x = byId("ropes", d.id);
  S.feedback.push({ by: myId(), rope: x.id, t: d.t, at: today() });
  x.members
    .filter((m) => m.role === "Facilitator")
    .forEach((m) =>
      notify(
        m.pid,
        "Mentor feedback on " + x.name + " from " + me().name,
        "rope",
        { id: x.id, tab: "about" },
      ),
    );
  audit("Mentor feedback sent", x.id, "");
  UI.modal = null;
  clearF("fb");
  toast("Feedback sent to the facilitator.");
  ok();
};
A.suggestOpp = (d) => {
  const x = byId("ropes", d.id);
  const cs = S.cards.filter((c) => c.status === "Active" && inCtx(c));
  modal(
    "Suggest an opportunity",
    `<form data-f="sgo" class="col fgap"><input type="hidden" name="id" value="${x.id}">${fi("sgo", "pid", "Participant", { type: "select", opts: x.members.filter((m) => ["Member", "Project owner"].includes(normRole(m.role))).map((m) => [m.pid, P(m.pid).name]) })}${fi("sgo", "card", "Opportunity", { type: "select", opts: cs.map((c) => [c.id, c.kind + ": " + c.title]) })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Send suggestion</button></div></form>`,
  );
};
F.sgo = (d) => {
  const c = byId("cards", d.card);
  notify(
    d.pid,
    `${me().name} suggests an opportunity for you: ${c.title}`,
    "card",
    { id: c.id },
  );
  audit("Opportunity suggested", c.id, d.pid);
  UI.modal = null;
  toast(
    "Suggestion sent. Any introduction still goes through steward review and consent.",
  );
  ok();
};
// ---- Partner organization profile (PCP-01/02)
A.orgEdit = () => {
  const o = S.orgs.find((x) => x.id === me().org);
  UI.form.orgp = {
    name: o.name,
    profile: o.profile || "",
    web: o.web || "",
    sector: o.sector || "",
  };
  modal(
    "Organization profile",
    () =>
      `<form data-f="orgp" class="col fgap" novalidate>${fi("orgp", "name", "Organization name", { req: true })}${fi("orgp", "sector", "Sector", {})}${fi("orgp", "profile", "About the organization", { type: "textarea", rows: 4, req: true, help: "Visible to people in your programme context." })}${fi("orgp", "web", "Website", { ph: "https://" })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Save</button></div></form>`,
  );
};
F.orgp = (d) => {
  if (!validate("orgp", d, { name: ["req"], profile: ["req", ["min", 20]] }))
    return render();
  if (!["C", "A"].includes(role()))
    return deny("only an organization member edits its profile");
  const o = S.orgs.find((x) => x.id === me().org);
  Object.assign(o, {
    name: d.name,
    profile: d.profile,
    web: d.web,
    sector: d.sector,
  });
  audit("Organization profile updated", o.id, "");
  UI.modal = null;
  clearF("orgp");
  ok();
};
// ---- Org: templates (OUR-02)
F.tplOrg = (d) => {
  if (!validate("tplOrg", d, { circle: ["req"], room: ["req"], cats: ["req"] }))
    return render();
  if (role() !== "A") return deny("not permitted");
  S.orgTemplates = {
    circle: d.circle,
    room: d.room,
    categories: d.cats
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
  audit("Templates updated", ctxId(), "");
  toast("Templates saved.");
  clearF("tplOrg");
  ok();
};
const tplForm = () =>
  card(
    "Templates and categories",
    "Circle, " + WL() + " and opportunity templates for this context.",
    `<form data-f="tplOrg" class="col fgap" novalidate>${fi("tplOrg", "circle", "Circle template sections", { value: S.orgTemplates.circle, req: true })}${fi("tplOrg", "room", WL() + " template sections", { value: S.orgTemplates.room, req: true })}${fi("tplOrg", "cats", "Opportunity categories (comma-separated)", { value: S.orgTemplates.categories.join(", "), req: true })}<div class="actions"><span></span><button class="btn btn-s" type="submit">Save templates</button></div></form>`,
  );
// Contexts are no longer created from the Platform Admin screens; cohort requests stay on record.
// ---- Facilitator AI summary of a Circle (FCS-09, class B)
A.circleSummary = (d) => {
  const c = byId("circles", d.id);
  const r = adapterCall("ai", { op: "AI Circle summary" });
  if (r.state !== "OK") return aiFallback(r, "Write the summary yourself from the Circle’s records.");
  busy("Drafting a summary from authorised Circle records…", () => {
    const open = c.commitments
      .filter((x) => x.status === "Open")
      .map((x) => x.t);
    const conc = c.concerns.filter((x) => x.status === "Open").length;
    c.aiSummary = {
      by: myId(),
      at: today(),
      status: "Draft",
      text: `Messages: ${c.chat.length}. Sessions: ${c.sessions.length}. Decisions: ${c.decisions.map((x) => x.t).join("; ") || "none"}. Open commitments: ${open.join("; ") || "none"}. Unresolved concerns: ${conc}. Unresolved questions: none detected in approved records.`,
    };
    S.ai.push({
      id: uid("aj"),
      by: myId(),
      cls: "B",
      purpose: "Circle summary · " + c.name,
      sources: "Chat, sessions, decisions in " + c.id,
      consent: "Granted",
      model: S.providers.ai.name,
      status: "Draft",
      at: today(),
    });
    S.settings.aiUsed++;
    audit("AI Circle summary drafted", c.id, "Class B");
    UI.tab["ci_" + c.id] = "about";
    ok();
  });
};
A.summaryDecide = (d) => {
  const c = byId("circles", d.id);
  c.aiSummary.status = d.v;
  if (d.v === "Approved") {
    c.reflections.push({
      by: myId(),
      t: "Summary (AI-assisted, reviewed): " + c.aiSummary.text,
      at: today(),
    });
  }
  audit("AI Circle summary " + d.v, c.id, "");
  ok();
};

// JF-56: existing Reviewer bundles get an active window (sample: the current academic year); Kofi Mensah, a
// Faculty/Steward in the sample programme, also holds it, so a recusal has someone to go to; evidence gets empty role
// lists and pending items are assigned to one eligible reviewer.
function reviewAuthMigrate() {
  if (S.jf56) return;
  S.jf56 = 1;
  S.assign.forEach((a) => {
    if ((a.bundles || []).includes("Reviewer") && !bundleWin(a, "Reviewer"))
      a.bundleDates = { ...(a.bundleDates || {}), Reviewer: { from: "2026-09-01", until: "2027-08-31" } };
  });
  const k = byId("assign", "a13");
  if (k && k.ctx === "c1" && !(k.bundles || []).includes("Reviewer")) {
    k.bundles = [...(k.bundles || []), "Reviewer"];
    k.bundleDates = { ...(k.bundleDates || {}), Reviewer: { from: "2026-09-01", until: "2027-08-31" } };
  }
  S.evidence.forEach((e) => {
    ["contributors", "supervisors", "sponsors"].forEach((r) => (e[r] = e[r] || []));
    e.recusals = e.recusals || [];
    if (!("assignee" in e)) e.assignee = e.reviewer && evPending(e) ? e.reviewer : null;
    if (evPending(e) && !e.assignee) e.assignee = evPickReviewer(e);
  });
}
