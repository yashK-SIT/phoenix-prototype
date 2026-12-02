// ---------- ACTION ROOMS / WORKSPACES (E07, F07) ----------
// Leading an Action Room follows the person's role in that room: Project owner or Facilitator.
const isLead = (x) =>
  sCan("rooms", x, "lead") || (hasB("Project Lead") && memberOf(x));
// JF-46: a Collaborator (partner organization) creates directly only under a valid mandate; without one they propose.
const canCreateRoom = () =>
  ["F", "A"].includes(role()) || (role() === "C" && !!mandateOf(myId(), ctxId())) || hasB("Project Lead");
// The creator's authority basis, recorded on the workspace (JF-46).
const roomAuthority = (pr, creator) => {
  const r = role();
  const mand = mandateOf(myId(), ctxId());
  const basis = !creator
    ? "Proposal — no creation authority; an authorised creator activates it"
    : r === "A"
      ? "Organization Admin of " + ctxName(ctxId())
      : r === "F"
        ? "Faculty/Steward in " + ctxName(ctxId())
        : r === "C" && mand
          ? "Collaborator under a valid mandate: " + (mand.scope || "mandate on file") + (mand.until ? " (until " + mand.until + ")" : "")
          : hasB("Project Lead")
            ? "Project Lead authority bundle"
            : pr && pr.owner === myId()
              ? "Owner of the accepted project “" + pr.title + "”"
              : roleName(roleId(), ctxId());
  return { by: myId(), role: roleName(roleId(), ctxId()), basis, mandate: mand ? { scope: mand.scope || "", until: mand.until || "" } : null, at: now() };
};
// A project owner creates the Action Room for their own accepted project directly (no proposal step).
const ownRoomProjects = () =>
  S.projects.filter((p) => inCtx(p) && p.owner === myId() && p.status === "Accepted" && !p.room && !["Final review", "Closed"].includes(p.stage));
const canCreateRoomFor = (pr) => canCreateRoom() || (!!pr && ownRoomProjects().includes(pr));
route("rooms", "rooms", () => {
  const r = role();
  const list = S.rooms.filter(
    (x) =>
      inCtx(x) &&
      ((memberRec(x) && memberRec(x).status !== "Removed") ||
        r === "A"),
  );
  return (
    head(
      WL() + "s",
      "Execution spaces where agreed work is planned, assigned and delivered.",
      canCreateRoom()
        ? B(
            ic("plus", 16) + "Create " + WL(),
            "newRoom",
            { origin: "Institutional project" },
            "btn-p",
          )
        : ownRoomProjects().length
          ? B(ic("plus", 16) + "Create " + WL(), "newRoom", { origin: "Project" }, "btn-p")
        : r === "P" && S.settings.participantCanProposeWorkspace
          ? B(
              "Propose a " + WL(),
              "newRoom",
              { origin: "Community initiative" },
              "btn-s",
            )
          : "",
    ) +
    card("Your " + WL() + "s", "", dataView("rooms", {
      label: WL() + "s",
      items: list,
      search: (x) => [x.name, x.purpose, P(x.lead).name, roomOriginType(x), ropeHiddenId(x.origin.id) ? "" : cName(x.origin.id), wsRoleTxt("rooms", x)].join(" "),
      searchLabel: "Search " + WL() + "s",
      quick: { label: "State", options: wsOpts(list, (x) => x.state), test: (x, v) => x.state === v },
      filters: [
        { key: "role", label: "Your role", options: wsOpts(list, (x) => wsRoleTxt("rooms", x)), test: (x, v) => wsRoleTxt("rooms", x) === v },
        { key: "lead", label: "Lead", options: wsPeople(list, (x) => x.lead), test: (x, v) => x.lead === v },
        { key: "origin", label: "Origin", options: wsOpts(list, roomOriginType), test: (x, v) => roomOriginType(x) === v },
      ],
      sorts: [
        ["name", "Name", (a, b) => a.name.localeCompare(b.name)],
        ["activity", "Latest activity", (a, b) => wsLastAt(b).localeCompare(wsLastAt(a))],
        ["progress", "Progress", (a, b) => wsPct(b) - wsPct(a)],
        ["members", "Members", (a, b) => wsActive(b).length - wsActive(a).length],
      ],
      defaultSort: "name",
      row: (x) => ({
        lead: `<span class="tile t-navy" aria-hidden="true">${ic("room", 18)}</span>`,
        title: L(h(x.name), "room", { id: x.id }, "dv-link") + wsUnread(x),
        sub: h(x.purpose || ""),
        meta: [
          `Lead <b>${nm(x.lead)}</b>`,
          `Your role <b>${h(wsRoleTxt("rooms", x))}</b>`,
          ropeHiddenId(x.origin.id) ? h(ROPE_HIDDEN) : h(x.origin.type) + " · " + cName(x.origin.id),
          wsMem(x),
          wsProg(x),
        ],
        badges: pill(x.state) + ((memberRec(x) || {}).status === "Invited" ? pill("Invited") : ""),
        primary:
          (memberRec(x) || {}).status === "Invited"
            ? B(
                "Respond to invite",
                "go",
                { r: "room", id: x.id },
                "btn-p btn-sm",
              )
            : L("Open", "room", { id: x.id }, "btn btn-s btn-sm"),
      }),
      empty: ["room", "No " + WL() + "s yet.", "Execution spaces appear here when you are invited to one or one is created for your project.", ""],
    }))
  );
});
// Primary origin (WSS clarification 6): exactly one, chosen at creation. It can be the object the button was pressed
// on (a Circle, Rope Team, Opportunity Card or Match Brief), an accepted project, a learning pathway, or a direct
// institutional / community initiative that already has its own mandate. Other objects can be linked afterwards.
const NR_PATHWAY = "_pathway";
const NR_NONE = "_none";
const NR_OBJ = "obj:";
const nrProjects = () =>
  canCreateRoom()
    ? S.projects.filter((p) => inCtx(p) && p.status === "Accepted" && !p.room && !["Final review", "Closed"].includes(p.stage))
    : ownRoomProjects();
const nrOtherOrigins = () =>
  canCreateRoom() || S.settings.participantCanProposeWorkspace
    ? [
        [NR_PATHWAY, "Learning pathway"],
        [NR_NONE, "Direct institutional or community initiative (existing mandate)"],
      ]
    : [];
// The object the button was pressed on, when it is not a project (projects are listed in their own right).
const nrSource = (oid) => {
  const k = objKind(oid);
  return k && k !== "projects" ? [k, byId(k, oid)] : null;
};
const nrOriginOpts = (oid) => {
  const src = nrSource(oid);
  return [
    ...(src ? [[NR_OBJ + oid, OBJ_LABEL(src[0]) + " · " + objName(oid)]] : []),
    ...nrProjects().map((p) => [p.id, "Project · " + p.title + " (" + P(p.owner).name + ")"]),
    ...nrOtherOrigins(),
  ];
};
// The project behind the chosen origin, if any: the project itself, or the project its source space belongs to.
const nrProjectFor = (v) => {
  if (!v) return null;
  if (v.startsWith(NR_OBJ)) {
    const src = nrSource(v.slice(NR_OBJ.length));
    const pr = src && byId("projects", src[1].project);
    return pr && !pr.room && pr.status === "Accepted" ? pr : null;
  }
  return byId("projects", v) || null;
};
const nrInvitable = (v) => {
  const src = v && v.startsWith(NR_OBJ) ? nrSource(v.slice(NR_OBJ.length)) : null;
  return eligiblePeople([myId()], ["P", "F", "M", "C", "A"]).map((p) => ({ ...p, sub: p.sub + (src && SPACE_KINDS.includes(src[0]) && memberOf(src[1], p.pid) && src[0] !== "ropes" ? " · in " + (src[1].name || "") : "") }));
};
A.newRoom = (d) => {
  clearF("nr");
  mselReset("nr", "inv");
  const opts = nrOriginOpts(d.oid);
  const p0 = byId("projects", d.project);
  const def = nrSource(d.oid)
    ? NR_OBJ + d.oid
    : p0 && opts.some(([v]) => v === p0.id)
      ? p0.id
      : d.origin === "Learning pathway"
        ? NR_PATHWAY
        : opts.some(([v]) => v === NR_NONE) && d.origin !== "Project"
          ? NR_NONE
          : nrProjects().length === 1
            ? nrProjects()[0].id
            : "";
  const pr = nrProjectFor(def);
  UI.form.nr = { name: pr ? pr.title + " — execution" : "", project: def };
  modal(
    (canCreateRoom() || canCreateRoomFor(pr) ? "Create " : "Propose ") + (/^[aeiou]/i.test(WL()) ? "an " : "a ") + WL(),
    () => {
      const v = fv("nr", "project");
      const cp = nrProjectFor(v);
      const creator = canCreateRoomFor(cp);
      return `<form data-f="nr" class="col" style="gap:14px" novalidate><input type="hidden" name="oid" value="${h(d.oid || "")}"><input type="hidden" name="otype" value="${h(d.origin || "")}"><input type="hidden" name="via" value="${h(d.via || "")}">
 ${opts.length ? fi("nr", "project", "Primary origin", { type: "select", req: true, ph: "Choose what this " + WL() + " comes from", opts, ch: "nrProject", help: "One Primary Origin. Other Circles, Rope Teams, projects or cards can be linked afterwards, by reference." }) : banner("warn", "No origin available", "There is no object you can start an " + WL() + " from.")}
 ${v === NR_NONE ? fi("nr", "mandate", "Mandate and accountable owner", { req: true, ph: "e.g. 90-Day AI Resilience Pilot approved by the University Leadership Team, owner Prof. N. Shah", help: "Direct creation needs an existing mandate: a leadership or board decision, grant commitment or community-authorised programme. No Opportunity Card or Match Brief is needed." }) : ""}
 ${projBrief(cp)}${fi("nr", "name", "Name", { req: true })}${fi("nr", "purpose", "Purpose / charter", { type: "textarea", rows: 3, req: true })}${fi("nr", "outcome", "Expected outcome", { type: "textarea", rows: 3, req: true })}
 ${docCreateField("nr", "rooms")}
 ${msel("nr", "inv", "Invite people (optional)", nrInvitable(v), [], { help: "Linking adds no one. Members of the origin are not added automatically; each person you choose is invited and must accept." })}
 ${d.via ? banner("info", "Origin metadata only", "This " + WL() + " records the introduction as its origin: who was introduced, when, and from which opportunity. The Match Brief’s fit notes, gaps and source records are not copied, and the other person joins only if they accept the invitation.") : ""}
 ${cp && !canCreateRoom() ? banner("info", "", "You lead this " + WL() + " as project owner. Your project’s Steward joins as facilitator to validate milestones.") : ""}
 ${!creator ? banner("info", "Proposal", "An authorised Faculty/Steward, Project Lead, Collaborator or Organization Admin activates it.") : ""}
 <div class="actions"><span></span><button class="btn btn-p" type="submit" ${opts.length ? "" : "disabled"}>${creator ? "Create" : "Propose"}</button></div></form>`;
    },
  );
};
A.nrProject = (d, el) => {
  const pr = nrProjectFor(el.value);
  const f = {};
  new FormData(el.form).forEach((v, k) => k !== "inv" && (f[k] = v));
  if (pr) f.name = pr.title + " — execution";
  UI.form.nr = f;
  render();
};
F.nr = (d, form) => {
  if (
    !validate("nr", d, {
      project: [
        ["req", "Choose the primary origin."],
        ["fn", { f: (v) => nrOriginOpts(d.oid).some(([o]) => o === v), m: "Choose one of the listed origins." }],
      ],
      name: ["req"],
      purpose: ["req"],
      outcome: ["req"],
      ...(d.project === NR_NONE ? { mandate: ["req"] } : {}),
    })
  )
    return render();
  const files = docTake("nr", form);
  if (!files) return render();
  const flags = [];
  const introVias = [];
  const src = d.project.startsWith(NR_OBJ) ? nrSource(d.project.slice(NR_OBJ.length)) : null;
  const pr = nrProjectFor(d.project);
  const origin = src
    ? { type: d.otype && !["Project", "Institutional project", "Community initiative"].includes(d.otype) ? d.otype : OBJ_LABEL(src[0]), id: src[1].id }
    : pr
      ? { type: "Project", id: pr.id }
      : d.project === NR_PATHWAY
        ? { type: "Learning pathway", id: null }
        : { type: "Institutional or community initiative", id: null, basis: d.mandate, by: myId() };
  const creator = canCreateRoomFor(pr);
  const st = !creator ? "Proposed" : flags.length ? "Pending approval" : "Active";
  const x = {
    id: uid("ar"),
    ctx: ctxId(),
    name: d.name,
    purpose: d.purpose,
    charter: d.purpose,
    outcome: d.outcome,
    lead: pr ? pr.owner : myId(),
    origin,
    mandate: d.project === NR_NONE ? d.mandate : null,
    // JF-46: who created it, on what authority, and who approved it (null until it is activated)
    authority: roomAuthority(pr, creator),
    approval: st === "Active" ? { by: myId(), at: now(), how: "Activated directly by an authorised creator" } : null,
    related: pr ? [pr.id] : [],
    state: st,
    flags,
    members: [{ pid: pr ? pr.owner : myId(), role: "Project owner", status: "Active" }],
    chat: [],
    joinReqs: [],
    tasks: [],
    milestones: [],
    decisions: [],
    risks: [],
    deps: [],
    resources: [],
    wins: [],
    changes: [],
    returns: [],
    links: [],
    final: null,
  };
  if (!x.members.some((m) => m.pid === myId()))
    x.members.push({ pid: myId(), role: defaultSpaceRole(role()) === "Observer" ? "Member" : defaultSpaceRole(role()), status: "Active" });
  // The project's Steward joins as facilitator: they review contributions and validate milestones.
  if (pr)
    pr.stewards.forEach((s) => {
      if (!x.members.some((m) => m.pid === s)) x.members.push({ pid: s, role: "Facilitator", status: "Active" });
    });
  // Only the people chosen here are invited. Circle or Rope Team members are never added because of a link.
  // JF-46: each one goes through the join rules, so external and institutional invitees need a valid mandate and,
  // where the rule says so, explicit approval before they are invited.
  const joins = { refused: [], pending: [] };
  const noteJoin = (pid, r) => r.res !== "invited" && joins[r.res].push(P(pid).name + (r.res === "refused" ? " (" + r.why + ")" : ""));
  [].concat(d.inv || []).filter((pid) => !x.members.some((m) => m.pid === pid)).forEach((pid) => {
    const rl = defaultSpaceRole(ctxRole(pid, x.ctx)) === "Observer" ? "Member" : defaultSpaceRole(ctxRole(pid, x.ctx));
    noteJoin(pid, roomJoin(x, pid, joinCaseFor(pid, x.ctx, rl), rl, {}, true));
  });
  if (pr && pr.pendingCollab) {
    pr.pendingCollab.forEach((pc) => {
      if (pc.match) introVias.push("mb:" + pc.match);
      if (x.members.some((m) => m.pid === pc.pid)) return;
      const extra = { label: pc.req, req: pc.req, contrib: pc.contrib, match: pc.match };
      // an internal collaborator found through a consented Match Brief is invited; an external one takes the external rule
      if (isExternal(pc.pid, x.ctx)) noteJoin(pc.pid, roomJoin(x, pc.pid, JOIN_EXT, "Member", extra, true));
      else x.members.push({ pid: pc.pid, role: "Collaborator", status: "Invited", join: { kind: JOIN_PLAIN, basis: "Consented Match Brief", mandate: null, by: myId(), at: now() }, ...extra });
    });
    pr.pendingCollab = [];
  }
  S.rooms.push(x);
  x.docs = [];
  docAttach(x.docs, files, d.docVis, pr ? pr.id : null);
  // an introduction or direct collaboration that led here records Create New Workspace now the room exists
  [d.via, ...introVias].filter(Boolean).forEach((v) => introCreated(v, x));
  if (src) {
    addLink("rooms", x.id, src[0], src[1].id, "originated-from", true);
    if (SPACE_KINDS.includes(src[0])) sysMsg(src[1], "Linked " + WL() + " created: " + x.name + ". Nothing from here was copied, and no one was added automatically.");
  }
  if (pr) addLink("rooms", x.id, "projects", pr.id, src ? "executes" : "originated-from", !src);
  if (pr && !pr.room) {
    pr.room = x.id;
    if (st === "Active") {
      pr.history.push({ at: today(), t: WL() + " created and linked by " + me().name });
      // the project starts here, or moves here when this room was created to receive it (journey.js)
      projRoomCreated(pr, "rooms", x);
      pr.stewards
        .filter((s) => s !== myId())
        .forEach((s) => notify(s, me().name + " created the " + WL() + " for “" + pr.title + "”. You are its facilitator.", "room", { id: x.id }));
    }
  }
  if (st !== "Active")
    S.assign
      .filter((a) => a.ctx === ctxId() && ["F", "A"].includes(roleBase(a.role)))
      .forEach((a) => notify(a.pid, `${WL()} ${st.toLowerCase()}: ${x.name}`, "room", { id: x.id }));
  x.members.filter((m) => m.status === "Invited").forEach((m) => notify(m.pid, "Invitation to join " + x.name, "room", { id: x.id }));
  audit(WL() + " " + st, x.id, "Primary origin: " + origin.type + (origin.id ? " " + origin.id : origin.basis ? " — " + origin.basis : "") + " · authority: " + x.authority.basis);
  UI.modal = null;
  clearF("nr");
  mselReset("nr", "inv");
  save();
  go("room", { id: x.id });
  if (joins.refused.length || joins.pending.length)
    toast(
      [joins.pending.length ? "Waiting for approval: " + joins.pending.join(", ") + "." : "", joins.refused.length ? "Not invited: " + joins.refused.join("; ") + "." : ""].filter(Boolean).join(" "),
      joins.refused.length ? "warn" : "ok",
    );
};
route("room", "rooms", () => {
  const x = byId("rooms", UI.p.id);
  if (!x) return empty("room", "Not found", "");
  const r = role();
  const isM = memberOf(x);
  const lead = isLead(x) || r === "A";
  const canReview = sCan("rooms", x, "review") || r === "A";
  const canPropose = sCan("rooms", x, "propose");
  const myM = memberRec(x);
  // an authorised creator reviews a proposed Action Room before it has members of their own
  const reviewing = ["Proposed", "Pending approval"].includes(x.state) && canCreateRoom() && inCtx(x);
  // JF-19: a room you have no part in is hidden: same answer as a missing one. (Was `!r === "A"`, always false, so
  // any signed-in person could open any room by its link.) The project owner keeps access to their project's room.
  if (!isM && !(myM && myM.status === "Invited") && r !== "A" && !msIsSteward(x) && !reviewing && roomProject(x)?.owner !== myId())
    return notFound("room", "Not found", "Not a member of this " + WL());
  if (myM && myM.status === "Invited")
    return (
      head(h(x.name), "You are invited to this " + WL()) +
      card(
        "",
        "",
        `<p>${h(x.charter)}</p>${
          myM.req
            ? `<div class="ws-gap">${dl([
                [
                  "Project",
                  cName(
                    (S.projects.find((p) => p.room === x.id) || {}).id || "",
                  ) || "—",
                ],
                ["Requirement you were matched to", h(myM.req)],
                ["Expected contribution", h(myM.contrib || "—")],
                ["Lead", nm(x.lead)],
              ])}</div>${banner("info", "", "You can accept or decline without obligation. If you accept, you join with this defined responsibility and submit contributions for Faculty/Steward review.")}`
            : ""
        }<div class="row ws-acts">${B("Decline", "roomInvite", { id: x.id, v: "Removed" })}${B("Accept", "roomInvite", { id: x.id, v: "Active" }, "btn-p btn-sm")}</div>`,
      )
    );
  const ro = x.state !== "Active";
  const pr = S.projects.find((p) => p.room === x.id);
  x.updates = x.updates || [];
  x.contribs = x.contribs || [];
  x.links = x.links || [];
  x.chat = x.chat || [];
  const pendC = x.contribs.filter((c) => c.status === "Submitted").length;
  // Sponsor projects add payment status and disputes for the project owner(s) and Organization Admins (sponsor.js)
  const spP = spOfRoom(x);
  const spFinH = !!spP && (spOwner(spP) || r === "A");
  const t = subnav(
    "ar_" + x.id,
    [
      ["overview", "Overview"],
      [
        "plan",
        "Tasks & milestones",
        x.tasks.filter((k) => k.status === "Proposed").length || null,
      ],
      ["chat", "Threaded discussion", isM && unreadIn(x) ? unreadIn(x) : null],
      ["contribs", "Contributions", pendC || null],
      spFinH && ["pay", "Payments", spPays(x).filter((y) => y.status === "Due").length || null],
      spFinH && ["dsp", "Disputes", spDsps(x).filter(dspOpen).length || null],
      ["dec", "Decisions"],
      ["risk", "Risks & dependencies"],
      ["change", "Changes", x.changes.length || null],
      ["ev", "Evidence"],
      ["members", "Members"],
      ["about", "Charter & lineage"],
    ],
    UI.p.tab,
    {
      label: WL() + " sections",
      icons: { overview: "grid" },
      groups: [
        ["", "", ["overview"]],
        ["Work", "grid", ["plan", "contribs", "pay", "dsp"]],
        ["Conversation", "message", ["chat"]],
        ["Decisions & records", "layers", ["dec", "risk", "change", "ev"]],
        ["People & charter", "users", ["members", "about"]],
      ],
    },
  );
  let body = "";
  const own = (o) => o.owner === myId();
  if (t.cur === "overview") body = roomOverview(x, pr, lead, ro);
  if (t.cur === "contribs") body = roomContribs(x, lead, ro);
  if (t.cur === "pay") body = spPayTab(x, spP);
  if (t.cur === "dsp") body = spDspTab(x, spP);
  if (t.cur === "chat")
    body =
      `<div class="ws-split ws-chat"><div class="ws-main"><div class="row wrap chatbar"><span class="cap">Threaded discussion for members of this ${WL()} — not real-time chat. ${isM ? L("Open in Messages", "messages", { c: x.id, k: "rooms" }) : ""}</span></div>` +
      chatThread("rooms", x, { embedded: true }) +
      `</div><aside class="ws-rail hide-md" aria-label="Members">${wsTeamCard("rooms", x)}</aside></div>`;
  if (t.cur === "plan")
    body = `<div class="g12">${roomFlowBanner(x)}<div class="c12">${taskBoard(x, lead, ro)}</div>
 <div class="c12">${msCard(x, isM, lead, ro)}</div></div>`;
  if (t.cur === "dec")
    body = card(
      "Decisions",
      "Draft → Proposed → Approved → Superseded → Closed",
      dataView("ar:dec:" + x.id, {
        label: "decisions",
        items: x.decisions,
        search: (k) => k.t + " " + P(k.owner).name,
        quick: { label: "State", options: wsOpts(x.decisions, (k) => k.state), test: (k, v) => k.state === v },
        filters: [{ key: "owner", label: "Owner", options: wsPeople(x.decisions, (k) => k.owner), test: (k, v) => k.owner === v }],
        sorts: [["t", "Decision", (a, b) => a.t.localeCompare(b.t)], ["state", "State", (a, b) => a.state.localeCompare(b.state)]],
        dense: true,
        row: (k) => ({
          lead: `<span class="av sm" title="${nm(k.owner)}">${ini(k.owner)}</span>`,
          title: h(k.t),
          // JF-53: a decision can hold files (uploaded, or filed by reference from elsewhere in the project)
          meta: [
            "Owner " + nm(k.owner),
            (() => {
              const pr = roomProject(x);
              const n = (k.files || []).length;
              const lab = ic("folder", 12) + (n ? n + " file" + (n === 1 ? "" : "s") : "Files");
              return pr && docCanOpen(pr) ? L(lab, "documents", { id: pr.id, f: "room", s: "dc", it: k.id }, "lnk") : n ? lab : "";
            })(),
          ],
          badges: pill(k.state),
          menu:
            !ro && lead
              ? `<span class="menu-h">Move to</span>` +
                ["Proposed", "Approved", "Superseded", "Closed"]
                  .filter((s) => s !== k.state)
                  .map((s) =>
                    B(s, "itemState", {
                      r: x.id,
                      k: "decisions",
                      id: k.id,
                      v: s,
                    }, "menu-i", 'role="menuitem"'),
                  )
                  .join("")
              : "",
        }),
        empty: ["check", "No decisions recorded yet", "Decisions move from Draft to Proposed, Approved, Superseded and Closed.", ""],
      }),
      !ro && canPropose
        ? B(
            ic("plus", 14) + "Record decision",
            "roomItem",
            { r: x.id, k: "decisions" },
            "btn-p btn-sm",
          )
        : "",
    );
  if (t.cur === "risk")
    body = `<div class="g12">${card(
      "Risks and issues",
      "Open → Mitigated / Accepted / Escalated → Closed",
      dataView("ar:risk:" + x.id, {
        label: "risks",
        items: x.risks,
        search: (k) => k.t + " " + P(k.owner).name,
        quick: { label: "State", options: wsOpts(x.risks, (k) => k.state), test: (k, v) => k.state === v },
        filters: [{ key: "owner", label: "Owner", options: wsPeople(x.risks, (k) => k.owner), test: (k, v) => k.owner === v }],
        sorts: [["t", "Risk", (a, b) => a.t.localeCompare(b.t)], ["state", "State", (a, b) => a.state.localeCompare(b.state)]],
        dense: true,
        row: (k) => ({
          lead: `<span class="tile t-soft" aria-hidden="true">${ic("alert", 16)}</span>`,
          title: h(k.t),
          meta: ["Owner " + nm(k.owner)],
          badges: pill(k.state),
          menu:
            !ro && (lead || own(k))
              ? `<span class="menu-h">Move to</span>` +
                ["Mitigated", "Accepted", "Escalated", "Closed"]
                  .filter((s) => s !== k.state)
                  .map((s) =>
                    B(s, "itemState", { r: x.id, k: "risks", id: k.id, v: s }, "menu-i", 'role="menuitem"'),
                  )
                  .join("")
              : "",
        }),
        empty: ["alert", "No risks recorded", "Add a risk or issue so it has an owner and a state.", ""],
      }),
      !ro && canPropose
        ? B(
            ic("plus", 14) + "Add risk",
            "roomItem",
            { r: x.id, k: "risks" },
            "btn-p btn-sm",
          )
        : "",
      "c12",
    )}${card(
      "Dependencies",
      "The dependent activity, resource or party and its status.",
      dataView("ar:deps:" + x.id, {
        label: "dependencies",
        items: x.deps,
        search: (k) => k.t + " " + k.on,
        quick: { label: "State", options: wsOpts(x.deps, (k) => k.state), test: (k, v) => k.state === v },
        sorts: [["t", "Dependency", (a, b) => a.t.localeCompare(b.t)], ["state", "State", (a, b) => a.state.localeCompare(b.state)]],
        dense: true,
        row: (k) => ({
          lead: `<span class="tile t-soft" aria-hidden="true">${ic("link", 16)}</span>`,
          title: h(k.t),
          meta: ["On " + h(k.on)],
          badges: pill(k.state, { Blocked: "p-red", Resolved: "p-green" }[k.state]),
          menu:
            !ro && lead
              ? `<span class="menu-h">Move to</span>` +
                ["Open", "Confirmed", "Blocked", "Resolved"]
                  .filter((s) => s !== k.state)
                  .map((s) =>
                    B(s, "itemState", { r: x.id, k: "deps", id: k.id, v: s }, "menu-i", 'role="menuitem"'),
                  )
                  .join("")
              : "",
        }),
        empty: ["link", "No dependencies recorded", "Record the activities, resources or parties this work depends on.", ""],
      }),
      !ro && lead
        ? B(
            ic("plus", 14) + "Add dependency",
            "roomItem",
            { r: x.id, k: "deps" },
            "btn-s btn-sm",
          )
        : "",
      "c12",
    )}</div>`;
  if (t.cur === "change")
    body = card(
      "Changes",
      "Ordinary changes (tasks, schedule, resources) are decided by the project lead. Protected changes (charter, outcome, membership, milestones, evidence rules) need a Faculty/Steward or Organization Admin. Proposed → Reviewed → Approved → In Implementation → Completed → Closed.",
      x.changes
        .map(
          (c) =>
            `<article class="co-item"><header class="co-h"><span class="tile t-soft" aria-hidden="true">${ic("layers", 16)}</span><b>${h(c.title)}</b>${pill(c.kind === "Ordinary" ? "Ordinary change" : "Protected change", c.kind === "Ordinary" ? "p-grey" : "p-purple")}${pill(c.state)}</header>${dl(
              [
                ["Context", h(c.context)],
                ["Intended change", h(c.intended)],
                ["Stakeholders", h(c.stakeholders)],
                ["Success conditions", h(c.success || "—")],
                ["Risks / dependencies", h(c.risks || "—")],
                [
                  "Version",
                  "v" +
                    c.ver +
                    " · " +
                    c.history
                      .map(
                        (v) => "v" + v.ver + " " + nm(v.by) + ": " + h(v.why),
                      )
                      .join(" · "),
                ],
              ],
            )}<div class="row wrap co-acts">${!ro ? { Proposed: canReview && B("Mark reviewed", "coState", { r: x.id, id: c.id, v: "Reviewed" }), Reviewed: (r === "F" || r === "A") && B("Approve", "coState", { r: x.id, id: c.id, v: "Approved" }, "btn-p btn-sm"), Approved: lead && B("Start implementation", "coState", { r: x.id, id: c.id, v: "In Implementation" }), "In Implementation": lead && B("Mark completed", "coState", { r: x.id, id: c.id, v: "Completed" }), Completed: lead && B("Close", "coState", { r: x.id, id: c.id, v: "Closed" }) }[c.state] || "" : ""}${!ro && canPropose && !["Completed", "Closed"].includes(c.state) ? B("Revise (new version)", "coRevise", { r: x.id, id: c.id }) : ""}</div></article>`,
        )
        .join("") ||
        empty(
          "layers",
          "No changes proposed",
          "Compose a structured, versioned record of an intended change.",
        ),
      !ro && canPropose
        ? B(
            ic("plus", 14) + "Propose a change",
            "coNew",
            { r: x.id },
            "btn-p btn-sm",
          )
        : "",
    );
  if (t.cur === "ev") {
    const ev = S.evidence.filter(
      (e) =>
        e.linked.includes(x.id) &&
        (e.owner === myId() ||
          e.review === "Approved" ||
          r === "F" ||
          canReview ||
          hasB("Reviewer") ||
          e.vis === "Room"),
    );
    body = card(
      "Evidence linked to this " + WL(),
      "",
      dataView("ar:ev:" + x.id, {
        label: "evidence items",
        items: ev,
        search: (e) => [e.title, e.type, e.level, e.review, e.release].join(" "),
        quick: { label: "Review", options: wsOpts(ev, (e) => e.review), test: (e, v) => e.review === v },
        filters: [
          { key: "type", label: "Type", options: wsOpts(ev, (e) => e.type), test: (e, v) => e.type === v },
          { key: "level", label: "Level", options: wsOpts(ev, (e) => e.level), test: (e, v) => e.level === v },
        ],
        sorts: [["title", "Title", (a, b) => a.title.localeCompare(b.title)], ["review", "Review", (a, b) => String(a.review).localeCompare(String(b.review))]],
        row: (e) => ({
          lead: `<span class="tile t-soft" aria-hidden="true">${ic("file", 16)}</span>`,
          title: L(h(e.title), "evidence", { id: e.id }, "dv-link"),
          meta: [h(e.type), "Release " + h(e.release)],
          badges: pill(e.level, "p-navy") + pill(e.review),
        }),
        empty: ["file", "No evidence linked yet", "Evidence uploaded for this " + WL() + " appears here.", ""],
      }),
      !ro && canPropose
        ? B(
            ic("upload", 14) + "Upload evidence",
            "go",
            { r: "newevidence", link: x.id },
            "btn-p btn-sm",
          )
        : "",
    );
  }
  if (t.cur === "members")
    body = card(
      "Members and join approvals",
      "Risk- and authority-based join rules apply.",
      table(
        ["Member", "Role in this " + WL(), "Status", ""],
        x.members.map((m, i) => {
          const sr = m.pid === x.lead ? "Project owner" : normRole(m.role);
          return [
            nm(m.pid) +
              ` <span class="cap">${h(roleName(ctxRole(m.pid, x.ctx), x.ctx) || "")}${m.label ? " · " + h(m.label) : ""}</span>` +
              (m.join && m.join.kind !== JOIN_PLAIN ? `<div class="cap">Joined on: ${h(m.join.basis)}${m.join.mandate ? " · mandate: " + mandateText(m.join.mandate) : ""}${m.join.approvedBy ? " · approved by " + nm(m.join.approvedBy) : ""}</div>` : ""),
            lead && m.pid !== x.lead && !ro && m.status === "Active"
              ? roleSelect(
                  "memRole",
                  { kind: "rooms", c: x.id, i },
                  sr,
                  "Role of " + P(m.pid).name,
                )
              : h(roleLabel(sr)) +
                (m.req
                  ? `<div class="cap">Responsibility: ${h(m.req)}</div>`
                  : ""),
            pill(m.status),
            lead && m.pid !== x.lead && !ro && m.status !== "Removed"
              ? CB(
                  "Remove",
                  "roomMem",
                  { r: x.id, i, v: "Removed" },
                  "Remove " +
                    P(m.pid).name +
                    " from this " +
                    WL() +
                    "? Their contributions stay in the record.",
                )
              : "",
          ];
        }),
      ) +
        `<h3 class="h3 ws-subh">Join requests</h3><p class="cap">External and institutional invitees need a valid mandate on file; elevated cases need explicit approval by a Faculty/Steward or Organization Admin who did not ask. Refusals are recorded.</p>` +
        table(
          ["Person", "Join case", "Status", "Note", ""],
          x.joinReqs.map((j) => [
            nm(j.pid) + (j.by ? `<div class="cap">Asked by ${nm(j.by)}${j.at ? " · " + fmt(j.at.slice(0, 10)) : ""}</div>` : ""),
            h(j.kind),
            pill(j.status) + (j.decidedBy ? `<div class="cap">${nm(j.decidedBy)} · ${fmt(j.decidedAt.slice(0, 10))}</div>` : ""),
            h(j.note || "") + (j.mandate ? `<div class="cap">Mandate: ${mandateText(j.mandate)}</div>` : ""),
            j.status === "Pending" && (r === "F" || r === "A") && j.by !== myId()
              ? B("Decline", "joinDecide", {
                  r: x.id,
                  id: j.id,
                  v: "Declined",
                }) +
                B(
                  "Approve",
                  "joinDecide",
                  { r: x.id, id: j.id, v: "Approved" },
                  "btn-p btn-sm",
                )
              : "",
          ]),
        ),
      !ro && lead
        ? B(
            ic("plus", 14) + "Invite or add",
            "roomInviteNew",
            { r: x.id },
            "btn-p btn-sm",
          )
        : "",
    );
  if (t.cur === "about")
    body = `<div class="g12">${card("Charter", "", dl([["Purpose / charter", h(x.charter)], ["Expected outcome", h(x.outcome || "—")], ["Lead", nm(x.lead)], ["State", pill(x.state)], x.flags.length && ["Approval flags", x.flags.map(h).join(", ")], ["Primary origin", primaryLink(x.id) ? OBJ_LABEL(primaryLink(x.id).target_type) + " · " + relLink(primaryLink(x.id).target_id) : originLink(x)], x.mandate && ["Mandate", h(x.mandate)], ["Created by · authority", x.authority ? nm(x.authority.by) + " · " + h(x.authority.role) + '<div class="cap">' + h(x.authority.basis) + (x.authority.at ? " · " + fmt(x.authority.at.slice(0, 10)) : "") + "</div>" : '<span class="cap">Not recorded (created before authority was recorded)</span>'], x.activation && ["Activated by", nm(x.activation.by) + '<div class="cap">' + h(x.activation.basis) + " · " + fmt(x.activation.at.slice(0, 10)) + "</div>"], ["Approved by", x.approval ? nm(x.approval.by) + '<div class="cap">' + h(x.approval.how) + " · " + fmt(x.approval.at.slice(0, 10)) + "</div>" : ["Proposed", "Pending approval"].includes(x.state) ? '<span class="cap">Awaiting ' + (x.state === "Proposed" ? "activation by an authorised creator" : "Faculty/Steward or Organization Admin approval") + "</span>" : '<span class="cap">Not recorded</span>'], ["Related objects (linked by reference)", linksOf(x.id).filter((l) => !l.primary || l.source_id !== x.id).map((l) => relLink(linkOther(l, x.id)) + ' <span class="cap">' + h(l.source_id === x.id ? linkTypeLabel(l.link_type) : LINK_INVERSE[l.link_type]) + "</span>").join("<br>") || "—"], ["Sponsors", spP ? spWho(spP) + " sees this " + WL() + "’s sponsor milestones, payments and disputes only; never a member" : "Never members because of funding"], ["Linked learning activities and records", x.links.map((l) => pill(l.type, "p-grey") + " " + h(l.label)).join("<br>") || "—"]]), !ro && isM ? B(ic("link", 14) + "Link by reference", "roomLink", { r: x.id }) : "", "c7")}
 ${card("Lifecycle", "Draft · Proposed · Pending approval · Active · Closed", `<div class="col" style="gap:8px">${x.state === "Proposed" && canCreateRoom() ? B("Activate", "roomState", { r: x.id, v: x.flags.length ? "Pending approval" : "Active" }, "btn-p btn-sm") + B("Decline (back to Draft)", "roomDecline", { r: x.id }) : ""}${x.state === "Proposed" && !canCreateRoom() ? '<p class="cap">Proposed. An authorised Faculty/Steward, Project Lead, Collaborator or Organization Admin activates it.</p>' : ""}${x.state === "Pending approval" && (r === "F" || r === "A") ? B("Approve activation", "roomState", { r: x.id, v: "Active" }, "btn-p btn-sm") + B("Decline (back to Draft)", "roomDecline", { r: x.id }) : ""}${x.state === "Draft" && isM ? B("Re-propose", "roomState", { r: x.id, v: "Proposed" }) : ""}${x.declineReason ? banner("warn", "Approval declined", h(x.declineReason)) : ""}${!ro && isM ? B(ic("sparkle", 14) + "Start a Learning Harvest", "newHarvest", { scope: x.id }) : ""}${x.state === "Active" && lead ? B(ic("refresh", 14) + "Continue to a new cycle", "roomContinue", { r: x.id }) : ""}${x.state === "Active" && lead && !pr ? B("Close " + WL(), "roomClose", { r: x.id }) : ""}<p class="cap">Closing or continuing starts a Learning Harvest for this cycle. A person completes it; nothing is harvested automatically.</p>${pr ? `<p class="cap">Final deliverables are submitted from the Overview tab or the ${L("project", "project", { id: pr.id })}. Backward movement is on the Overview tab.</p>` : ""}</div>`, "", "c5")}
 ${returnsCard(x) ? `<div class="c12">${returnsCard(x)}</div>` : ""}</div>`;
  const acts =
    spaceEditBtn("rooms", x) +
    (isM
        ? L(
            ic("message", 16) + "Open in Messages",
            "messages",
            { c: x.id, k: "rooms" },
            "btn btn-s",
          ) +
            (x.state === "Active" && (lead || canPropose)
              ? B(
                  ic("plus", 16) + (lead ? "Create task" : "Propose task"),
                  "roomItem",
                  { r: x.id, k: "tasks" },
                  "btn-p",
                )
              : "")
        : "");
  // the space header, its facts and the project journey live in Overview; other sections get a one-line context bar
  if (t.cur === "overview") body = spaceHead("rooms", x, h(x.purpose), null, acts) + roleNote("rooms", x) + linkStrip("rooms", x) + body;
  else body = wsBar("rooms", x, acts) + body;
  // approval / proposal states carry their own actions, so they stay above the sections
  return (
    crumbsHtml([[WL() + "s", "rooms"], [h(x.name)]]) +
    (x.state === "Pending approval"
      ? banner(
          "warn",
          "Awaiting approval",
          "This " +
            WL() +
            " needs approval because it: " +
            x.flags.map(h).join(", ") +
            ". " +
            (r === "F" || r === "A"
              ? 'You can approve or decline activation.<span class="row wrap ws-banact">' +
                B(
                  "Approve activation",
                  "roomState",
                  { r: x.id, v: "Active" },
                  "btn-p btn-sm",
                ) +
                B("Decline (back to Draft)", "roomDecline", { r: x.id }) +
                "</span>"
              : "Approval is with a Faculty/Steward or Organization Admin in this context; it is in their Review inbox."),
        )
      : "") +
    (x.state === "Proposed"
      ? banner(
          "info",
          "Proposed",
          canCreateRoom()
            ? "Activate it to start work" +
                (x.flags.length
                  ? " (it then needs Faculty/Steward or Organization Admin approval)"
                  : "") +
                ', or decline it back to Draft.<span class="row wrap ws-banact">' +
                B(
                  "Activate",
                  "roomState",
                  {
                    r: x.id,
                    v: x.flags.length ? "Pending approval" : "Active",
                  },
                  "btn-p btn-sm",
                ) +
                B("Decline (back to Draft)", "roomDecline", { r: x.id }) +
                "</span>"
            : "An authorised Faculty/Steward, Project Lead, Collaborator or Organization Admin activates it.",
        )
      : "") +
    withSubnav(t, body)
  );
});
A.roomInvite = (d) => {
  const x = byId("rooms", d.id);
  x.members.find((m) => m.pid === myId()).status = d.v;
  if (d.v === "Active") sysMsg(x, me().name + " joined the " + WL());
  audit(WL() + " invitation " + d.v, x.id, "");
  if (d.v !== "Active") {
    save();
    return go("rooms");
  }
  ok();
};
A.roomItem = (d) => {
  const k = d.k;
  clearF("ri");
  mselReset("ri", "partners");
  const x = byId("rooms", d.r);
  const msFor = k === "tasks" && d.ms ? x.milestones.find((m) => m.id === d.ms && m.sp) : null;
  const mem = x.members
    .filter((m) => m.status === "Active")
    .map((m) => [m.pid, P(m.pid).name]);
  // A task can go to anyone on the team, including people invited who have not joined yet; they accept it once in.
  // Decisions and risks keep active members only.
  // JF-48: self-assignment only where the project lead has enabled it (the lead may always take a task).
  const selfOk = canSelfAssign(x);
  const team = x.members
    .filter((m) => ["Active", "Invited"].includes(m.status))
    .filter((m) => selfOk || m.pid !== myId())
    .map((m) => [m.pid, P(m.pid).name + (m.status === "Invited" ? " (invited)" : "") + (m.pid === myId() ? " (me)" : "")]);
  modal(
    {
      tasks: isLead(x) || role() === "A" ? "Create task" : "Propose task",
      milestones: "Add milestone",
      decisions: "Record decision",
      risks: "Add risk",
      deps: "Add dependency",
      resources: "Add resource",
      wins: "Record a visible win",
    }[k],
    () =>
      `<form data-f="ri" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}"><input type="hidden" name="k" value="${k}"><input type="hidden" name="st" value="${d.st || ""}"><input type="hidden" name="ms" value="${h(d.ms || "")}">${msFor ? banner("info", "For sponsor milestone " + msFor.sp.n, h(msFor.t) + " · " + h(spClip(msFor.sp.deliv, 160))) : ""}${fi("ri", "t", k === "deps" ? "Dependent activity / resource" : "Title", { req: true })}${["tasks", "decisions", "risks"].includes(k) ? fi("ri", "owner", k === "tasks" ? "Assignee" : "Owner", { type: "select", req: true, opts: k === "tasks" ? team : mem, value: k === "tasks" ? d.owner || "" : d.owner || myId(), ph: k === "tasks" ? "Choose a person" : "", help: k === "tasks" ? "Anyone on this " + WL() + "’s team, including invited members who have not joined yet. The assignee accepts or declines the task before work starts." + (selfOk ? "" : " Self-assignment is off in this " + WL() + ", so you cannot assign the task to yourself.") : "" }) : ""}${k === "tasks" && selfOk ? fi("ri", "selfok", "If I assign this task to myself, I accept it", { type: "checkbox" }) : ""}${["tasks", "milestones"].includes(k) ? fi("ri", "due", "Due date", { type: "date", req: true }) : ""}${k === "tasks" ? fi("ri", "prio", "Priority", { type: "select", opts: TASK_PRIOS, value: "Medium" }) + fi("ri", "desc", "Description", { type: "textarea", rows: 3 }) + msel("ri", "partners", "Collaborators / contributors", roomActive(x).map((m) => ({ pid: m.pid, sub: spaceRole("rooms", x, m.pid) || "" })), [], { help: "People who contribute to this deliverable besides the assignee." }) + fi("ri", "req", "Required deliverable — must be done before evidence upload and the Learning Harvest", { type: "checkbox", value: "yes" }) : ""}${k === "deps" ? fi("ri", "on", "Depends on (party)", { req: true }) : ""}${k === "resources" ? fi("ri", "from", "Provided by", { req: true }) : ""}<div class="actions"><span></span><button class="btn btn-p" type="submit">Save</button></div></form>`,
  );
};
F.ri = (d) => {
  const rules = { t: ["req"] };
  if (["tasks", "milestones"].includes(d.k)) rules.due = ["req", "date"];
  if (d.k === "deps") rules.on = ["req"];
  if (d.k === "resources") rules.from = ["req"];
  const x = byId("rooms", d.r);
  const lead = isLead(x) || role() === "A";
  // JF-48: assigning a task to yourself is allowed only where governance permits, and records explicit acceptance.
  const selfTask = d.k === "tasks" && d.owner === myId();
  if (d.k === "tasks") rules.owner = ["req"];
  if (selfTask && !canSelfAssign(x))
    rules.owner = [["fn", { f: () => false, m: "Self-assignment is off in this " + WL() + ". The project owner or facilitator can allow it." }]];
  else if (selfTask) rules.selfok = [["req", "Tick this box to accept the task you are assigning to yourself."]];
  if (!validate("ri", d, rules)) return render();
  const o = { id: uid("it"), t: d.t };
  if (d.k === "tasks" && d.st && lead && TASK_COLS.includes(d.st)) o.st0 = d.st;
  if (d.k === "tasks")
    Object.assign(o, {
      owner: d.owner,
      due: d.due,
      status: lead ? "To do" : "Proposed",
      by: myId(),
      key: nextTaskKey(x),
      prio: d.prio || "Medium",
      desc: d.desc || "",
      partners: [].concat(d.partners || []).filter((p) => p !== d.owner),
      evidence: [],
      ...(d.req === "yes" ? {} : { opt: true }),
      log: [{ at: now(), by: myId(), t: (lead ? "Created" : "Proposed") + " and assigned to " + P(d.owner).name }],
      acc: "Pending",
      assignedBy: myId(),
      ...(d.ms && x.milestones.some((m) => m.id === d.ms && m.sp) ? { ms: d.ms } : {}),
    });
  if (d.k === "tasks" && !lead)
    x.members
      .filter(
        (m) =>
          ["Project owner", "Facilitator"].includes(
            spaceRole("rooms", x, m.pid),
          ) && m.pid !== myId(),
      )
      .forEach((m) =>
        notify(m.pid, "Task proposed in " + x.name + ": " + d.t, "room", {
          id: x.id,
          tab: "plan",
        }),
      );
  if (d.k === "milestones")
    Object.assign(o, { due: d.due, status: "Not started", evs: [] });
  if (d.k === "decisions") Object.assign(o, { owner: d.owner, state: "Draft" });
  if (d.k === "risks") Object.assign(o, { owner: d.owner, state: "Open" });
  if (d.k === "deps") Object.assign(o, { on: d.on, state: "Open" });
  if (d.k === "resources")
    Object.assign(o, { from: d.from, status: "Committed" });
  if (d.k === "wins") Object.assign(o, { status: "Proposed", at: today(), release: null });
  if (d.k === "tasks" && selfTask) taskSelfAccept(o, lead ? "Created" : "Proposed");
  let held = false;
  if (o.st0) {
    // An assignment is an offer: a task for someone else starts in To do and moves on only after they accept.
    held = o.acc === "Pending" && ["In progress", "Review"].includes(o.st0);
    o.status = held ? "To do" : o.st0;
    delete o.st0;
  }
  x[d.k].push(o);
  if (d.k === "tasks")
    sysMsg(
      x,
      (lead ? "Task created: " : "Task proposed: ") +
        o.t +
        " → " +
        P(o.owner).name,
    );
  if (o.owner && o.owner !== myId())
    notify(o.owner, "Assigned to you in " + x.name + ": " + o.t + (d.k === "tasks" ? ". Accept or decline it." : ""), "room", {
      id: x.id,
      ...(d.k === "tasks" ? { tab: "plan" } : {}),
    });
  audit(WL() + " " + d.k.slice(0, -1) + " added", x.id, o.t);
  UI.modal = null;
  clearF("ri");
  if (held) toast("Task added to To do. It moves to In progress after " + P(o.owner).name + " accepts it.");
  ok();
};

A.itemState = (d) => {
  const x = byId("rooms", d.r);
  const k = x[d.k].find((t) => t.id === d.id);
  k.state = d.v;
  if (d.k === "risks" && d.v === "Escalated")
    S.assign
      .filter((a) => a.ctx === x.ctx && roleBase(a.role) === "F")
      .forEach((a) =>
        notify(a.pid, "Risk escalated in " + x.name + ": " + k.t, "room", {
          id: x.id,
          tab: "risk",
        }),
      );
  audit(d.k + " state", x.id, k.t + " → " + d.v);
  ok();
};
A.winApprove = (d) => {
  const x = byId("rooms", d.r);
  const w = x.wins.find((w) => w.t === d.t);
  if (!w) return;
  // JF-64: approving records the win; it is not released (and not on the Explore board) until a separate release
  w.status = "Approved";
  w.at = w.at || today();
  audit("Visible win approved", x.id, d.t);
  toast("Approved. Release it to an audience when it should be shared.");
  ok();
};
// ---- JF-64: Visible Wins — approval and release are separate. A release names one audience from the frozen list;
// only released wins reach the Explore board, and only for people in that audience (freeze.js boardItems).
const winOf = (d) => {
  const x = byId("rooms", d.r);
  return [x, x && (x.wins || []).find((w) => w.t === d.t)];
};
function winsCard(x, lead, ro) {
  const ws = x.wins || [];
  const row = (w) =>
    `<li class="win-row"><div class="col"><b>${h(w.t)}</b><span class="cap">${h(w.status)}${w.at ? " · " + fmt(w.at) : ""}${winRel(w) ? " · released to " + h(audLbl(winRel(w).aud, winRel(w).named)) + (winRel(w).by ? " by " + nm(winRel(w).by) : "") + (winRel(w).legacy ? " (released before audiences were named)" : winRel(w).at ? " " + fmt(winRel(w).at) : "") : w.status === "Approved" ? " · approved, not released" : ""}</span></div><div class="row wrap" style="gap:6px">${!ro && lead && w.status === "Proposed" ? B("Approve", "winApprove", { r: x.id, t: w.t }, "btn-s btn-sm") : ""}${!ro && lead && w.status === "Approved" && !winRel(w) ? B("Release to an audience", "winRelNew", { r: x.id, t: w.t }, "btn-p btn-sm") : ""}${!ro && lead && winRel(w) ? CB("Withdraw release", "winRelOff", { r: x.id, t: w.t }, "Withdraw the release of “" + w.t + "”? It leaves the Explore board; the approval stays.", "btn-g btn-sm", "Withdraw") : ""}</div></li>`;
  return card(
    "Visible wins",
    "Approving a win records it. Releasing it is a separate step that names who can see it; only released wins reach the Explore board.",
    ws.length ? `<ul class="win-list">${ws.map(row).join("")}</ul>` : '<p class="cap">No visible wins recorded yet.</p>',
    !ro && memberOf(x) ? B(ic("plus", 14) + "Record a visible win", "roomItem", { r: x.id, k: "wins" }) : "",
  );
}
A.winRelNew = (d) => {
  const [x, w] = winOf(d);
  clearF("wrel");
  modal("Release a visible win", () => `<form data-f="wrel" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}"><input type="hidden" name="t" value="${h(w.t)}"><p class="cap">“${h(w.t)}” · approved ${fmt(w.at)}</p>${fi("wrel", "aud", "Audience", { type: "select", req: true, ph: "Select", ch: "wrelCh", opts: AUDS.map((a) => [a, a + " — " + AUD_DESC[a]]) })}${fv("wrel", "aud") === "Named Audience" ? fi("wrel", "named", "Named person or organisation", { req: true, ph: "e.g. Ward 7 residents’ association" }) : ""}${banner("info", "Who sees it", AUD_WEB + " A Named Audience release is shared with that recipient only and does not appear on the Explore board.")}<div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">Release</button></div></form>`);
};
A.wrelCh = (d, el) => {
  snapForms();
  UI.form.wrel = { ...(UI.form.wrel || {}), [el.name]: el.value };
  render();
};
F.wrel = (d) => {
  const [x, w] = winOf(d);
  const rules = { aud: [["req", "Choose who can see it."], ["fn", { f: (v) => AUDS.includes(v), m: "Choose one of the listed audiences." }]] };
  if (d.aud === "Named Audience") rules.named = [["req", "Name the person or organisation."]];
  if (!validate("wrel", d, rules)) return render();
  if (!w || w.status !== "Approved" || winRel(w)) return deny("only an approved, unreleased win can be released");
  w.rel = { aud: d.aud, named: d.aud === "Named Audience" ? d.named.trim() : null, by: myId(), at: now() };
  w.release = w.rel.aud;
  audit("Visible win released", x.id, w.t + " · " + audLbl(w.rel.aud, w.rel.named));
  UI.modal = null;
  clearF("wrel");
  toast("Released to " + audLbl(w.rel.aud, w.rel.named) + ".");
  ok();
};
A.winRelOff = (d) => {
  const [x, w] = winOf(d);
  const rl = winRel(w);
  if (!w || !rl) return ok();
  (w.relHist = w.relHist || []).push({ ...rl, endedBy: myId(), endedAt: now() });
  audit("Visible win release withdrawn", x.id, w.t + " · " + audLbl(rl.aud, rl.named));
  w.rel = null;
  w.release = null;
  toast("Release withdrawn. The win stays approved.");
  ok();
};
// ---- Milestones and their evidence
// 1. A member links evidence to a milestone; every link is sent to the project's Steward for review.
// 2. The Steward reviews each piece: approve, request changes (the submitter revises and resubmits) or reject.
// 3. Once every linked piece is approved, the Steward validates the milestone as achieved.
const MS_PEND = "Awaiting Steward review";
const MS_PILL = { [MS_PEND]: "p-amber", Approved: "p-green", "Changes requested": "p-amber", Rejected: "p-red" };
// The Steward: the project's assigned Steward(s); for a room without one, its Facilitators and Reviewers and, when the
// project has no assigned Steward, its Project owner(s) — so evidence can still be approved. The conflict rule (JF-56)
// still applies: nobody reviews evidence they created, and such items route to another eligible reviewer.
const msOwners = (x) => {
  const pr = x && roomProject(x);
  if (!pr || (pr.stewards || []).length) return [];
  const own = (pr.owners && pr.owners.length ? pr.owners : [pr.owner]).filter(Boolean);
  return own.filter((pid) => S.assign.some((a) => a.pid === pid && a.ctx === x.ctx && a.status === "Active"));
};
const msStewards = (x) => {
  if (!x) return [];
  const pr = roomProject(x);
  const st = pr ? pr.stewards.filter((s) => S.assign.some((a) => a.pid === s && a.ctx === x.ctx && roleBase(a.role) === "F" && a.status === "Active")) : [];
  if (st.length) return st;
  const fac = x.members.filter((m) => (!m.status || m.status === "Active") && ["Facilitator", "Reviewer"].includes(normRole(m.role))).map((m) => m.pid);
  return [...new Set([...fac, ...msOwners(x)])];
};
// Who reviews here, for labels: "Steward" normally, "Project owner" when the owner reviews because none is assigned.
const msOwnerReviews = (x) => {
  const own = msOwners(x);
  return own.length > 0 && msStewards(x).every((pid) => own.includes(pid));
};
const msIsSteward = (x) => msStewards(x).includes(myId());
const msItems = (m) => m.evs || [];
// A piece counts only while the Steward's approval stands and the evidence itself is still approved.
const msItemOk = (it) => it.st === "Approved" && byId("evidence", it.ev)?.review === "Approved";
const msReady = (m) => msItems(m).length > 0 && msItems(m).every(msItemOk);
const msToReview = (it) => it.st === MS_PEND || (it.st === "Approved" && !msItemOk(it));
// JF-56: milestone evidence is reviewed by a Steward of the project who did not create, contribute to, supervise or
// sponsor it and has not recused. If every Steward is conflicted, it is routed to an eligible Evidence Review
// Authority (it.alt) — a logged reassignment, never left with a conflicted reviewer.
const msCanReview = (x, it, pid = myId()) => {
  const e = it && byId("evidence", it.ev);
  if (!e) return false;
  if (msStewards(x).includes(pid)) return !evConflict(e, pid);
  return it.alt === pid && evCanReview(e, pid);
};
function msRouteEvidence(e) {
  S.rooms.forEach((x) =>
    (x.milestones || []).forEach((m) =>
      msItems(m)
        .filter((it) => it.ev === e.id && msToReview(it))
        .forEach((it) => {
          if (msStewards(x).some((pid) => !evConflict(e, pid))) {
            delete it.alt;
            return;
          }
          if (it.alt && evCanReview(e, it.alt)) return;
          const prev = it.alt;
          it.alt = evPickReviewer(e);
          const what = "milestone “" + m.t + "” in " + x.name;
          if (it.alt) {
            notify(it.alt, "Milestone evidence routed to you for review — every Steward has a conflict: " + e.title + " (" + what + ")", "evidence", { id: e.id });
            e.history.push({ at: today(), t: "Every Steward of " + x.name + " has a conflict; review for " + what + " routed to " + P(it.alt).name });
          } else {
            e.history.push({ at: today(), t: "Every Steward of " + x.name + " has a conflict and no other reviewer is eligible for " + what });
            ctxAdmins(x.ctx).forEach((p) => notify(p, "No eligible, non-conflicted reviewer for milestone evidence “" + e.title + "” (" + what + ")", "evidence", { id: e.id }));
          }
          audit("Milestone evidence reviewer routed", x.id, m.t + " · " + e.id + " · " + (prev ? P(prev).name + " → " : "") + (it.alt ? P(it.alt).name : "no eligible reviewer"));
        }),
    ),
  );
}
const msPending = (x) => x.milestones.flatMap((m) => (m.status === "Achieved" ? [] : msItems(m).filter(msToReview).map((it) => [m, it])));
function msStep(m) {
  if (m.sp) return spMsStep(m);
  const its = msItems(m);
  if (m.status === "Achieved") return "Validated" + (m.validatedBy ? " by " + nm(m.validatedBy) + " · " + fmt(m.validatedAt) : "") + ".";
  if (!its.length) return "Next: a member adds evidence. It goes to the Steward for review.";
  const n = (f) => its.filter(f).length;
  if (n((it) => it.st === "Rejected")) return "Next: remove or replace the rejected evidence.";
  if (n((it) => it.st === "Changes requested")) return "Next: the submitter revises the evidence and resubmits it; it then returns to the Steward.";
  const p = n(msToReview);
  if (p) return "Next: the Steward reviews " + p + " piece" + (p > 1 ? "s" : "") + " of evidence.";
  return "Next: all evidence is approved. The Steward validates the milestone.";
}
const msTellStewards = (x, t) =>
  msStewards(x)
    .filter((p) => p !== myId())
    .forEach((p) => notify(p, t, "room", { id: x.id, tab: "plan" }));
function msLink(x, m, e) {
  m.evs = msItems(m);
  if (m.evs.some((it) => it.ev === e.id)) return false;
  m.evs.push({ ev: e.id, st: MS_PEND, by: myId(), at: now() });
  if (m.status === "Not started") m.status = "In progress";
  e.history.push({ at: today(), t: "Sent to the Steward for milestone “" + m.t + "” in " + x.name });
  sysMsg(x, me().name + " added “" + e.title + "” to milestone “" + m.t + "” — sent to the Steward for review");
  msTellStewards(x, "Evidence to review for milestone “" + m.t + "” (" + x.name + "): " + e.title);
  audit("Evidence linked to milestone", x.id, m.t + " · " + e.id);
  msRouteEvidence(e);
  return true;
}
// Evidence that can be added: linked to this room or to its project's spaces, not withdrawn or rejected, not already added.
const msEvOptions = (x, m) => {
  const pr = roomProject(x);
  return S.evidence.filter((e) => ((e.linked || []).includes(x.id) || (pr && evProjects(e).includes(pr))) && e.review !== "Rejected" && (e.lifecycle || "Active") === "Active" && !msItems(m).some((it) => it.ev === e.id));
};
function msCard(x, isM, lead, ro) {
  const stw = msIsSteward(x);
  const stewards = msStewards(x);
  const pend = msPending(x).length;
  const rows = x.milestones
    .map((m) => {
      const its = msItems(m);
      const done = m.status === "Achieved";
      const okN = its.filter(msItemOk).length;
      // A sponsor milestone is accepted by the Sponsor, not validated by the Steward (sponsor.js)
      const steps = m.sp ? [
        [SR_AGREED.includes(m.sp.sr), "Agreed with the sponsor"],
        [["Submitted", "Approved"].includes(m.sp.sr) || m.sp.subs.length > 0, "Completed and submitted"],
        [m.sp.sr === "Approved", "Approved by the sponsor"],
      ] : [
        [its.length > 0, "Evidence added (" + its.length + ")"],
        [its.length > 0 && okN === its.length, "Steward approval (" + okN + " of " + its.length + ")"],
        [done, "Validated as achieved"],
      ];
      const evs = its
        .map((it, i) => {
          const e = byId("evidence", it.ev);
          if (!e) return "";
          const st = it.st === "Approved" && !msItemOk(it) ? MS_PEND : it.st;
          const act =
            (stw && !done && !ro && e.owner !== myId() && msToReview(it) ? B("Review", "msRev", { r: x.id, id: m.id, i }, "btn-p btn-sm") : "") +
            (!ro && !done && (isM || stw) && it.st !== "Approved" ? CB("Remove", "msUnlink", { r: x.id, id: m.id, i }, "Remove “" + e.title + "” from this milestone? The evidence itself is kept.") : "");
          return `<li class="ms-ev"><div class="col" style="min-width:0;flex:1"><span class="att">${ic("file", 14)}${L(h(e.title), "evidence", { id: e.id })}</span><span class="cap">${h(e.type)} · by ${nm(e.owner)} · added ${fmt(it.at)}${it.rv ? " · reviewed by " + nm(it.rv) + " " + fmt(it.rvAt) : ""}</span>${it.note && it.st !== "Approved" ? `<p class="pw-note">${h(it.note)}</p>` : ""}</div><span class="row wrap" style="gap:6px">${pill(st, MS_PILL[st])}${act}</span></li>`;
        })
        .join("");
      const validate =
        stw && !done && !ro && !m.sp
          ? msReady(m)
            ? CB("Validate as achieved", "msAchieve", { r: x.id, id: m.id }, "Record “" + m.t + "” as achieved? All " + its.length + " piece" + (its.length > 1 ? "s" : "") + " of evidence are approved.", "btn-p btn-sm", "Validate")
            : `<button type="button" class="btn btn-p btn-sm" disabled title="Every piece of evidence must be approved first">Validate as achieved</button>`
          : "";
      return `<article class="ms"><header class="ms-h"><div class="col" style="min-width:0"><b>${h(m.t)}</b><span class="cap">Due ${fmt(m.due)}${dueTag(m.due, done)}</span></div><span class="row wrap" style="gap:6px">${pill(m.status)}${!ro && !done && isM ? B(ic("plus", 14) + "Add evidence", "msEvidence", { r: x.id, id: m.id }) : ""}${validate}</span></header><ol class="ms-steps">${steps.map(([ok_, t], n) => `<li class="${ok_ ? "ok" : ""}"><span class="n">${ok_ ? ic("check", 12) : n + 1}</span>${t}</li>`).join("")}</ol>${spMsBlock(x, m)}${evs ? `<ul class="ms-evs">${evs}</ul>` : ""}${docFilesLine(x, m.files, { s: "ms", it: m.id })}<p class="cap">${msStep(m)}</p></article>`;
    })
    .join("");
  return card(
    "Milestones",
    "1. A member adds evidence → 2. the Steward reviews and approves every piece → 3. the Steward validates the milestone as achieved." + (spMs(x).length ? " Sponsor requirements are agreed with the sponsor and approved by the sponsor." : "") + (stewards.length ? (msOwnerReviews(x) ? " Reviewer: " + stewards.map(nm).join(", ") + " (Project owner, no Steward assigned)." : " Steward: " + stewards.map(nm).join(", ") + ".") : ""),
    (msOwnerReviews(x) ? banner("info", "No Steward assigned: the Project owner approves evidence", "Until the Organization Admin assigns a Steward to the project, the Project owner reviews and approves milestone evidence. Evidence the owner added themselves goes to another eligible reviewer.") : "") +
    (stw && pend ? banner("warn", pend + " piece" + (pend > 1 ? "s" : "") + " of evidence waiting for your review", "Review each one below. A milestone can be validated once all of its evidence is approved.") : "") +
      (!stewards.length ? banner("warn", "No Steward for this " + WL(), "Ask the Organization Admin to assign a Steward to the project. Evidence cannot be reviewed or milestones validated without one.") : "") +
      (rows ? `<div class="col" style="gap:12px">${rows}</div>` : empty("flag", "No milestones yet", lead ? "Add a milestone, then add the evidence that shows it is done." : "The project lead adds milestones.")),
    (!ro && spOwner(spOfRoom(x)) ? B(ic("plus", 14) + "Propose sponsor milestone", "spMsNew", { r: x.id }) : "") + (!ro && lead ? B(ic("plus", 14) + "Add milestone", "roomItem", { r: x.id, k: "milestones" }, "btn-p btn-sm") : ""),
  );
}
A.msEvidence = (d) => {
  const x = byId("rooms", d.r);
  const m = x.milestones.find((y) => y.id === d.id);
  const ev = msEvOptions(x, m);
  const stewards = msStewards(x);
  clearF("mse");
  modal(
    "Add evidence to “" + h(m.t) + "”",
    () =>
      `<form data-f="mse" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}"><input type="hidden" name="id" value="${m.id}">${ev.length ? fi("mse", "ev", "Evidence", { type: "select", req: true, ph: "Choose evidence", opts: ev.map((e) => [e.id, e.title + " · " + e.review]) }) : '<p class="cap">There is no evidence from this project to add yet. Upload it first.</p>'}${banner("info", "", "Adding evidence sends it to the Steward" + (stewards.length ? " (" + stewards.map((p) => h(P(p).name)).join(", ") + ")" : "") + " for review. The milestone can be validated once every piece of its evidence is approved.")}<div class="actions">${B(ic("upload", 14) + "Upload new evidence", "go", { r: "newevidence", link: x.id, from: x.id, ms: x.id + "|" + m.id })}${ev.length ? '<button class="btn btn-p" type="submit">Add and send for review</button>' : ""}</div></form>`,
  );
};
F.mse = (d) => {
  if (!validate("mse", d, { ev: [["req", "Choose the evidence to add."]] })) return render();
  const x = byId("rooms", d.r);
  const m = x.milestones.find((y) => y.id === d.id);
  const e = byId("evidence", d.ev);
  if (!e || !msEvOptions(x, m).includes(e)) {
    UI.err.mse = { ev: "This evidence cannot be added to this milestone." };
    return render();
  }
  msLink(x, m, e);
  UI.modal = null;
  clearF("mse");
  toast("Added and sent to the Steward for review.");
  ok();
};
A.msUnlink = (d) => {
  const x = byId("rooms", d.r);
  const m = x.milestones.find((y) => y.id === d.id);
  const it = msItems(m)[+d.i];
  if (!it) return render();
  m.evs.splice(+d.i, 1);
  const e = byId("evidence", it.ev);
  sysMsg(x, me().name + " removed “" + (e ? e.title : it.ev) + "” from milestone “" + m.t + "”");
  audit("Evidence removed from milestone", x.id, m.t + " · " + it.ev);
  ok();
};
// The Steward reviews one piece of evidence for one milestone.
A.msRev = (d) => {
  const x = byId("rooms", d.r);
  const m = x.milestones.find((y) => y.id === d.id);
  const it = msItems(m)[+d.i];
  const e = byId("evidence", it.ev);
  clearF("msr");
  UI.form.msr = { level: e.level && e.level !== "E0" ? e.level : "E2", limits: e.limits || "" };
  modal(
    "Review evidence for “" + h(m.t) + "”",
    () =>
      `<div class="col" style="gap:14px">${dl([
        ["Evidence", L(h(e.title), "evidence", { id: e.id })],
        ["Submitted by", nm(e.owner) + (e.history && e.history[0] ? " · " + fmt(e.history[0].at) : "")],
        ["Type", h(e.type)],
        ["Claim", h(e.claim || "—")],
        ["Format", h(e.format || "—")],
        e.file && ["File", `<span class="att">${ic("file", 14)}${h(e.file)}</span>`],
        e.url && ["Link", h(e.url)],
        e.text && ["Written evidence", `<span style="white-space:pre-line">${h(e.text)}</span>`],
        ["Source", h(e.source || "—")],
        ["Current evidence status", pill(e.review) + " " + pill(e.level, "p-navy")],
      ])}<form data-f="msr" class="col" style="gap:12px" novalidate>${errSum("msr")}<input type="hidden" name="r" value="${x.id}"><input type="hidden" name="id" value="${m.id}"><input type="hidden" name="i" value="${d.i}">${fi("msr", "dec", "Decision", {
        type: "select",
        req: true,
        ph: "Choose a decision",
        opts: [
          ["Approved", "Approve — it supports this milestone"],
          ["Changes requested", "Request changes — the submitter revises and resubmits"],
          ["Rejected", "Reject — it does not support this milestone"],
        ],
      })}<div class="f2">${fi("msr", "level", "Evidence Support Level", { type: "select", opts: LEVELS.map(([k, v]) => [k, k + " — " + v]) })}<span></span></div>${fi("msr", "limits", "Limitations or uncertainty", { type: "textarea", rows: 2, help: "Required when you approve. Write “None noted” if there are none." })}${fi("msr", "note", "Note to the submitter", { type: "textarea", rows: 2, help: "Required when you request changes or reject." })}<div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">Save review</button></div></form></div>`,
    true,
  );
};
F.msr = (d) => {
  const okv = validate("msr", d, {
    dec: [["req", "Choose a decision."]],
    limits: [["fn", { f: (v, dd) => dd.dec !== "Approved" || v.length > 0, m: "Describe limitations or uncertainty, or write “None noted”." }]],
    note: [["fn", { f: (v, dd) => dd.dec === "Approved" || v.length >= 5, m: "Tell the submitter what to change, or why it does not support the milestone." }]],
  });
  if (!okv) return render();
  const x = byId("rooms", d.r);
  const m = x.milestones.find((y) => y.id === d.id);
  const it = msItems(m)[+d.i];
  const e = byId("evidence", it.ev);
  const note = (d.note || "").trim();
  it.st = d.dec;
  it.rv = myId();
  it.rvAt = now();
  it.note = note;
  if (d.dec === "Approved") evApplyReview(e, "Approved", d.level, d.limits.trim(), note);
  else if (d.dec === "Changes requested") evApplyReview(e, "Needs Revision", d.level || e.level, (d.limits || e.limits || "").trim() || "—", note);
  else {
    e.history.push({ at: today(), t: "Not accepted for milestone “" + m.t + "” by " + me().name + ": " + note });
    notify(e.owner, "Your evidence “" + e.title + "” does not support the milestone “" + m.t + "”: " + note, "room", { id: x.id, tab: "plan" });
  }
  msEvidenceReviewed(e);
  sysMsg(x, "Steward review of “" + e.title + "” for milestone “" + m.t + "”: " + d.dec);
  if (msReady(m)) notify(x.lead, "All evidence for the milestone “" + m.t + "” is approved. The Steward can validate it.", "room", { id: x.id, tab: "plan" });
  audit("Milestone evidence reviewed", x.id, m.t + " · " + e.id + " · " + d.dec);
  UI.modal = null;
  clearF("msr");
  toast(d.dec === "Approved" ? (msReady(m) ? "Approved. All evidence for this milestone is approved — you can validate it now." : "Approved.") : d.dec === "Changes requested" ? "Changes requested. The submitter has been told." : "Rejected for this milestone.");
  ok();
};
// A Steward's review on the evidence page counts for the milestones they steward that use this evidence.
function msEvidenceReviewed(e) {
  S.rooms.forEach((x) =>
    (x.milestones || []).forEach((m) =>
      msItems(m).forEach((it) => {
        if (it.ev !== e.id || m.status === "Achieved" || it.st === "Rejected" || !msIsSteward(x)) return;
        const st = e.review === "Approved" ? "Approved" : e.review === "Needs Revision" ? "Changes requested" : it.st;
        if (st === it.st) return;
        Object.assign(it, { st, rv: myId(), rvAt: now() });
        sysMsg(x, "Evidence “" + e.title + "” for milestone “" + m.t + "”: " + st.toLowerCase() + " by " + me().name);
      }),
    ),
  );
}
// Revised evidence goes back to the Steward of every milestone that asked for changes.
function msEvidenceResubmitted(e) {
  S.rooms.forEach((x) =>
    (x.milestones || []).forEach((m) =>
      msItems(m)
        .filter((it) => it.ev === e.id && it.st === "Changes requested")
        .forEach((it) => {
          it.st = MS_PEND;
          sysMsg(x, "“" + e.title + "” was revised and sent back to the Steward for milestone “" + m.t + "”");
          msTellStewards(x, "Revised evidence to review for milestone “" + m.t + "” (" + x.name + "): " + e.title);
        }),
    ),
  );
}
A.msAchieve = (d) => {
  const x = byId("rooms", d.r);
  const m = x.milestones.find((m) => m.id === d.id);
  // The UI only offers this once every piece is approved; this check stays as a safeguard.
  if (!msReady(m))
    return deny(
      msItems(m).length
        ? "every piece of evidence for this milestone must be approved by the Steward first (" + msItems(m).filter((it) => !msItemOk(it)).length + " not approved)"
        : "add evidence and have the Steward approve it before the milestone is recorded as achieved",
    );
  m.status = "Achieved";
  m.validatedBy = myId();
  m.validatedAt = now();
  sysMsg(x, "Milestone validated as achieved by " + me().name + ": " + m.t);
  const pr = roomProject(x);
  if (pr) pr.history.push({ at: now(), by: myId(), t: "Milestone achieved: " + m.t });
  const owners = [...new Set(msItems(m).map((it) => byId("evidence", it.ev).owner))];
  owners.forEach((pid) =>
    S.candidates.push(
      candNew({
        pid,
        field: "Completed milestone",
        value: m.t + " (" + x.name + ")",
        source: "Validated milestone",
        src: { r: "room", p: { id: x.id, tab: "plan" }, label: x.name + " · " + m.t },
        prov: "Evidence-supported",
        evs: msItems(m).map((it) => it.ev).filter((id) => (byId("evidence", id) || {}).owner === pid),
        why: me().name + " validated the milestone “" + m.t + "” as achieved, using approved evidence that includes yours.",
        unc: "The milestone belongs to the team; your individual share of it is not assessed.",
      }),
    ),
  );
  [...new Set([x.lead, ...owners])].filter((p) => p !== myId()).forEach((p) => notify(p, "Milestone validated: " + m.t, "room", { id: x.id, tab: "plan" }));
  audit("Milestone validated", x.id, m.t + " · " + msItems(m).length + " evidence");
  toast("Milestone recorded as achieved.");
  ok();
};
A.coNew = (d) => {
  clearF("co");
  modal(
    "Propose a change",
    () =>
      `<form data-f="co" class="col" style="gap:12px" novalidate><input type="hidden" name="r" value="${d.r}">${fi("co", "kind", "Kind of change", { type: "select", req: true, ph: "Choose", opts: [["Ordinary", "Ordinary — tasks, schedule, resources (the project lead decides)"], ["Protected", "Protected — charter, outcome, membership, milestones or evidence rules (needs Faculty/Steward or Organization Admin approval)"]] })}${fi("co", "title", "Title", { req: true })}${fi("co", "context", "Context", { type: "textarea", rows: 2, req: true })}${fi("co", "intended", "Intended change", { type: "textarea", rows: 2, req: true })}<div class="f2">${fi("co", "stakeholders", "Stakeholders", { req: true })}${fi("co", "parties", "Responsible parties", { req: true })}</div>${fi("co", "outcomes", "Intended outcomes", { req: true })}${fi("co", "success", "Success conditions", { req: true })}<div class="f2">${fi("co", "assumptions", "Assumptions")}${fi("co", "risks", "Risks and dependencies")}</div><div class="f2">${fi("co", "metrics", "Metrics")}${fi("co", "evref", "Evidence references")}</div><div class="actions"><span></span><button class="btn btn-p" type="submit">Propose</button></div></form>`,
    true,
  );
};
F.co = (d) => {
  if (
    !validate("co", d, {
      kind: ["req"],
      title: ["req"],
      context: ["req"],
      intended: ["req"],
      stakeholders: ["req"],
      parties: ["req"],
      outcomes: ["req"],
      success: ["req"],
    })
  )
    return render();
  const x = byId("rooms", d.r);
  x.changes.push({
    id: uid("co"),
    ...d,
    state: "Proposed",
    ver: 1,
    history: [{ ver: 1, by: myId(), why: "Initial" }],
  });
  S.assign
    .filter((a) => a.ctx === x.ctx && roleBase(a.role) === "F")
    .forEach((a) =>
      notify(a.pid, "Change Object proposed in " + x.name, "room", {
        id: x.id,
        tab: "change",
      }),
    );
  audit("Change Object proposed", x.id, d.title);
  UI.modal = null;
  clearF("co");
  ok();
};
A.coState = (d) => {
  const x = byId("rooms", d.r);
  const c = x.changes.find((c) => c.id === d.id);
  c.state = d.v;
  audit("Change Object " + d.v, x.id, c.title);
  ok();
};
A.coRevise = (d) => {
  const x = byId("rooms", d.r);
  const c = x.changes.find((c) => c.id === d.id);
  UI.form.cor = { intended: c.intended, success: c.success || "" };
  modal(
    "Revise Change Object",
    () =>
      `<form data-f="cor" class="col" style="gap:12px" novalidate><input type="hidden" name="r" value="${x.id}"><input type="hidden" name="id" value="${c.id}">${fi("cor", "intended", "Intended change", { type: "textarea", rows: 2, req: true })}${fi("cor", "success", "Success conditions", { req: true })}${fi("cor", "why", "Reason for revision", { req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Save new version</button></div></form>`,
  );
};
F.cor = (d) => {
  if (
    !validate("cor", d, { intended: ["req"], success: ["req"], why: ["req"] })
  )
    return render();
  const x = byId("rooms", d.r);
  const c = x.changes.find((c) => c.id === d.id);
  c.intended = d.intended;
  c.success = d.success;
  c.ver++;
  c.history.push({ ver: c.ver, by: myId(), why: d.why });
  c.state = "Proposed";
  audit("Change Object revised", x.id, "v" + c.ver);
  UI.modal = null;
  clearF("cor");
  ok();
};
A.roomMem = (d) => {
  const x = byId("rooms", d.r);
  x.members[d.i].status = d.v;
  audit(WL() + " membership " + d.v, x.id, x.members[d.i].pid);
  ok();
};
const JOIN_RULES = {
  "Participant in this context": "Invitation acceptance",
  "External organization representative": "Additional approval / mandate check",
  "Institutional representative (can bind the organization)":
    "Mandate required",
  "Reviewer / approver": "Explicit role approval",
  "Finance / resource authority": "Explicit authority approval",
  "Restricted / sensitive access": "Additional access approval",
  "Research-related access": "Research permission + role approval",
  "Public-release authority": "Explicit authority approval",
  Sponsor: "No automatic membership",
};
// ---- JF-46: every workspace invitation runs through these join rules (invite form, creation invites, collaborators
// from a Match Brief). External and institutional invitees never take the plain-invitation path:
//   · External organization representative: a valid mandate on file, then explicit approval by a Faculty/Steward or
//     Organization Admin who is not the person who asked.
//   · Institutional representative: a valid mandate on file (the mandate is the authority).
//   · Other elevated cases (reviewer, finance, restricted, research, public release): explicit approval.
// Without a valid mandate an external or institutional invitation is refused and audited.
const JOIN_PLAIN = "Participant in this context";
const JOIN_EXT = "External organization representative";
const JOIN_INST = "Institutional representative (can bind the organization)";
const JOIN_MANDATE = [JOIN_EXT, JOIN_INST];
// A mandate counts only while it is marked valid and has not passed its end date.
const mandateOf = (pid, c) => {
  const a = S.assign.find((y) => y.pid === pid && y.ctx === c && y.status === "Active");
  const m = a && a.mandate;
  return m && m.valid && (!m.until || m.until >= today()) ? m : null;
};
const mandateText = (m) => (m ? h(m.scope || "Mandate on file") + (m.until ? " · valid until " + fmt(m.until) : "") : "");
// External: a Collaborator (partner organization) role, or a person whose organization is not the one running the programme.
const isExternal = (pid, c) =>
  roleBase(ctxRole(pid, c) || "") === "C" || (!!(P(pid) || {}).org && P(pid).org !== ctxOrg(c));
// Join cases the inviter may choose for this person (an external person never gets the plain path).
const joinCases = (pid, c) =>
  Object.keys(JOIN_RULES).filter((k) => k !== "Sponsor" && !(k === JOIN_PLAIN && pid && isExternal(pid, c)));
// The case that applies when the inviter does not choose one (creation invites) or chooses the plain path.
const joinCaseFor = (pid, c, rl, kind) => {
  if (kind && kind !== JOIN_PLAIN) return kind;
  if (isExternal(pid, c)) return JOIN_EXT;
  // the facilitator role reviews contributions and validates milestones: a reviewer/approver role
  if (rl === "Facilitator" && roleBase(ctxRole(pid, c) || "") !== "F") return "Reviewer / approver";
  return JOIN_PLAIN;
};
// Space role granted for a join case (rl is the role the inviter chose, used on the plain and reviewer paths).
const joinRoleFor = (kind, rl) =>
  kind === JOIN_PLAIN ? (INVITE_ROLES.includes(rl) ? rl : "Member") : kind === "Reviewer / approver" ? "Facilitator" : /Finance|External|Institutional/.test(kind) ? "Collaborator" : normRole(kind) === "Reviewer" ? "Member" : normRole(kind);
// Applies the rule for one person. Returns { res: "invited" | "pending" | "refused", why }.
// extra: fields carried onto the member record (e.g. a Match Brief responsibility); quiet: the caller notifies.
function roomJoin(x, pid, kind, rl, extra = {}, quiet) {
  const name = P(pid).name;
  const base = roleBase(ctxRole(pid, x.ctx) || "");
  const rec = (status, note, more = {}) => {
    const j = { id: uid("jr"), pid, kind, role: rl || null, status, note, by: myId(), at: now(), ...more };
    x.joinReqs.push(j);
    return j;
  };
  if (base === "S") {
    rec("Declined", "Sponsors have no automatic workspace membership.");
    audit("Join denied", x.id, name + " · Sponsor", "denied");
    return { res: "refused", why: "Sponsors cannot be added to a " + WL() + ". They see approved, funder-safe reports instead." };
  }
  kind = joinCaseFor(pid, x.ctx, rl, kind);
  if (kind === "Research-related access" && !authorizePurpose("research", pid, { ctx: x.ctx }, "Research-related access to " + x.name).ok) {
    const why = purposeCheck("research", pid, { ctx: x.ctx }).why;
    rec("Refused", "Research permission missing: " + why);
    audit("Join refused — research permission", x.id, name + " · " + why, "denied");
    return { res: "refused", why: name + ": " + why };
  }
  const mand = mandateOf(pid, x.ctx);
  if (JOIN_MANDATE.includes(kind) && !mand) {
    rec("Refused", "No valid mandate on file — " + JOIN_RULES[kind].toLowerCase() + ".");
    audit("Join refused — no valid mandate", x.id, name + " · " + kind, "denied");
    return { res: "refused", why: "no valid mandate on file for " + name + " (" + kind.toLowerCase() + ")" };
  }
  const mref = mand ? { scope: mand.scope || "", until: mand.until || "" } : null;
  // plain invitation, or an institutional representative whose mandate is the authority
  if (kind === JOIN_PLAIN || kind === JOIN_INST) {
    const role_ = joinRoleFor(kind, rl);
    x.members.push({
      pid,
      role: role_,
      status: "Invited",
      ...(kind === JOIN_INST ? { label: kind } : {}),
      join: { kind, basis: kind === JOIN_INST ? "Valid mandate on file" : "Invitation acceptance", mandate: mref, by: myId(), at: now() },
      ...extra,
    });
    if (!quiet) notify(pid, "Invitation to join " + x.name + " as " + roleLabel(normRole(role_)), "room", { id: x.id });
    audit(kind === JOIN_INST ? "Invited under mandate" : "Invited", x.id, name + " · " + kind + (mref ? " · mandate: " + mref.scope : ""));
    return { res: "invited" };
  }
  // everything else waits for explicit approval by someone other than the person asking
  rec("Pending", JOIN_RULES[kind], { mandate: mref, extra });
  S.assign
    .filter((a) => a.ctx === x.ctx && a.status === "Active" && ["F", "A"].includes(roleBase(a.role)) && a.pid !== myId())
    .forEach((a) => notify(a.pid, "Elevated join request for " + x.name + ": " + name + " · " + kind, "room", { id: x.id, tab: "members" }));
  audit("Join requested", x.id, name + " · " + kind + (mref ? " · mandate checked: " + mref.scope : ""));
  return { res: "pending" };
}
A.roomInviteNew = (d) => {
  clearF("rin");
  const x = byId("rooms", d.r);
  UI.form.rin = { role: "Member" };
  modal(
    "Invite or add to " + h(x.name),
    () => {
      const pid = fv("rin", "pid", "");
      const rl = fv("rin", "role", "Member");
      const cases = pid ? joinCases(pid, x.ctx) : [];
      const def = pid ? joinCaseFor(pid, x.ctx, rl) : "";
      const kind = cases.includes(fv("rin", "kind", "")) ? fv("rin", "kind", "") : def;
      if (UI.form.rin) UI.form.rin.kind = kind;
      const mand = pid && mandateOf(pid, x.ctx);
      const ext = pid && isExternal(pid, x.ctx);
      const k = JOIN_RULES[kind] || "";
      const outcome = !pid
        ? ""
        : JOIN_MANDATE.includes(kind) && !mand
          ? banner("err", "Will be refused", h(P(pid).name) + " has no valid mandate on file, so this invitation will be refused and recorded in the audit log. An Organization Admin records mandates.")
          : kind === JOIN_PLAIN
            ? banner("info", "Plain invitation", "The person joins when they accept.")
            : kind === JOIN_INST
              ? banner("ok", "Mandate checked", "Mandate on file: " + mandateText(mand) + ". The invitation is sent under this mandate; the person joins when they accept.")
              : banner("warn", "Needs explicit approval", h(k) + ". A Faculty/Steward or Organization Admin other than you approves it before the invitation is sent." + (mand ? " Mandate on file: " + mandateText(mand) + "." : ""));
      return `<form data-f="rin" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}">${fi("rin", "pid", "Person", { type: "select", req: true, ph: "Select", ch: "reRender", opts: S.assign.filter((a) => a.ctx === x.ctx && a.status === "Active" && !x.members.some((m) => m.pid === a.pid && m.status !== "Removed") && !x.joinReqs.some((j) => j.pid === a.pid && j.status === "Pending")).map((a) => [a.pid, P(a.pid).name + " — " + roleName(a.role, a.ctx) + (isExternal(a.pid, x.ctx) ? " · external" : "")]) })}${fi("rin", "role", "Role in this " + WL(), { type: "select", req: true, ch: "reRender", opts: INVITE_ROLES.map((r) => [r, roleLabel(r)]), help: "You can change the role later in Members. Sponsors cannot be added." })}${pid ? fi("rin", "kind", "Join case", { type: "select", req: true, ch: "reRender", opts: cases.map((c) => [c, c + " — " + JOIN_RULES[c]]), help: ext ? "This person is external to the programme’s organization, so the plain invitation is not available." : "Choose an elevated case when the person needs authority beyond a participant’s." }) : ""}${outcome}<div class="actions"><span></span><button class="btn btn-p" type="submit">Continue</button></div></form>`;
    },
    true,
  );
};
F.rin = (d) => {
  if (!validate("rin", d, { pid: ["req"], role: ["req"] })) return render();
  const x = byId("rooms", d.r);
  // the case must be one this person may take (an external person can never be sent down the plain path)
  const kind = joinCases(d.pid, x.ctx).includes(d.kind) ? d.kind : joinCaseFor(d.pid, x.ctx, d.role);
  const r = roomJoin(x, d.pid, kind, d.role);
  UI.modal = null;
  clearF("rin");
  if (r.res === "refused") {
    toast("Not permitted: " + r.why, "err");
    return ok();
  }
  toast(r.res === "pending" ? "Join request sent for approval. The invitation goes out once a Faculty/Steward or Organization Admin approves it." : "Invitation sent.");
  ok();
};
// Explicit approval (guards.js: joinDecide): a Faculty/Steward or Organization Admin who did not ask. A mandate-based
// case is checked again at approval, since a mandate can lapse while the request waits.
A.joinDecide = (d) => {
  const x = byId("rooms", d.r);
  const j = x.joinReqs.find((j) => j.id === d.id);
  if (d.v === "Approved" && JOIN_MANDATE.includes(j.kind) && !mandateOf(j.pid, x.ctx)) {
    j.status = "Refused";
    j.note = "Mandate no longer valid at approval";
    j.decidedBy = myId();
    j.decidedAt = now();
    audit("Join refused — no valid mandate", x.id, P(j.pid).name + " · " + j.kind + " · checked at approval", "denied");
    toast("Not permitted: " + P(j.pid).name + "’s mandate is no longer valid, so the request was refused.", "err");
    return ok();
  }
  j.status = d.v;
  j.decidedBy = myId();
  j.decidedAt = now();
  if (d.v === "Approved") {
    const mand = mandateOf(j.pid, x.ctx);
    x.members.push({
      pid: j.pid,
      role: joinRoleFor(j.kind, j.role),
      label: j.kind,
      status: "Invited",
      join: { kind: j.kind, basis: JOIN_RULES[j.kind], mandate: mand ? { scope: mand.scope || "", until: mand.until || "" } : null, by: j.by, at: j.at, approvedBy: myId(), approvedAt: now() },
      ...(j.extra || {}),
    });
    notify(j.pid, "Invitation to join " + x.name, "room", { id: x.id });
  }
  if (j.by && j.by !== myId()) notify(j.by, "Join request for " + P(j.pid).name + " " + d.v.toLowerCase() + " in " + x.name, "room", { id: x.id, tab: "members" });
  audit("Join " + d.v, x.id, P(j.pid).name + " · " + j.kind + " · requested by " + P(j.by || x.lead).name);
  ok();
};
A.roomState = (d) => {
  const x = byId("rooms", d.r);
  const from = x.state;
  // JF-46: record who activated a proposal and on what authority, and who approved a workspace pending approval
  if (from === "Proposed" && ["Active", "Pending approval"].includes(d.v))
    x.activation = { by: myId(), at: now(), basis: roomAuthority(null, true).basis };
  if (d.v === "Active" && ["Proposed", "Pending approval"].includes(from))
    x.approval = { by: myId(), at: now(), how: from === "Pending approval" ? "Approved by " + roleName(roleId(), ctxId()) : "Activated by an authorised creator — " + roomAuthority(null, true).basis };
  x.state = d.v;
  x.declineReason = null;
  const pr = S.projects.find((p) => p.room === x.id);
  if (d.v === "Active" && pr && pr.stage !== "Room") {
    pr.history.push({ at: today(), t: WL() + " activated" });
    projRoomCreated(pr, "rooms", x);
  }
  x.members.forEach((m) =>
    notify(m.pid, x.name + " is now " + d.v, "room", { id: x.id }),
  );
  if (d.v === "Pending approval")
    S.assign
      .filter(
        (a) =>
          a.ctx === x.ctx &&
          ["F", "A"].includes(roleBase(a.role)) &&
          !x.members.some((m) => m.pid === a.pid),
      )
      .forEach((a) =>
        notify(a.pid, `${WL()} pending approval: ${x.name}`, "room", {
          id: x.id,
        }),
      );
  audit(WL() + " state", x.id, d.v);
  ok();
};
A.roomDecline = (d) => {
  clearF("rdc");
  modal(
    "Decline activation",
    () =>
      `<form data-f="rdc" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${d.r}">${fi("rdc", "why", "Reason (recorded)", { type: "textarea", rows: 3, req: true })}<div class="actions"><span></span><button class="btn btn-d" type="submit">Decline</button></div></form>`,
  );
};
F.rdc = (d) => {
  if (!validate("rdc", d, { why: ["req"] })) return render();
  const x = byId("rooms", d.r);
  x.state = "Draft";
  x.declineReason = d.why;
  notify(x.lead, "Activation declined for " + x.name + ": " + d.why, "room", {
    id: x.id,
  });
  audit(WL() + " approval declined", x.id, d.why);
  UI.modal = null;
  clearF("rdc");
  ok();
};
// Primary origin and related objects are shown with links so lineage is visible without copying content.
const ORIGIN_ROUTE = { circles: "circle", ropes: "rope", rooms: "room", projects: "project", cards: "card", matches: "match" };
// A linked object the viewer cannot open independently (e.g. a Rope Team they are not in) shows its name only.
function relLink(id) {
  const k = ["circles", "ropes", "rooms", "projects", "cards", "matches"].find((c) => byId(c, id));
  if (!k) return h(id);
  if (k === "ropes" && ropeHiddenId(id)) return h(ROPE_HIDDEN);
  return objOpenable(k, byId(k, id)) ? L(cName(id), ORIGIN_ROUTE[k], { id }) : cName(id) + " " + ic("lock", 12);
}
const originLink = (x) =>
  ropeHiddenId(x.origin.id) ? h(ROPE_HIDDEN) : h(x.origin.type) + (x.origin.id ? " · " + relLink(x.origin.id) : x.origin.basis ? " · " + h(x.origin.basis) : "");
// JF-32: a Workspace formed from a Rope Team the viewer is outside of shows no origin type or name.
const roomOriginType = (x) => (ropeHiddenId(x.origin.id) ? ROPE_HIDDEN : x.origin.type);
// Continue: harvest this cycle (human-completed), then a person decides to start the next cycle.
// JF-92: a successor cycle needs an explicit decision with its basis or mandate, and new memberships. Nobody is
// carried over: the person deciding chooses whom to invite and each invitee accepts for the new cycle. Released
// learning or an AI suggestion never starts a cycle by itself.
const roomCycleHv = (x, cyc) => S.harvests.find((h) => h.scope === x.id && (h.cycle || 1) === cyc && ["Approved", "Released"].includes(h.state));
A.roomContinue = (d) => {
  const x = byId("rooms", d.r);
  const cyc = x.cycle || 1;
  const hv = roomCycleHv(x, cyc);
  if (!hv) {
    toast("Complete this cycle's Learning Harvest first. It records what happened, what did not work and dissent.", "warn");
    return A.newHarvest({ scope: x.id });
  }
  clearF("rcn");
  mselReset("rcn", "invite");
  const people = x.members.filter((m) => m.status === "Active" && m.pid !== myId()).map((m) => ({ pid: m.pid, sub: spaceRole("rooms", x, m.pid) || "" }));
  modal("Start cycle " + (cyc + 1), () => `<form data-f="rcn" class="col fgap" novalidate>${errSum("rcn")}<input type="hidden" name="r" value="${x.id}">${banner("info", "A new cycle is a new decision", "Cycle " + cyc + " is harvested (" + h(hv.scopeName) + ", " + h(hv.state) + "). Starting cycle " + (cyc + 1) + " needs a recorded decision and its basis. Members are not carried over: invite the people for the new cycle; each accepts before they take part.")}${fi("rcn", "decision", "Decision to continue", { type: "textarea", rows: 2, req: true, ph: "e.g. Team meeting 12 Nov agreed a second survey round in Ward 4" })}${fi("rcn", "basis", "Basis or mandate", { req: true, ph: "e.g. Ward council mandate renewed to March 2027" })}${msel("rcn", "invite", "Invite for cycle " + (cyc + 1), people, [], { help: "Each person receives an invitation and joins only if they accept." })}<div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">Record decision and start cycle ${cyc + 1}</button></div></form>`);
};
F.rcn = (d) => {
  if (!validate("rcn", d, { decision: ["req"], basis: ["req"] })) return render();
  const x = byId("rooms", d.r);
  const cyc = x.cycle || 1;
  const hv = roomCycleHv(x, cyc);
  if (!hv) return deny("this cycle's Learning Harvest is not approved yet");
  const inv = [].concat(d.invite || []).filter((p) => p && p !== myId() && x.members.some((m) => m.pid === p && m.status === "Active"));
  x.cycle = cyc + 1;
  (x.cycles = x.cycles || []).push({ cycle: x.cycle, decision: d.decision.trim(), basis: d.basis.trim(), by: myId(), at: now(), hv: hv.id, invited: inv });
  x.members.forEach((m) => {
    if (m.pid === myId() || m.status !== "Active") return;
    if (inv.includes(m.pid)) Object.assign(m, { status: "Invited", cycleInvite: x.cycle });
    else Object.assign(m, { status: "Cycle ended", endedCycle: cyc });
  });
  inv.forEach((p) => notify(p, "You are invited to cycle " + x.cycle + " of " + x.name + ". Accept to take part.", "rooms", {}));
  sysMsg(x, `Cycle ${cyc} harvested. ${me().name} recorded the decision to start cycle ${x.cycle}: ${d.decision.trim()} (basis: ${d.basis.trim()}). ${inv.length} invited.`);
  audit(WL() + " continued", x.id, "cycle " + x.cycle + " · decision: " + d.decision.trim() + " · basis: " + d.basis.trim() + " · invited " + inv.length);
  UI.modal = null;
  clearF("rcn");
  mselReset("rcn", "invite");
  toast("Cycle " + x.cycle + " started. Invitations sent; members join when they accept.");
  ok();
};
A.roomClose = (d) => {
  const x = byId("rooms", d.r);
  if (
    !S.harvests.some(
      (h) => h.scope === x.id && ["Approved", "Released"].includes(h.state),
    )
  ) {
    toast(
      "Complete a Learning Harvest before closing (F07 exit state).",
      "warn",
    );
    return A.newHarvest({ scope: x.id });
  }
  x.state = "Closed";
  audit(WL() + " closed", x.id, "");
  ok();
};
// ---- Deliverables completed → upload evidence → Learning Harvest → profile evolution
// Marking tasks done never completes the Harvest: it needs evidence, then a reviewed and approved Harvest.
function roomFlowState(x) {
  const req = x.tasks.filter((k) => !["Proposed", "Declined", "Cancelled"].includes(k.status) && !k.opt);
  const done = req.filter((k) => k.status === "Done");
  return {
    req,
    done,
    allDone: req.length > 0 && done.length === req.length,
    ev: roomEvidence(x),
    hv: S.harvests.find((v) => v.tpl === 2 && v.scope === x.id && v.subject === myId()),
  };
}
// hvDone: views/evidence.js (Approved or Released)
function roomFlow(x) {
  const st = roomFlowState(x);
  const act = memberOf(x) && x.state === "Active";
  const hv = st.hv;
  const pend = hv ? S.evolution.filter((s) => s.hv === hv.id && s.status === "Pending").length : 0;
  const opt = x.tasks.filter((k) => k.opt && !["Proposed", "Declined", "Cancelled"].includes(k.status)).length;
  const others = S.harvests.filter((v) => v.tpl === 2 && v.scope === x.id && v !== hv);
  const step = (n, title, sub, state, btns) =>
    `<li class="rf-step is-${state}"><span class="rf-n">${state === "done" ? ic("check", 14) : n}</span><div class="rf-b"><b>${title}</b><span class="cap">${sub}</span>${btns ? `<div class="row wrap rf-act">${btns}</div>` : ""}</div></li>`;
  const s1 = st.allDone ? "done" : "cur";
  const s2 = !st.allDone ? "todo" : st.ev.length ? "done" : "cur";
  const s3 = !st.allDone || !st.ev.length ? "todo" : hvDone(hv) ? "done" : "cur";
  const s4 = !hvDone(hv) ? "todo" : pend ? "cur" : "done";
  return card(
    "From deliverables to learning",
    "Deliverables completed → upload evidence → Learning Harvest → profile evolution. Marking tasks done does not complete the Learning Harvest.",
    `<ol class="rf">${step(
      1,
      "Deliverables completed",
      st.req.length
        ? `${st.done.length} of ${st.req.length} required deliverable${st.req.length > 1 ? "s" : ""} done${opt ? ` · ${opt} optional` : ""}`
        : "No required deliverables yet. Add tasks on the Tasks & milestones tab.",
      s1,
      !st.allDone ? L("Open the task board", "room", { id: x.id, tab: "plan" }, "btn btn-s btn-sm") : "",
    )}${step(
      2,
      "Upload evidence",
      !st.allDone
        ? "Available when every required deliverable is done."
        : st.ev.length
          ? `${st.ev.length} evidence item${st.ev.length > 1 ? "s" : ""} submitted for this ${WL()}. Add more if other work needs support.`
          : "All required deliverables are complete. Upload evidence that supports the work: documents, files, links, outputs, records or reflections.",
      s2,
      st.allDone && act
        ? B(ic("upload", 14) + "Upload evidence", "go", { r: "newevidence", link: x.id, from: x.id }, st.ev.length ? "btn-s btn-sm" : "btn-p btn-sm")
        : "",
    )}${step(
      3,
      "Generate Learning Harvest",
      hv
        ? `${pill(hv.state)} ${hvDone(hv) ? "Approved." : "Not complete until it is reviewed and approved."}`
        : st.allDone && st.ev.length
          ? "Built from your Purpose Compass Baseline, the completed deliverables, the evidence, partner contributions and linked records."
          : "Available after evidence is submitted.",
      s3,
      hv
        ? L(ic("sparkle", 14) + "Open Learning Harvest", "harvest", { id: hv.id }, "btn btn-s btn-sm")
        : st.allDone && st.ev.length && act
          ? B(ic("sparkle", 14) + "Generate Learning Harvest", "hvGen", { r: x.id }, "btn-p btn-sm")
          : "",
    )}${step(
      4,
      "Profile evolution",
      !hvDone(hv)
        ? "When the Harvest is approved, possible profile changes are offered to you for review. Nothing is applied automatically."
        : pend
          ? `${pend} suggested change${pend > 1 ? "s" : ""} waiting for your review.`
          : `${hv.evoN || 0} suggestion${hv.evoN === 1 ? "" : "s"} identified · all reviewed.`,
      s4,
      pend ? L("Review profile changes", "profile", { tab: "evo" }, "btn btn-p btn-sm") : "",
    )}</ol>${others.length ? `<p class="cap rf-others">Other members' Learning Harvests for this ${WL()}: ${others.map((v) => L(nm(v.subject), "harvest", { id: v.id }) + " " + pill(v.state)).join(" · ")}</p>` : ""}`,
    "",
    "c12",
  );
}
function roomFlowBanner(x) {
  const st = roomFlowState(x);
  if (!st.allDone || st.hv) return "";
  return `<div class="c12">${banner(
    "ok",
    "All required deliverables are done",
    (st.ev.length
      ? "Evidence has been submitted. Next step: generate the Learning Harvest."
      : "Next step: upload evidence that supports the completed work.") +
      (memberOf(x) && x.state === "Active"
        ? `<span class="row wrap ws-banact">${st.ev.length ? B(ic("sparkle", 14) + "Generate Learning Harvest", "hvGen", { r: x.id }, "btn-p btn-sm") : B(ic("upload", 14) + "Upload evidence", "go", { r: "newevidence", link: x.id, from: x.id }, "btn-p btn-sm")}</span>`
        : ""),
  )}</div>`;
}
// ---- Overview: progress, timeline, next action, wins, reports (Section 7.7 minimum execution features)
function roomOverview(x, pr, lead, ro) {
  const tasks = x.tasks.filter(
    (k) => !["Proposed", "Declined", "Cancelled"].includes(k.status),
  );
  const done = tasks.filter((k) => k.status === "Done").length;
  const ms = x.milestones;
  const msDone = ms.filter((m) => m.status === "Achieved").length;
  const openRisks = x.risks.filter((k) =>
    ["Open", "Escalated"].includes(k.state),
  ).length;
  const next = [
    ...tasks
      .filter((k) => k.status !== "Done")
      .map((k) => ({ ...k, kind: "Task" })),
    ...ms
      .filter((m) => m.status !== "Achieved")
      .map((m) => ({ ...m, kind: "Milestone" })),
  ].sort((a, b) => (a.due || "9").localeCompare(b.due || "9"))[0];
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const kpi = (label, val, sub, w) =>
    `<div class="kpi"><span class="lt">${label}</span><span class="kpi-v">${val}</span>${w != null ? `<div class="progress" aria-hidden="true"><span class="bar" style="width:${w}%"></span></div>` : ""}<span class="cap">${sub}</span></div>`;
  return `<div class="ws-ov"><div class="ws-ov-main"><section class="kpis ws-kpis" aria-label="Progress">${kpi("Tasks done", done + " of " + tasks.length, pct(done, tasks.length) + "% complete", pct(done, tasks.length))}${kpi("Milestones achieved", msDone + " of " + ms.length, "Validated against approved evidence", pct(msDone, ms.length))}${kpi("Open risks", openRisks, openRisks ? "Each has an owner" : "Nothing open")}${kpi("Next due", next ? fmt(next.due) : "—", next ? h(next.kind + ": " + next.t) + dueTag(next.due, false) : "Nothing scheduled")}</section>${roomFlow(x)}
  ${card(
    "Milestone timeline",
    "Key dates and progress. Each milestone is validated by the Steward once all of its evidence is approved.",
    ms.length
      ? `<ol class="mtl ws-tl">${ms
          .slice()
          .sort((a, b) => a.due.localeCompare(b.due))
          .map(
            (m) =>
              `<li class="${m.status === "Achieved" ? "done" : m.status === "In progress" ? "cur" : ""}"><span class="mtl-dot">${m.status === "Achieved" ? ic("check", 13) : ""}</span><div class="col"><b>${h(m.t)}</b><span class="cap">${fmt(m.due)}${dueTag(m.due, m.status === "Achieved")} · ${h(m.status)}${msItems(m).length ? " · evidence approved: " + msItems(m).filter(msItemOk).length + " of " + msItems(m).length : ""}</span></div></li>`,
          )
          .join("")}</ol>`
      : empty(
          "flag",
          "No milestones yet",
          lead
            ? "Add milestones with target dates on the Tasks & milestones tab."
            : "The project lead adds milestones.",
        ),
    L("Tasks & milestones", "room", { id: x.id, tab: "plan" }),
  )}${winsCard(x, lead, ro)}${reportsCard(pr, "rooms", x)}</div>
  <aside class="ws-ov-rail" aria-label="Moving forward">${linkCard("rooms", x)}${stageGate(pr, "rooms", x)}${returnsCard(x)}${wsTeamCard("rooms", x)}</aside></div>`;
}
A.taskDecide = (d) => {
  const x = byId("rooms", d.r);
  const k = x.tasks.find((t) => t.id === d.id);
  k.status = d.v;
  (k.log = k.log || []).push({
    at: now(),
    by: myId(),
    t: d.v === "Declined" ? "Declined" : "Approved and moved to " + d.v,
  });
  sysMsg(x, "Task " + (d.v === "Declined" ? "declined: " : "approved: ") + k.t);
  if (UI.modal) UI.modal = null;
  notify(
    k.by || k.owner,
    `Task ${d.v === "Declined" ? "declined" : "approved"} in ${x.name}: ${k.t}`,
    "room",
    { id: x.id, tab: "plan" },
  );
  if (d.v !== "Declined" && k.owner !== k.by)
    notify(k.owner, "Assigned to you in " + x.name + ": " + k.t, "room", {
      id: x.id,
    });
  audit(
    "Proposed task " + (d.v === "Declined" ? "declined" : "approved"),
    x.id,
    k.t,
  );
  ok();
};
// ---- Collaborator contributions against a defined responsibility (Section 6.4, PCP-10)
const CB_STATES = {
  Submitted: "p-navy",
  "Changes requested": "p-amber",
  "More evidence requested": "p-amber",
  Accepted: "p-green",
};
function roomContribs(x, lead, ro) {
  const rev = sCan("rooms", x, "review") || role() === "A";
  return card(
    "Contributions",
    "Collaborators submit work against their defined responsibility. A Faculty/Steward accepts it, requests changes or asks for more evidence. Accepted contributions join the project record.",
    x.contribs
      .slice()
      .reverse()
      .map(
        (c) =>
          `<article class="rvitem"><div class="rv-h"><span class="av" aria-hidden="true">${ini(c.by)}</span><div class="rv-t"><b>${h(c.t)}</b><span class="cap">${nm(c.by)} · responsibility: ${h(c.resp)} · ${fmt(c.at)}</span></div>${pill(c.status, CB_STATES[c.status])}</div>${c.desc ? `<p class="muted rv-desc">${h(c.desc)}</p>` : ""}${c.att ? `<div class="rv-att">${attCard(c.att)}</div>` : ""}${c.used ? `<div class="rvresp"><span class="cap"><b>How it was used</b></span><p>${h(c.used)}</p></div>` : ""}${c.history && c.history.length > 1 ? `<details class="rv-hist"><summary class="cap">History (${c.history.length})</summary>${c.history.map((hh) => `<p class="cap">${fmt(hh.at)} · ${h(hh.t)}</p>`).join("")}</details>` : ""}<div class="row wrap rv-acts">${rev && !ro && c.status === "Submitted" ? B("Review contribution", "cbReview", { r: x.id, id: c.id }, "btn-p btn-sm") : ""}${c.by === myId() && !ro && ["Changes requested", "More evidence requested"].includes(c.status) ? B("Revise and resubmit", "cbNew", { r: x.id, re: c.id }) : ""}</div></article>`,
      )
      .join("") ||
      empty(
        "award",
        "No contributions yet",
        "Collaborators submit contributions here once they have a defined responsibility.",
      ),
    !ro && sCan("rooms", x, "contribute")
      ? B(
          ic("upload", 14) + "Submit a contribution",
          "cbNew",
          { r: x.id },
          "btn-p btn-sm",
        )
      : "",
  );
}
A.cbNew = (d) => {
  clearF("cbn");
  const x = byId("rooms", d.r);
  const prev = d.re && x.contribs.find((c) => c.id === d.re);
  const myRole = (x.members.find((m) => m.pid === myId()) || {}).role || "";
  UI.form.cbn = prev
    ? { resp: prev.resp, t: prev.t, desc: prev.desc }
    : {
        resp:
          (x.members.find((m) => m.pid === myId()) || {}).req ||
          (myRole.startsWith("Collaborator — ") ? myRole.slice(15) : ""),
      };
  modal(
    prev ? "Revise and resubmit" : "Submit a contribution",
    () =>
      `<form data-f="cbn" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}"><input type="hidden" name="re" value="${d.re || ""}">${prev ? banner("warn", "Steward feedback", h((prev.history.slice(-1)[0] || {}).t || "")) : ""}${fi("cbn", "resp", "Responsibility this delivers against", { req: true, help: "The requirement you were matched or invited for." })}${fi("cbn", "t", "Contribution", { req: true })}${fi("cbn", "desc", "What you are submitting and how it meets the responsibility", { type: "textarea", rows: 3, req: true })}<div class="field"><label class="lbl" for="cbn_f">File (optional)</label><input id="cbn_f" type="file" name="f" class="input" style="padding:8px" accept="${uploadAccept({ ctx: x.ctx })}"><span class="help">${uploadRuleText({ ctx: x.ctx })}.</span></div><div class="actions"><span></span><button class="btn btn-p" type="submit">Submit for steward review</button></div></form>`,
  );
};
F.cbn = (d, form) => {
  if (!validate("cbn", d, { resp: ["req"], t: ["req"], desc: ["req"] }))
    return render();
  const file = form.querySelector("input[type=file]")?.files?.[0];
  const x = byId("rooms", d.r);
  // JF-52: approved types, the programme's size limit and the malware scan
  const chk = file && uploadCheck([file], { where: "Contribution · " + x.name, ctx: x.ctx });
  if (chk && !chk.pass) {
    UI.form.cbn = d;
    UI.err.cbn = { t: chk.msg };
    return chk.quarantined.length ? ok() : render();
  }
  const prev = d.re && x.contribs.find((c) => c.id === d.re);
  const att = file
    ? { n: file.name, mb: +(file.size / 1048576).toFixed(2) }
    : prev
      ? prev.att
      : null;
  if (prev) {
    Object.assign(prev, {
      resp: d.resp,
      t: d.t,
      desc: d.desc,
      att,
      status: "Submitted",
    });
    prev.history.push({ at: today(), t: "Resubmitted after feedback" });
  } else
    x.contribs.push({
      id: uid("cb"),
      by: myId(),
      resp: d.resp,
      t: d.t,
      desc: d.desc,
      att,
      status: "Submitted",
      at: today(),
      used: "",
      history: [{ at: today(), t: "Submitted for steward review" }],
    });
  S.assign
    .filter(
      (a) =>
        a.ctx === x.ctx &&
        x.members.some(
          (m) => m.pid === a.pid && sCan("rooms", x, "review", a.pid),
        ),
    )
    .forEach((a) =>
      notify(
        a.pid,
        "Contribution submitted in " + x.name + ": " + d.t,
        "room",
        { id: x.id, tab: "contribs" },
      ),
    );
  audit("Contribution submitted", x.id, d.t);
  UI.modal = null;
  clearF("cbn");
  toast("Submitted for Faculty/Steward review.");
  ok();
};
A.cbReview = (d) => {
  clearF("cbr");
  const x = byId("rooms", d.r);
  const c = x.contribs.find((y) => y.id === d.id);
  const targets = [
    ...x.tasks
      .filter((k) => !["Declined", "Cancelled"].includes(k.status))
      .map((k) => "Task: " + k.t),
    ...x.milestones.map((m) => "Milestone: " + m.t),
    "Project record",
  ];
  modal(
    "Review contribution",
    () =>
      `<form data-f="cbr" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}"><input type="hidden" name="id" value="${c.id}">${dl(
        [
          ["From", nm(c.by)],
          ["Responsibility", h(c.resp)],
          ["Contribution", h(c.t)],
          ["Detail", h(c.desc)],
        ],
      )}${fi("cbr", "v", "Decision", { type: "select", req: true, opts: ["Accepted", "Changes requested", "More evidence requested"] })}${fi("cbr", "used", "If accepted: where it is used", { type: "select", opts: targets })}${fi("cbr", "note", "Feedback to the contributor", { type: "textarea", rows: 3, req: true })}<div class="actions"><span></span><button class="btn btn-p" type="submit">Record decision</button></div></form>`,
  );
};
F.cbr = (d) => {
  if (!validate("cbr", d, { v: ["req"], note: ["req"] })) return render();
  const x = byId("rooms", d.r);
  const c = x.contribs.find((y) => y.id === d.id);
  c.status = d.v;
  c.reviewer = myId();
  if (d.v === "Accepted")
    c.used = (d.used || "Project record") + " — " + d.note;
  c.history.push({ at: today(), t: d.v + " by " + me().name + ": " + d.note });
  if (d.v === "Accepted")
    S.candidates.push(
      candNew({
        pid: c.by,
        field: "Accepted contribution",
        value: c.t + " (" + x.name + ")",
        source: "Contribution accepted by " + me().name,
        src: { r: "room", p: { id: x.id, tab: "contribs" }, label: x.name + " · " + c.t },
        prov: "Reviewer-verified",
        why: "Your contribution “" + c.t + "” was accepted by " + me().name + ": " + d.note,
        unc: "Based on one reviewer's decision about one contribution.",
      }),
    );
  notify(c.by, `Your contribution “${c.t}” — ${d.v}`, "room", {
    id: x.id,
    tab: "contribs",
  });
  audit("Contribution " + d.v, x.id, c.t);
  UI.modal = null;
  clearF("cbr");
  ok();
};
// ---- link related objects and learning activities by reference (F07 step 4)
A.roomLink = (d) => {
  clearF("rlk");
  const x = byId("rooms", d.r);
  const pr = S.projects.find((p) => p.room === x.id) || {};
  const opts = [
    ...S.templates
      .filter((t) => t.status === "Approved")
      .map((t) => [
        "Learning pathway|" + t.id + "|" + t.name,
        "Learning pathway: " + t.name,
      ]),
    ...(S.resources || [])
      .filter((r) => r.status === "Published")
      .map((r) => [
        "Learning resource|" + r.id + "|" + r.title,
        "Resource: " + r.title,
      ]),
    ...S.cards
      .filter((c) => inCtx(c) && c.status === "Active")
      .map((c) => [
        "Opportunity Card|" + c.id + "|" + c.title,
        "Card: " + c.title,
      ]),
    ...S.records
      .filter(
        (r) =>
          r.state === "Active" &&
          r.linked.some((l) => [x.id, pr.circle, pr.rope].includes(l)),
      )
      .map((r) => [
        "Repository record|" + r.id + "|" + r.title,
        "Record: " + r.title,
      ]),
  ].filter((o) => !x.links.some((l) => o[0].split("|")[1] === l.id));
  modal(
    "Link by reference",
    () =>
      `<form data-f="rlk" class="col" style="gap:14px" novalidate><input type="hidden" name="r" value="${x.id}">${fi("rlk", "obj", "Learning activity, resource, card or record", { type: "select", req: true, ph: "Select", opts })}${banner("info", "Linked, not duplicated", "Only a reference is stored. The object keeps its own permissions; private content stays in its original space.")}<div class="actions"><span></span><button class="btn btn-p" type="submit">Link</button></div></form>`,
  );
};
F.rlk = (d) => {
  if (!validate("rlk", d, { obj: ["req"] })) return render();
  const x = byId("rooms", d.r);
  const [type, id, label] = d.obj.split("|");
  x.links.push({ type, id, label });
  audit("Linked by reference", x.id, type + " " + id);
  UI.modal = null;
  clearF("rlk");
  ok();
};
