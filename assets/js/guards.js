// ---------- AUTHORIZATION LAYER ----------
// Every consequential action is checked here, independent of what the UI shows.
// Returns true, or a human-readable reason that is shown and written to the audit log.
const isSteward = (pid) => {
  const p = byId("projects", pid);
  return (
    p && ((role() === "F" && p.stewards.includes(myId())) || role() === "A")
  );
};
// Inside a space, authority follows the person's role in that space (see views/spaces.js).
const isFac = (cid) => {
  const c = byId("circles", cid);
  return !!c && (sCan("circles", c, "facilitate") || spaceAdmin("circles", c));
};
const isOwnerOrFac = (cid) => {
  const c = byId("circles", cid);
  return !!c && (isFac(cid) || sCan("circles", c, "poll"));
};
const circleMemMgr = (cid) => {
  const c = byId("circles", cid);
  return !!c && (isFac(cid) || sCan("circles", c, "members"));
};
const activeSpace = (kind, id) => {
  const o = byId(kind, id);
  return o && o.state === "Active";
};
const tinvMine = (d) => {
  const i = byId("invites", d.id);
  return !!i && i.kind === "member" && i.pid === myId() && tinvLive(i);
};
// JF-10 own-context checks for user management
const ownAsg = (id) => {
  const a = byId("assign", id);
  return !!a && role() === "A" && a.ctx === ctxId();
};
const ownMember = (pid) =>
  role() === "A" &&
  pid !== myId() &&
  userEditable(pid) &&
  S.assign.some((a) => a.pid === pid && a.ctx === ctxId());
const roomLead = (id) => {
  const x = byId("rooms", id);
  return !!x && (isLead(x) || role() === "A");
};
// JF-39: actions that need an Active card the person can see (Route B, steward nominations). A card the person cannot
// read is reported as not found; a Paused or closed one says why it is unavailable.
const cardOpenFor = (id, what, steward) => {
  const c = byId("cards", id);
  if (!c || !cardReadable(c)) return "card not found";
  if (steward && (role() !== "F" || (c.from && cardSteward(c) !== myId())))
    return "only the card's steward can nominate a match";
  return (
    c.status === "Active" ||
    "this card is " + c.status.toLowerCase() + ", so " + what + " closed"
  );
};
// JF-53: a new version — the person who first shared the file or a project manager, from a place they can open, while
// its space is active; never evidence (it has its own review)
const docReplaceGuard = (d) => {
  const p = byId("projects", d.id);
  const x = p && docCanOpen(p) && docFind(p, d.k);
  return (x && docCanReplace(p, x)) || "only the person who shared this file or a project manager uploads a new version, while its space is active";
};
// JF-53: filing a file in another folder by reference — never evidence or Rope Team content; a Private file only by
// the person who shared it or a project manager; and only into folders the person may add to
const docRefGuard = (d) => {
  const p = byId("projects", d.id);
  const x = p && docCanOpen(p) && docFind(p, d.k);
  if (!(x && docCanRef(p, x))) return "this file cannot be filed elsewhere by you";
  return !d.to || docRefTargets(p, x.fid).some(([v]) => v === d.to) || "you cannot add files to that folder";
};
// JF-56: who may declare a conflict on evidence that is still under review
const evRecuseOk = (d) => {
  const e = byId("evidence", d.id);
  if (!e || !evPending(e) || e.owner === myId()) return "there is nothing for you to recuse from";
  if ((e.recusals || []).some((r) => r.pid === myId())) return "you have already recused from this evidence";
  const revr = evRevAuth(myId(), evCtx(e)) && (!e.assignee || e.assignee === myId());
  const ms = S.rooms.some((x) => (x.milestones || []).some((m) => msItems(m).some((it) => it.ev === e.id && msToReview(it) && (msStewards(x).includes(myId()) || it.alt === myId()))));
  return revr || ms || "only the reviewer of this evidence can recuse from it";
};
// JF-59: one rule for both Harvest forms (see views/evidence.js hvDecideWhy)
const hvActGuard = (x, act) => {
  if (!x) return "Learning Harvest not found";
  if (!["Draft", "Review"].includes(x.state)) return "this Learning Harvest can no longer be edited";
  if (["approve", "reject"].includes(act)) return hvDecideWhy(x) || true;
  if (act === "review" && x.state !== "Draft") return "this Learning Harvest is already in review";
  return x.by === myId() || hvCompleter(x) || "only the person who started the Harvest, or an authorised completer, edits it";
};
const hvContribGuard = (x) =>
  (!!x && ["Draft", "Review"].includes(x.state) && hvMember(x)) ||
  "only the people of this space contribute, while the Harvest is open";
const G = {
  // projects
  // Accepting or asking again needs the project submitted, or the owner's reply to the last clarification request.
  clarify: (d) =>
    (isSteward(d.id) && projDecidable(byId("projects", d.id))) ||
    "only the Organization Admin or an assigned Faculty/Steward can request clarification, once the project is submitted or the owner has replied",
  clar: (d) =>
    (isSteward(d.id) && projDecidable(byId("projects", d.id))) ||
    "only the Organization Admin or an assigned Faculty/Steward can request clarification, once the project is submitted or the owner has replied",
  rejectProj: (d) =>
    (isSteward(d.id) &&
      ["Submitted", "Clarification requested"].includes(
        byId("projects", d.id).status,
      )) ||
    "only the Organization Admin or an assigned Faculty/Steward can reject a project under review",
  prej: (d) =>
    (isSteward(d.id) &&
      ["Submitted", "Clarification requested"].includes(
        byId("projects", d.id).status,
      )) ||
    "only the Organization Admin or an assigned Faculty/Steward can reject a project under review",
  // review conversations (projects and pathways); pathway posts from Messages follow the same rule
  pwchat: (d) => {
    const p = byId("pathways", d.id);
    return (
      (p && !!CONVO.pathway.post(p)) ||
      "only the pathway owner, the Organization Admin and the assigned Steward post in this conversation"
    );
  },
  cv: (d) => {
    const c = CONVO[d.k];
    const o = c && c.get(d.id);
    return (
      (o && !!c.post(o)) ||
      "only the submitter and their reviewers post in this conversation"
    );
  },
  acceptProj: (d) =>
    (isSteward(d.id) && projDecidable(byId("projects", d.id))) ||
    "only an assigned steward can accept a project that is submitted or whose owner has replied to the clarification",
  acc: (d) =>
    (isSteward(d.id) && projDecidable(byId("projects", d.id))) ||
    "only an assigned steward can accept a project that is submitted or whose owner has replied to the clarification",
  finalReview: (d) =>
    (isSteward(d.id) && byId("projects", d.id).stage === "Final review") ||
    "only an assigned steward can review final deliverables",
  submitProj: (d) =>
    byId("projects", d.id)?.owner === myId() ||
    "only the project owner can submit",
  submitFinal: (d) =>
    byId("projects", d.id)?.owner === myId() ||
    "only the project owner can submit final deliverables",
  fin: (d) =>
    byId("projects", d.id)?.owner === myId() ||
    "only the project owner can submit final deliverables",
  // The reviewer is assigned once and cannot be changed afterwards.
  assignStewards: (d) =>
    (role() === "A" && byId("projects", d.id)?.stewards.length === 0) ||
    "only an Organization Admin assigns the reviewer, and only while the project has none",
  asst: (d) =>
    (role() === "A" && byId("projects", d.id)?.stewards.length === 0) ||
    "only an Organization Admin assigns the reviewer, and only while the project has none",
  // circles
  // JF-31: pause and resume only; approval, return and closure have their own actions and authority.
  circleState: (d) => {
    const c = byId("circles", d.id);
    return (
      (c &&
        isFac(d.id) &&
        ((d.v === "Paused/Repair" && c.state === "Active") ||
          (d.v === "Active" && c.state === "Paused/Repair"))) ||
      "only the facilitator pauses an active Circle or resumes a paused one"
    );
  },
  pauseCircle: (d) =>
    (isFac(d.id) && byId("circles", d.id)?.state === "Active") ||
    "only the facilitator can pause an active Circle",
  circleSubmit: (d) =>
    circleSubmitter(byId("circles", d.id)) ||
    "only the person who proposed this draft Circle submits it",
  circleApprove: (d) =>
    circleReviewer(byId("circles", d.id)) ||
    "only the facilitator or an Organization Admin approves a proposed Circle — never the person who proposed it",
  circleReturn: (d) =>
    circleReviewer(byId("circles", d.id)) ||
    "only the facilitator or an Organization Admin returns a proposed Circle — never the person who proposed it",
  cret: (d) => G.circleReturn(d),
  circleComplete: (d) =>
    (byId("circles", d.id)?.state === "Active" &&
      circleCloser(byId("circles", d.id))) ||
    "only the facilitator or an Organization Admin completes an active Circle",
  ccomp: (d) => G.circleComplete(d),
  circleArchive: (d) =>
    (["Completed", "Paused/Repair"].includes(byId("circles", d.id)?.state) &&
      circleCloser(byId("circles", d.id))) ||
    "only the facilitator or an Organization Admin archives a completed or paused Circle",
  carc: (d) => G.circleArchive(d),
  circleInvite: (d) => {
    const c = byId("circles", d.id);
    return (
      (c && c.state === "Active" && memberRec(c)?.status === "Invited") ||
      "there is no open invitation to this Circle"
    );
  },
  memSet: (d) =>
    d.kind && d.kind !== "circles"
      ? true
      : isFac(d.c) || "only the facilitator can change membership",
  memRole: (d) => isFac(d.c) || "only the facilitator can assign member roles",
  newSession: (d) =>
    (isFac(d.id) && activeSpace("circles", d.id)) ||
    "only the facilitator can record sessions in an active Circle",
  ses: (d) => isFac(d.c) || "only the facilitator can record sessions",
  newPoll: (d) =>
    (isOwnerOrFac(d.id) && activeSpace("circles", d.id)) ||
    "only the project owner or facilitator can open a poll in an active Circle",
  poll: (d) =>
    isOwnerOrFac(d.c) ||
    "only the project owner or facilitator can open a poll",
  closePoll: (d) =>
    isOwnerOrFac(d.c) ||
    "only the project owner or facilitator can close a poll",
  repoll: (d) =>
    isOwnerOrFac(d.c) || "only the project owner or facilitator can re-poll",
  // BF-09: advisory AI source check on an open Circle vote; any active member, never changes the vote
  aiCheck: (d) => {
    const c = byId("circles", d.c);
    return (
      (!!c && memberOf(c) && c.state === "Active") ||
      "only members of an active Circle run the AI source check"
    );
  },
  chat: (d) => {
    const o = byId(d.kind, d.c);
    return (
      (o && memberOf(o) && o.state === "Active") ||
      "you can post only as an active member of an active space"
    );
  },
  rec: (d) => {
    const c = byId("circles", d.c);
    return (
      (c && (memberOf(c) || isFac(d.c)) && c.state === "Active") ||
      "records can be added only by members while the Circle is active"
    );
  },
  inviteMem: (d) =>
    d.kind === "circles"
      ? isFac(d.c) || "only the facilitator can invite"
      : (() => {
          const x = byId("ropes", d.c);
          return (
            (x &&
              (x.mentor === myId() ||
                x.members.some(
                  (m) => m.pid === myId() && m.role === "Facilitator",
                ))) ||
            "only the mentor or facilitator can invite"
          );
        })(),
  resolveConcern: (d) =>
    isFac(d.c) || "only the facilitator can resolve concerns",
  escalateConcern: (d) =>
    isFac(d.c) || "only the facilitator can escalate concerns",
  doneCommit: (d) => {
    const c = byId("circles", d.c);
    const x = c && c.commitments.find((y) => y.id === d.id);
    return (
      (x && (x.by === myId() || isFac(d.c))) ||
      "only the person who made the commitment or the facilitator can close it"
    );
  },
  // rope teams & mentors
  mentorReq: (d) =>
    (byId("mentorReqs", d.id)?.to === myId() &&
      byId("mentorReqs", d.id).status === "Pending") ||
    "only the requested mentor can respond",
  checkin: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor records check-ins",
  ck: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor records check-ins",
  reqFinal: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor can finalise requirements",
  privNote: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor can add private notes",
  supStatus: (d) => {
    const x = byId("ropes", d.r);
    return (
      (x &&
        (x.mentor === myId() ||
          x.members.some(
            (m) => m.pid === myId() && m.role === "Facilitator",
          ))) ||
      "only the mentor or facilitator can manage support requests"
    );
  },
  ropeClose: (d) => {
    const x = byId("ropes", d.id);
    return (
      (x &&
        (x.mentor === myId() ||
          x.members.some(
            (m) => m.pid === myId() && m.role === "Facilitator",
          ))) ||
      "only the mentor or facilitator can close a Rope Team"
    );
  },
  // rooms
  newRoom: () =>
    can("rooms") || "you cannot create or propose a workspace in this role",
  nr: () =>
    can("rooms") || "you cannot create or propose a workspace in this role",
  ri: (d) => {
    const x = byId("rooms", d.r);
    return (
      (x && memberOf(x) && x.state === "Active") ||
      "only members can add items to an active workspace"
    );
  },
  taskStatus: (d) => {
    const x = byId("rooms", d.r);
    const t = x && x.tasks.find((k) => k.id === d.id);
    return (
      (t && (roomLead(d.r) || t.owner === myId()) && x.state === "Active") ||
      "only the task owner or project lead can change a task"
    );
  },
  itemState: (d) => {
    const x = byId("rooms", d.r);
    const it = x && x[d.k].find((k) => k.id === d.id);
    return (
      (x &&
        x.state === "Active" &&
        (roomLead(d.r) || (it && it.owner === myId()))) ||
      "only the item owner or project lead can change this"
    );
  },
  winApprove: (d) =>
    roomLead(d.r) || "only the project lead can approve a visible win",
  // JF-64: releasing a win (to a named audience) is a separate step from approving it
  winRelNew: (d) => roomLead(d.r) || "only the project lead can release a visible win",
  wrel: (d) => roomLead(d.r) || "only the project lead can release a visible win",
  winRelOff: (d) => roomLead(d.r) || "only the project lead can withdraw a win's release",
  msAchieve: () =>
    role() === "F" ||
    hasB("Reviewer") ||
    "only a Reviewer can validate an evidence-linked milestone",
  coState: (d) => {
    const x = byId("rooms", d.r);
    const c = x && x.changes.find((y) => y.id === d.id);
    if (!c) return "not found";
    // Ordinary changes (tasks, schedule, resources) are the project lead's call; protected changes (charter, outcome,
    // membership, milestones, evidence rules) need a Faculty/Steward or Organization Admin.
    const prot = c.kind !== "Ordinary";
    if (["Reviewed"].includes(d.v))
      return (
        (!prot && roomLead(d.r)) ||
        role() === "F" ||
        hasB("Reviewer") ||
        "only a Faculty/Steward or Reviewer can review a protected change"
      );
    if (d.v === "Approved")
      return (
        (!prot && roomLead(d.r)) ||
        ["F", "A"].includes(role()) ||
        "a protected change needs human approval by a Faculty/Steward or Organization Admin"
      );
    return (
      roomLead(d.r) || "only the project lead can move implementation forward"
    );
  },
  roomState: (d) => {
    const x = byId("rooms", d.r);
    if (!x) return "not found";
    if (d.v === "Active" && x.state === "Pending approval")
      return (
        ["F", "A"].includes(role()) ||
        "activation needs approval by a Faculty/Steward or Organization Admin"
      );
    if (x.state === "Proposed")
      return (
        canCreateRoom() || "only an authorised creator can activate a proposal"
      );
    return memberOf(x) || "members only";
  },
  roomDecline: () =>
    ["F", "A"].includes(role()) || canCreateRoom() || "not permitted",
  // joinDecide: see further down (JF-46 explicit approval)
  roomMem: (d) =>
    roomLead(d.r) || "only the project lead can change membership",
  roomInviteNew: (d) => roomLead(d.r) || "only the project lead can invite",
  rin: (d) => roomLead(d.r) || "only the project lead can invite",
  roomClose: (d) =>
    roomLead(d.r) || "only the project lead can close the workspace",
  // opportunities & matching
  // JF-39: the card state machine lives here, not only on screen. Owner only, along CARD_FLOW (views/opportunities.js):
  // closed cards (Fulfilled/Closed, Withdrawn, Expired) are never republished, and nothing resumes past its expiry date.
  cardState: (d) => {
    const c = byId("cards", d.id);
    if (!c || c.owner !== myId())
      return "only the card owner can change its status";
    if (!(CARD_FLOW[c.status] || []).includes(d.v))
      return CARD_CLOSED.includes(c.status)
        ? "this card is " + c.status.toLowerCase() + " — a closed card cannot be republished or changed"
        : "a " + c.status.toLowerCase() + " card cannot move to " + d.v;
    if (d.v === "Active" && c.expires < today())
      return "the expiry date has passed — edit the card first";
    return true;
  },
  nominate: (d) => cardOpenFor(d.id, "nominations are", true),
  nom: (d) => cardOpenFor(d.id, "nominations are", true),
  interest: (d) => {
    const c = byId("cards", d.id);
    if (c && c.status !== "Active" && cardReadable(c))
      return "this card is " + c.status.toLowerCase() + ", so it is not taking interest";
    return (
      (c &&
        c.status === "Active" &&
        cardVisible(c) &&
        c.owner !== myId() &&
        !c.interest.includes(myId())) ||
      "you cannot express interest in this card"
    );
  },
  // Route B only on an Active card the person can see
  routeB: (d) =>
    ["P", "C", "F", "M"].includes(role())
      ? cardOpenFor(d.id, "direct collaboration is")
      : "direct collaboration is proposed by a programme member from an opportunity",
  // JF-44 Route A: only the assigned steward records the relevance and mandate checks and approves.
  mbApprove: (d) => G.mbState({ ...d, v: "Awaiting consent" }),
  mbap: (d) => G.mbState({ ...d, v: "Awaiting consent" }),
  mbState: (d) => {
    const m = byId("matches", d.id);
    return (
      (m && role() === "F" && m.steward === myId()) ||
      "only the assigned steward can decide on a Match Brief"
    );
  },
  mbEdit: (d) => {
    const m = byId("matches", d.id);
    return (
      (m && role() === "F" && m.steward === myId()) ||
      "only the assigned steward can edit a Match Brief"
    );
  },
  mbConsent: (d) => {
    const m = byId("matches", d.id);
    return (
      (m &&
        (m.a === myId() || m.b === myId()) &&
        m.status === "Awaiting consent") ||
      "only a party can consent, after steward approval"
    );
  },
  // post-introduction outcomes: only a party, only on an active introduction, only until a final outcome is recorded
  mbNext: (d) => {
    const m = byId("matches", d.id);
    return (
      (m &&
        (m.a === myId() || m.b === myId()) &&
        m.status === "Introduced" &&
        !m.project &&
        !INTRO_FINAL.includes(m.introState)) ||
      "only a party records what happened next, once, after both have consented"
    );
  },
  rbNext: (d) => {
    const c = byId("cards", d.c);
    const p = c && (c.proposals || []).find((x) => x.id === d.id);
    return (
      (p &&
        [p.from, p.to].includes(myId()) &&
        p.status === "Accepted" &&
        !INTRO_FINAL.includes(p.introState)) ||
      "only a party records what happened next, once the direct collaboration is accepted"
    );
  },
  introLink: (d) => {
    const v = viaOf(d.via);
    return (
      (v &&
        v.parties.includes(myId()) &&
        !INTRO_FINAL.includes(v.o.introState)) ||
      "only a party can link this introduction to a workspace"
    );
  },
  ilk: (d) => {
    const v = viaOf(d.via);
    return (
      (v &&
        v.parties.includes(myId()) &&
        !INTRO_FINAL.includes(v.o.introState)) ||
      "only a party can link this introduction to a workspace"
    );
  },
  rb: (d) =>
    ["P", "C", "F", "M"].includes(role())
      ? cardOpenFor(d.id, "direct collaboration is")
      : "direct collaboration is proposed by a programme member from an opportunity",
  // the invited person may always decline; accepting needs the card to be Active (JF-39)
  rbDecide: (d) => {
    const c = byId("cards", d.c);
    const p = c && (c.proposals || []).find((x) => x.id === d.id);
    if (!p || p.to !== myId() || p.status !== "Awaiting consent" || !["Accepted", "Declined"].includes(d.v))
      return "only the invited party can respond";
    if (d.v === "Declined") return true;
    if (c.status !== "Active") return "this card is " + c.status.toLowerCase() + ", so direct collaboration cannot be accepted";
    // JF-44: accepting re-runs the context and restriction checks; a change since the invitation stops it.
    const c2 = p.ctx || c.ctx;
    if (!rbActive(p.from, c2) || !rbActive(p.to, c2)) return "both people must still be active in " + ctxName(c2);
    // The reason is not named: it may be another person's concern, dispute or agreement status.
    const res = rbRestrictions(p.from, p.to, c2, c);
    return !res.length || "a restriction now applies, so this invitation can no longer be accepted. A steward can review an introduction instead";
  },
  // evidence
  // JF-56: an active Evidence Review Authority (Reviewer bundle inside its dates), with no conflict, to whom the
  // item is assigned (or who picks up an unassigned one)
  evr: (d) => {
    const e = byId("evidence", d.id);
    if (!e) return "evidence not found";
    if (!evRevAuth(myId(), evCtx(e)))
      return "only an active Evidence Review Authority (the Reviewer bundle, inside its active dates) reviews evidence";
    const c = evConflict(e, myId());
    if (c) return "you " + c + ", so you cannot review it — it goes to another eligible reviewer";
    return (
      !e.assignee || e.assignee === myId() ||
      "this evidence is assigned to " + P(e.assignee).name + " for review"
    );
  },
  // recusal: the assigned (or eligible) reviewer, or a Steward / routed reviewer of a milestone it is waiting on
  evRecuse: (d) => evRecuseOk(d),
  evrc: (d) => evRecuseOk(d),
  evResub: (d) =>
    byId("evidence", d.id)?.owner === myId() ||
    "only the submitter can resubmit",
  evWithdraw: (d) =>
    byId("evidence", d.id)?.owner === myId() ||
    "only the owner can withdraw evidence",
  relNew: (d) =>
    byId("evidence", d.id)?.owner === myId() ||
    "only the owner can authorise a release",
  // confidentiality: the owner sets it; a Reviewer (not the owner) may raise it. Comments: anyone who can see it.
  evConf: (d) => {
    const e = byId("evidence", d.id);
    return (
      (e && (e.owner === myId() || hasB("Reviewer"))) ||
      "only the owner or a Reviewer can change confidentiality"
    );
  },
  evcf: (d) => {
    const e = byId("evidence", d.id);
    return (
      (e && (e.owner === myId() || hasB("Reviewer"))) ||
      "only the owner or a Reviewer can change confidentiality"
    );
  },
  evc: (d) => {
    const e = byId("evidence", d.id);
    return (
      (e && evVisible(e) && role() !== "S") ||
      "only people who can see this evidence can comment on it"
    );
  },
  hvRelNo: (d) =>
    (isReleaseReviewer() && hvCtx(byId("harvests", d.id) || {}) === ctxId()) ||
    "only an Organization Admin of this context withholds a release",
  relDecide: (d) => {
    const x = byId("releases", d.id);
    if (!x) return "not found";
    const e = byId("evidence", x.ev);
    if (["Released", "Withheld after disclosure review"].includes(d.v))
      return (
        evReviewsHere(e) ||
        "only an Organization Admin of this context completes disclosure review for a release"
      );
    return e.owner === myId() || "only the evidence owner decides on a release";
  },
  // JF-92: only released learning is reused, by a person who can see it and has authority in a receiving space;
  // only the project lead or facilitator starts a successor cycle, with a recorded decision
  lrNew: (d) => {
    const x = byId("harvests", d.hv);
    if (!x) return "Learning Harvest not found";
    if (x.state !== "Released") return "only released learning can be reused";
    return (lrSeesSrc(x) && lrTargets(x).length > 0) || "only someone who can see this learning and has authority in a receiving space reuses it";
  },
  lr: (d) => G.lrNew(d),
  rcn: (d) => (roomLead(d.r) && byId("rooms", d.r).state === "Active") || "only the project lead or facilitator starts a new cycle",
  // JF-91: corrections and withdrawals of a source; a claim owner reviews a claim marked by one
  evCorrect: (d) =>
    evCorrectable(byId("evidence", d.id)) ||
    "only the owner corrects approved, active evidence",
  evcr: (d) => G.evCorrect(d),
  hvCorrect: (d) =>
    hvCorrectable(byId("harvests", d.id)) ||
    "only the Harvest's creator or an authorised completer corrects or withdraws an approved or released Harvest",
  hvcr: (d) => G.hvCorrect(d),
  claimReconfirm: (d) => {
    const c = byId("claims", d.id);
    return (c && c.pid === myId() && c.state === "Review required") || "only the claim's owner reviews it";
  },
  // JF-58: only a person the release identifies, while their approval is still awaited
  relHolder: (d) => {
    const x = byId("releases", d.id);
    const y = x && relHolderOf(x);
    return (
      (y && y.status === "Awaiting approval" && x.status === RR_HOLD && ["Approved", "Declined"].includes(d.v)) ||
      "only a person this evidence identifies approves or declines its release"
    );
  },
  repoDelOk: () =>
    role() === "A" || "only an Organization Admin approves deletion",
  // harvest
  hvRel: (d) =>
    d.v === "Released"
      ? (isReleaseReviewer() && hvCtx(byId("harvests", d.id) || {}) === ctxId()) ||
        "only an Organization Admin of this context authorises a public or funder release"
      : (hvDone(byId("harvests", d.id)) && hvCompleter(byId("harvests", d.id))) ||
        "only an authorised Facilitator, Reviewer or Project Lead can request release, after approval",
  hvCand: (d) =>
    (hvDone(byId("harvests", d.id)) && hvCompleter(byId("harvests", d.id))) ||
    "only an authorised Facilitator, Reviewer or Project Lead can offer candidates, after approval",
  // JF-59: the general Harvest form — edits by the creator or an authorised completer while Draft or Review;
  // send for review from Draft; approve / reject by an authorised completer who is not the creator, once in Review
  hve: (d) => hvActGuard(byId("harvests", d.id), d.act),
  // contributions (dissent included) from the people of the space while the Harvest is open
  hvContrib: (d) => hvContribGuard(byId("harvests", d.id)),
  hc: (d) => hvContribGuard(byId("harvests", d.id)),
  // pathway & profile
  // Same rule as pwDec: an authorised Reviewer in the context, never the author or the participant.
  pwReview: (d) => G.pwDec(d),
  pwr: (d) => G.pwDec(d),
  // Recommend Pathways: only the participant activates a recommendation; recommenders never activate it. A custom or
  // out-of-rules pathway also needs a recorded Reviewer approval, whoever recommended it (JF-23).
  pwAccept: (d) => {
    const p = byId("pathways", d.id);
    if (!(p && p.pid === myId() && p.state === PW_REC))
      return "only the participant accepts a pathway recommended to them";
    return (
      pwApprovedOk(p) ||
      "this pathway needs an authorised Reviewer's approval before it can be accepted"
    );
  },
  pwChange: (d) =>
    (byId("pathways", d.id)?.pid === myId() &&
      byId("pathways", d.id).state === PW_REC) ||
    "only the participant asks for changes to a pathway recommended to them",
  pwc: (d) => G.pwChange(d),
  pwStep: (d) =>
    byId("pathways", d.id)?.pid === myId() ||
    "only the participant completes their own steps",
  proposePathway: (d) =>
    pwCanRecommend(d.pid) ||
    "only a Facilitator, Circle Steward or the participant’s Rope Team mentor recommends a pathway, within their context",
  pp: (d) => G.proposePathway(d),
  pwAsk: () =>
    roleBase(role()) === "P" ||
    "only participants request a pathway recommendation",
  pwa: (d) =>
    (roleBase(role()) === "P" &&
      (d.to === "any" || pwAskTo().some(([x]) => x === d.to))) ||
    "send the request to a Facilitator, Circle Steward or your Rope Team mentor in this programme",
  pwAskWithdraw: (d) =>
    (byId("pwReqs", d.id)?.pid === myId() &&
      byId("pwReqs", d.id).status === "Open") ||
    "only the participant withdraws their open request",
  cand: (d) =>
    byId("candidates", d.id)?.pid === myId() ||
    "only the participant decides on their profile",
  // funding & payments
  // BF-08: staged project funding, tranches, progress summaries and pitches are outside the Alpha boundary.
  tranche: () => "Staged project funding and pitches are outside the Alpha",
  hold: () => "Staged project funding and pitches are outside the Alpha",
  summary: () => "Staged project funding and pitches are outside the Alpha",
  sum: () => "Staged project funding and pitches are outside the Alpha",
  fundApprove: () => "Staged project funding and pitches are outside the Alpha",
  fundSign: () => "Staged project funding and pitches are outside the Alpha",
  fundInterest: () =>
    "Staged project funding and pitches are outside the Alpha",
  fundSave: () => "Staged project funding and pitches are outside the Alpha",
  fr: () => "Staged project funding and pitches are outside the Alpha",
  pitchNew: () => "Staged project funding and pitches are outside the Alpha",
  pit: () => "Staged project funding and pitches are outside the Alpha",
  pitchDecide: () => "Staged project funding and pitches are outside the Alpha",
  // A sponsor asks for an identifiable story only through a separate release request (owner, then Organization Admin).
  storyReq: (d) =>
    (role() === "S" && sponsorCleared().some((e) => e.id === d.id)) ||
    "only a sponsor can request a story, and only about evidence already cleared for funder reports",
  story: (d) =>
    (role() === "S" && sponsorCleared().some((e) => e.id === d.id)) ||
    "only a sponsor can request a story, and only about evidence already cleared for funder reports",
  invPay: (d) =>
    S.payments.some(
      (p) => p.id === d.id && p.pid === myId() && p.state === "Invoice due",
    ) || "only the invoiced sponsor pays this invoice",
  prodRel: () =>
    isFinanceAdmin() ||
    "only the Platform Administrator approves and releases products",
  prodRetire: () =>
    isFinanceAdmin() || "only the Platform Administrator retires products",
  prodNew: () =>
    role() === "A" ||
    isFinanceAdmin() ||
    "only an Organization Admin or the Platform Administrator drafts products",
  entGrant: () =>
    role() === "A" ||
    isFinanceAdmin() ||
    "only an authorised administrator grants access",
  eg: () =>
    role() === "A" ||
    isFinanceAdmin() ||
    "only an authorised administrator grants access",
  entRevoke: () =>
    role() === "A" ||
    isFinanceAdmin() ||
    "only an authorised administrator revokes access",
  reconcile: () =>
    isFinanceAdmin() || "only the Platform Administrator reconciles payments",
  poolNew: () =>
    role() === "A" ||
    isFinanceAdmin() ||
    "only Finance/Organization administration creates seat pools",
  // Sponsors see seat counts only (BF-08): naming or changing individual seat holders stays with the programme / institution.
  seatAssign: (d) =>
    (byId("seatPools", d.sp)?.sponsor === myId() && role() !== "S") ||
    role() === "A" ||
    "only the programme or institution assigns seats; sponsors see seat counts only",
  seat: (d) =>
    (byId("seatPools", d.sp)?.sponsor === myId() && role() !== "S") ||
    role() === "A" ||
    "only the programme or institution changes seats; sponsors see seat counts only",
  // administration
  // JF-10: an Organization Admin acts only on role assignments in the context they are working in. Another
  // context's assignment is reported as not found, never as forbidden (same rule as invitations).
  userManage: (d) =>
    ownAsg(d.id) || "user not found in this organization",
  userStatus: (d) =>
    (ownAsg(d.id) && byId("assign", d.id).pid !== myId()) ||
    "user not found in this organization",
  // membership in this context: suspend or lift, never your own, never a Platform Administrator
  memberSuspend: (d) =>
    ownMember(d.pid) || "user not found in this organization",
  msus: (d) => ownMember(d.pid) || "user not found in this organization",
  memberLift: (d) =>
    (ownMember(d.pid) && !!ctxSusp(d.pid, ctxId())) ||
    "there is no suspension to lift in this organization",
  // user accounts: Organization Admin only; never their own or a Platform Administrator's account
  userNew: () => role() === "A" || "only an Organization Admin adds users",
  userView: (d) =>
    ownAsg(d.id) || "user not found in this organization",
  userEdit: (d) =>
    (ownAsg(d.id) && userEditable(byId("assign", d.id).pid)) ||
    "you cannot edit this account",
  usr: (d) =>
    (role() === "A" &&
      (!d.aid ||
        (ownAsg(d.aid) && userEditable(byId("assign", d.aid).pid)))) ||
    "you cannot edit this account",
  // Deleting closes the whole identity, so an Organization Admin may do it only when every role the person holds is
  // in this context. Someone who also belongs elsewhere is suspended here instead (JF-10).
  userDel: (d) =>
    (role() === "A" &&
      S.people.some((p) => p.id === d.pid && p.status !== "Deleted") &&
      userEditable(d.pid) &&
      S.assign.some((a) => a.pid === d.pid && a.ctx === ctxId()) &&
      (S.assign.every((a) => a.pid !== d.pid || a.ctx === ctxId()) ||
        "this person also belongs to another organization: suspend their access here instead; only the Platform Administrator can close the whole account")) ||
    "you cannot delete this account",
  // account state (global identity): Platform Administrator only, never their own account
  acctStatus: (d) =>
    (role() === "T" &&
      d.pid !== myId() &&
      S.people.some((p) => p.id === d.pid && p.status !== "Deleted")) ||
    "only the Platform Administrator changes the state of a whole account",
  invNew: () => role() === "A" || "only administrators create invitations",
  // An Organization Admin invites only into, and manages only the invitations of, the tenant they are working in.
  // Another tenant's invitation is reported as not found, never as forbidden.
  inv: (d) =>
    (role() === "A" && d.ctx === ctxId()) ||
    "only an Organization Admin of this tenant creates invitations for it",
  invAct: (d) => {
    const i = byId("invites", d.id);
    return (i && role() === "A" && i.ctx === ctxId()) || "invitation not found";
  },
  // tenant invitations: only the invited person answers, and only while the invitation is open
  tinvAccept: (d) => tinvMine(d) || "there is no invitation to respond to",
  tinvReject: (d) => tinvMine(d) || "there is no invitation to respond to",
  cfg: () => role() === "A" || "only administrators change configuration",
  // JF-90 layer 4: outcome indicators are recorded by the Organization Admin of the context, never derived.
  ocNew: () => role() === "A" || "only an Organization Admin records outcome indicators",
  oc: () => role() === "A" || "only an Organization Admin records outcome indicators",
  vote: (d) =>
    d.c
      ? true
      : role() === "A" || "only an Organization Admin changes the voting rule",
  cfgRestore: () =>
    role() === "A" || "only an Organization Admin restores configuration",
  packAct: () => role() === "A" || "only an Organization Admin activates packs",
  // build-freeze configuration: pack envelope, voting parameters, versions, organisation requests
  packCfg: () =>
    role() === "A" || "only an Organization Admin configures packs",
  pkc: () => role() === "A" || "only an Organization Admin configures packs",
  // JF-52: the programme's upload policy (size limit, approved types, share-link expiry)
  uplcfg: () =>
    role() === "A" || "only an Organization Admin sets the upload policy",
  votecfg: () =>
    role() === "A" ||
    "only an Organization Admin changes voting parameters (vote weight is frozen)",
  cfgSave: () =>
    role() === "A" || "only an Organization Admin saves configuration versions",
  cfgExport: () =>
    ["A", "T"].includes(role()) || "only administrators export configuration",
  helpq: () => !!S.session || "sign in to contact support",
  sqr: (d) => {
    const q = byId("supportQueries", d.id);
    return (
      (sqMine(q) && q.status !== "Closed") ||
      "only the person who sent this request can reply, while it is not closed"
    );
  },
  sqfwd: (d) =>
    (role() === "A" && sqAdmin(byId("supportQueries", d.id)) && !byId("supportQueries", d.id).fwd) ||
    "only an Organization Admin in the context this request was sent in can forward it, once",
  squ: (d) =>
    sqAdmin(byId("supportQueries", d.id)) ||
    "only the Platform Administrator or an Organization Admin in the context this request was sent in can update it",
  sqProg: (d) =>
    sqAdmin(byId("supportQueries", d.id)) ||
    "only the Platform Administrator or an Organization Admin in the context this request was sent in can update it",
  sqView: (d) =>
    sqSees(byId("supportQueries", d.q)) ||
    "only the requester, Organization Admins in its context and the Platform Administrator can open these attachments",
  sqDl: (d) =>
    sqSees(byId("supportQueries", d.q)) ||
    "only the requester, Organization Admins in its context and the Platform Administrator can download these attachments",
  taskAccept: (d) => {
    const x = byId("rooms", d.r);
    const k = x && x.tasks.find((t) => t.id === d.id);
    return (
      (k &&
        d.v === "Accepted" &&
        k.owner === myId() &&
        k.acc === "Pending" &&
        !["Declined", "Cancelled"].includes(k.status) &&
        x.state === "Active") ||
      "only the assignee accepts or declines a task assigned to them"
    );
  },
  // JF-54: only a deliberate Promote by a posting member who can create evidence; once per attachment.
  msgPromote: (d) => {
    if (!PRM_KINDS.includes(d.k)) return "only files in a Circle, Rope Team or " + WL() + " conversation can be promoted";
    const [o, m] = prmMsg(d);
    if (!o || !m || !attOf(m) || m.hidden) return "attachment not found";
    if (m.prom) return "this attachment has already been promoted to evidence";
    return prmCan(d.k, o, m) || "only active members who can submit evidence promote a chat attachment";
  },
  prmForm: (d) => G.msgPromote(d),
  prm: (d) => G.msgPromote(d),
  // JF-48: decline (with a reason) is the assignee's own; reassign and cancel are the project lead's.
  taskDeclineDlg: (d) => G.taskAccept({ ...d, v: "Accepted" }),
  tkd: (d) => G.taskAccept({ ...d, v: "Accepted" }),
  taskReassignDlg: (d) => {
    const x = byId("rooms", d.r);
    const k = x && x.tasks.find((t) => t.id === d.id);
    return (
      (k &&
        roomLead(d.r) &&
        x.state === "Active" &&
        !["Done", "Declined", "Cancelled"].includes(k.status)) ||
      "only the project owner or facilitator reassigns an open task"
    );
  },
  tkra: (d) => {
    const r = G.taskReassignDlg(d);
    if (r !== true) return r;
    const x = byId("rooms", d.r);
    const k = x.tasks.find((t) => t.id === d.id);
    return (
      !d.owner ||
      (d.owner !== k.owner &&
        x.members.some((m) => m.pid === d.owner && ["Active", "Invited"].includes(m.status))) ||
      "choose someone else on this team"
    );
  },
  taskCancelDlg: (d) => {
    const x = byId("rooms", d.r);
    const k = x && x.tasks.find((t) => t.id === d.id);
    return (
      (k &&
        roomLead(d.r) &&
        x.state === "Active" &&
        k.acc === "Declined by assignee" &&
        !["Declined", "Cancelled"].includes(k.status)) ||
      "only the project owner or facilitator cancels a task, after its assignee declined"
    );
  },
  tkc: (d) => G.taskCancelDlg(d),
  taskSelfAssign: (d) =>
    (roomLead(d.r) && byId("rooms", d.r).state === "Active") ||
    "only the project owner or facilitator decides whether members may assign tasks to themselves",
  roomContinue: (d) =>
    roomLead(d.r) ||
    "only the project lead continues a " + WL() + " into a new cycle",
  accessDecide: (d) =>
    (role() === "A" &&
      (S.accessReqs || []).some(
        (r) =>
          r.id === d.id &&
          r.ctx === ctxId() &&
          r.status === "Awaiting approval",
      )) ||
    "only an Organization Admin in that programme decides access requests",
  roleDecide: (d) => {
    const a = byId("assign", d.id);
    return (
      (ownAsg(d.id) && a.pid !== myId()) ||
      (a && a.ctx !== ctxId()
        ? "user not found in this organization"
        : "only an Organization Admin of this organization approves roles — never their own")
    );
  },
  aiRev: () =>
    hasB("Reviewer") ||
    "only a Reviewer releases consequential AI outputs",
  // platform
  ctxAdmin: () => role() === "T" || "not permitted",
  cxa: () => role() === "T" || "not permitted",
  aiToggle: () => role() === "T" || "not permitted",
  backup: () => role() === "T" || "not permitted",
  restoreTest: () => role() === "T" || "not permitted",
  revokeSessions: () => role() === "T" || "not permitted",
  lms: () => role() === "T" || "not permitted",
  // incidents
  incAct: (d) => {
    const i = byId("incidents", d.id);
    if (!i) return "not found";
    if (d.v === "Appealed")
      return (
        (i.by === myId() && i.state === "Decision recorded") ||
        "only the reporter can appeal a recorded decision"
      );
    return (
      incOwnerOf(i) ||
      "only an Organization Admin of this context manages cases, never their own report"
    );
  },
  incfwd: (d) => {
    const i = byId("incidents", d.id);
    return (
      (role() === "A" && incOwnerOf(i) && i.to !== "platform" && !i.fwd && i.state !== "Closed") ||
      "only an Organization Admin of this context can forward a member’s open case, once"
    );
  },
  incPause: (d) =>
    incOwnerOf(byId("incidents", d.id)) ||
    "only an Organization Admin of this context applies an emergency pause",
  incDecide: (d) =>
    incOwnerOf(byId("incidents", d.id)) ||
    "only an Organization Admin of this context records decisions",
  icd: (d) =>
    incOwnerOf(byId("incidents", d.id)) ||
    "only an Organization Admin of this context records decisions",
};
Object.assign(G, {
  resState: () =>
    role() === "A" || "only an Organization Admin moderates resources",
  resNew: () =>
    ["A", "F", "M"].includes(role()) ||
    "only administrators, facilitators and mentors add resources",
  res: () => ["A", "F", "M"].includes(role()) || "not permitted",
  initNew: () =>
    role() === "A" ||
    "only an Organization Admin publishes sponsor initiatives",
  ini: () => role() === "A" || "not permitted",
  xoNew: () =>
    role() === "C" ||
    "only an organization member requests cross-organization sharing",
  xo: () => role() === "C" || "not permitted",
  ropeContrib: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor records contributions",
  ropeFeedback: (d) =>
    byId("ropes", d.id)?.mentor === myId() || "only the mentor sends feedback",
  suggestOpp: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor suggests opportunities",
  orgEdit: () =>
    (["C", "A"].includes(role()) && !!me().org) ||
    "only an organization member edits its profile",
  circleSummary: (d) =>
    isFac(d.id) || "only the facilitator drafts a Circle summary",
  summaryDecide: (d) =>
    isFac(d.id) || "only the facilitator reviews the summary",
  tplOrg: () => role() === "A" || "only administrators edit templates",
  // Organization Admin owns the approved template library (create, version, publish / retire)
  tplNew: () =>
    role() === "A" || "only the Organization Admin creates pathway templates",
  tpl: () =>
    role() === "A" || "only the Organization Admin creates pathway templates",
  tplEdit: (d) =>
    (role() === "A" && !!byId("templates", d.id)) ||
    "only the Organization Admin versions pathway templates",
  tple: (d) =>
    (role() === "A" && !!byId("templates", d.id)) ||
    "only the Organization Admin versions pathway templates",
  tplState: () =>
    role() === "A" ||
    "only the Organization Admin publishes or retires pathway templates",
});
// ---- chat, stage journey, Rope Team reviews, room contributions, collaborator matching
const ropeMod = (id) => {
  const x = byId("ropes", id);
  return !!x && sCan("ropes", x, "moderate");
};
const spaceMgr = (kind, id) => {
  const o = byId(kind, id);
  if (!o) return false;
  if (kind === "circles") return circleMemMgr(id);
  if (kind === "ropes") return ropeInviter(o);
  return roomLead(id);
};
const activeMember = (kind, id) => {
  const o = byId(kind, id);
  return !!o && memberOf(o) && o.state === "Active";
};
Object.assign(G, {
  mentorReq: (d) => {
    const m = byId("mentorReqs", d.id);
    // re-authorised against the active role and context: a Mentor Request is answered only as Mentor in its context
    if (m && role() !== "M")
      return "switch to your Mentor role to answer a Mentor Request";
    if (m && !mentorReqVisible(m))
      return "this Mentor Request belongs to another context; switch to it first";
    return (
      (m &&
        m.status === "Pending" &&
        (m.to === myId() || (m.open && role() === "M"))) ||
      "only the requested mentor can respond"
    );
  },
  msgHide: (d) =>
    (d.k === "circles" ? isFac(d.c) : ropeMod(d.c)) ||
    "only the facilitator or mentor moderates this chat",
  msgAns: (d) => {
    const o = byId(d.k, d.c);
    const m = o && o.chat.find((x) => x.id === d.id);
    return (
      (m &&
        memberOf(o) &&
        (m.by === myId() || (d.k === "circles" ? isFac(d.c) : ropeMod(d.c)))) ||
      "only the person who asked, or a moderator, can mark it answered"
    );
  },
  chatQSum: (d) => memberOf(byId(d.k, d.c) || {}) || "members only",
  commitReview: (d) =>
    isFac(d.c) || "only the facilitator reviews assigned work",
  crv: (d) => isFac(d.c) || "only the facilitator reviews assigned work",
  stageReport: (d) => {
    const o = byId(d.kind, d.id);
    if (!o || o.state !== "Active")
      return "reports can be sent only from an active space";
    return (
      reportAuthor(d.kind, o) ||
      "only the space owner, facilitator, mentor or lead sends this report"
    );
  },
  srep: (d) => {
    const o = byId(d.kind, d.id);
    return (
      (!!o && o.state === "Active" && reportAuthor(d.kind, o)) ||
      "only the space owner, facilitator, mentor or lead sends this report"
    );
  },
  // links: the source object's lead creates links; a link never changes membership on either side
  linkMake: (d) =>
    canMake(d.k, byId(d.k, d.id), d.make) ||
    "you cannot create a linked " + OBJ_LABEL(d.make) + " from here",
  linkExisting: (d) =>
    linkAuth(d.k, byId(d.k, d.id)) ||
    "only the owner, lead, facilitator or mentor links objects here",
  lkx: (d) =>
    linkAuth(d.k, byId(d.k, d.id)) ||
    "only the owner, lead, facilitator or mentor links objects here",
  // JF-35: a SpaceLink record is shown only to its audience; records are shared only by the authority of the space
  // they belong to, over a link that space is part of.
  linkInfo: (d) =>
    linkVisible(allLinks().find((x) => x.id === d.id)) || "this link is not shown to you",
  linkShare: (d) => {
    const l = allLinks().find((x) => x.id === d.id);
    const o = objOf(d.o);
    return (
      (l &&
        o &&
        [l.source_id, l.target_id].includes(o.id) &&
        linkAuth(objKind(o.id), o)) ||
      "only the owner, lead, facilitator or mentor of a linked space shares its records, by reference"
    );
  },
  lks: (d) => G.linkShare(d),
  unlinkObj: (d) => {
    const l = allLinks().find((x) => x.id === d.id);
    return (
      (l &&
        !l.primary &&
        (l.created_by === myId() ||
          linkAuth(l.source_type, byId(l.source_type, l.source_id)) ||
          linkAuth(l.target_type, byId(l.target_type, l.target_id)))) ||
      "only the person who linked it, or the lead of a linked object, removes a link (never the Primary Origin)"
    );
  },
  newRope: (d) =>
    (["P", "M", "F"].includes(role()) &&
      (!d.fromKind ||
        canMake(d.fromKind, byId(d.fromKind, d.fromId), "ropes"))) ||
    "Participants, Mentors and Faculty/Stewards form Rope Teams — from a space only as one of its contributing members",
  nrt: (d) =>
    (["P", "M", "F"].includes(role()) &&
      (!d.fromKind ||
        canMake(d.fromKind, byId(d.fromKind, d.fromId), "ropes"))) ||
    "Participants, Mentors and Faculty/Stewards form Rope Teams — from a space only as one of its contributing members",
  returnTo: (d) =>
    activeMember(d.from, d.id) ||
    "only members of an active space can return an issue",
  ret: (d) =>
    activeMember(d.from, d.id) ||
    "only members of an active space can return an issue",
  revNew: (d) =>
    (activeMember("ropes", d.id) && byId("ropes", d.id).mentor !== myId()) ||
    "only Rope Team participants share work for review",
  rvn: (d) =>
    (activeMember("ropes", d.id) && byId("ropes", d.id).mentor !== myId()) ||
    "only Rope Team participants share work for review",
  revRespond: (d) =>
    (byId("ropes", d.r)?.mentor === myId() && activeMember("ropes", d.r)) ||
    "only the mentor reviews shared work",
  rvr: (d) =>
    byId("ropes", d.r)?.mentor === myId() ||
    "only the mentor reviews shared work",
  engage: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor reviews the engagement",
  eng: (d) =>
    byId("ropes", d.id)?.mentor === myId() ||
    "only the mentor reviews the engagement",
  engageDecide: (d) => {
    const x = byId("ropes", d.id);
    return (
      (x &&
        role() === "F" &&
        x.members.some((m) => m.pid === myId() && m.role === "Facilitator") &&
        x.engagement?.status === "Exit proposed") ||
      "the Faculty/Steward confirms the mentor’s proposal"
    );
  },
  rcl: (d) =>
    ropeMod(d.id) || "only the mentor or facilitator can close a Rope Team",
  taskDecide: (d) =>
    roomLead(d.r) || "only the project lead approves proposed tasks",
  cbNew: (d) =>
    (activeMember("rooms", d.r) && role() !== "F") ||
    "only workspace members submit contributions",
  cbn: (d) =>
    (activeMember("rooms", d.r) && role() !== "F") ||
    "only workspace members submit contributions",
  cbReview: (d) =>
    (byId("rooms", d.r) &&
      (role() === "A" ||
        ((role() === "F" || hasB("Reviewer")) &&
          memberOf(byId("rooms", d.r))))) ||
    "only a Faculty/Steward reviews contributions",
  cbr: (d) =>
    (byId("rooms", d.r) &&
      (role() === "A" ||
        ((role() === "F" || hasB("Reviewer")) &&
          memberOf(byId("rooms", d.r))))) ||
    "only a Faculty/Steward reviews contributions",
  roomLink: (d) =>
    activeMember("rooms", d.r) ||
    "only members of an active workspace link objects",
  rlk: (d) =>
    activeMember("rooms", d.r) ||
    "only members of an active workspace link objects",
  collabFind: (d) =>
    (role() === "F" && isSteward(d.project)) ||
    "only an assigned Faculty/Steward starts a collaborator match",
  colfFind: (d) =>
    (role() === "F" && isSteward(d.project)) ||
    "only an assigned Faculty/Steward starts a collaborator match",
  colf: (d) =>
    (role() === "F" && isSteward(d.project)) ||
    "only an assigned Faculty/Steward starts a collaborator match",
  poolActivate: () =>
    isFinanceAdmin() ||
    "only the Platform Administrator confirms invoice payment",
  hvRedraft: (d) => {
    const x = byId("harvests", d.id);
    return (
      (x && x.state === "Rejected" && (x.by === myId() || canComplete())) ||
      "not permitted"
    );
  },
});
// ---- space roles, joins, pathway activity, task board, Action Room chat
const taskOf = (d) => {
  const x = byId("rooms", d.r);
  return [x, x && x.tasks.find((t) => t.id === d.id)];
};
const roomSees = (x) => !!x && (memberOf(x) || role() === "A");
Object.assign(G, {
  memSet: (d) =>
    spaceMgr(d.kind || "circles", d.c) ||
    "only the facilitator or project owner manages membership here",
  memRole: (d, el) => {
    if (!spaceMgr(d.kind || "circles", d.c))
      return "only the facilitator or project owner assigns roles here";
    // JF-46: in a workspace the facilitator role reviews and validates work, so a person without a Faculty/Steward
    // platform role gets it only through an approved Reviewer / approver join, not by a role change
    const x = d.kind === "rooms" && byId("rooms", d.c);
    const m = x && x.members[d.i];
    const to = el && el.value;
    if (m && to === "Facilitator" && normRole(m.role) !== "Facilitator" && roleBase(ctxRole(m.pid, x.ctx) || "") !== "F")
      return "the facilitator role here is an elevated role — it needs an approved Reviewer / approver join";
    return true;
  },
  inviteMem: (d) =>
    d.kind === "ropes"
      ? ropeInviter(byId("ropes", d.c)) ||
        "only the project owner or an assigned Faculty/Steward can invite to a Rope Team"
      : circleMemMgr(d.c) || "only the facilitator or project owner can invite",
  invm: (d) =>
    d.kind === "ropes"
      ? ropeInviter(byId("ropes", d.c)) ||
        "only the project owner or an assigned Faculty/Steward can invite to a Rope Team"
      : circleMemMgr(d.c) || "only the facilitator or project owner can invite",
  joinCircle: (d) => {
    const c = byId("circles", d.id);
    return (
      (c && inCtx(c) && c.state === "Active" && !memberOf(c)) ||
      "you can request to join an active Circle you are not in"
    );
  },
  joinRope: (d) => {
    const x = byId("ropes", d.id);
    return (
      (x && ropeJoinable(x)) ||
      "you can ask to join only Rope Teams linked to your Circles"
    );
  },
  joinWithdraw: (d) =>
    (memberRec(byId(d.kind, d.id) || {}) || {}).status === "Requested" ||
    "there is no pending request to withdraw",
  // Directly (with a stated basis), for an accepted project, or as a linked Circle from an object you lead.
  newCircle: (d) =>
    canCreateCircle() ||
    (d.fromKind &&
      canMake(d.fromKind, byId(d.fromKind, d.fromId), "circles")) ||
    "you cannot create Circles in this role",
  nc: (d) => {
    const from = d.fromKind && byId(d.fromKind, d.fromId);
    if (d.fromKind && !canMake(d.fromKind, from, "circles"))
      return "you can create a linked Circle only from an object you lead or facilitate";
    if (!d.fromKind && !canCreateCircle())
      return "you cannot create Circles in this role";
    const pid = d.fromKind === "projects" ? d.fromId : d.project;
    return (
      role() !== "P" ||
      !pid ||
      pid === NC_NONE ||
      d.fromKind === "projects" ||
      ownCircleProjects().some((p) => p.id === pid) ||
      "you can create a Circle only for your own accepted project"
    );
  },
  rec: (d) => {
    const c = byId("circles", d.c);
    return (
      (c &&
        c.state === "Active" &&
        (sCan("circles", c, "record") || isFac(d.c))) ||
      "records can be added only by contributing members while the Circle is active"
    );
  },
  chat: (d) => {
    const o = byId(d.kind, d.c);
    return (
      (o && memberOf(o) && o.state === "Active" && sCan(d.kind, o, "post")) ||
      "you can post only as a contributing member of an active space"
    );
  },
  msgHide: (d) => {
    const o = byId(d.k, d.c);
    return (
      (o && (sCan(d.k, o, "moderate") || (d.k === "circles" && isFac(d.c)))) ||
      "only a moderator of this space can hide messages"
    );
  },
  msgAns: (d) => {
    const o = byId(d.k, d.c);
    const m = o && o.chat.find((x) => x.id === d.id);
    return (
      (m && memberOf(o) && (m.by === myId() || sCan(d.k, o, "moderate"))) ||
      "only the person who asked, or a moderator, can mark it answered"
    );
  },
  // chat polls: contributing members of an active space open polls and vote; the opener or a moderator closes one
  chatPoll: (d) => {
    const o = byId(d.k, d.c);
    return (
      (o && memberOf(o) && o.state === "Active" && sCan(d.k, o, "post")) ||
      "you can open a poll only as a contributing member of an active space"
    );
  },
  cpoll: (d) => {
    const o = byId(d.kind, d.c);
    return (
      (o && memberOf(o) && o.state === "Active" && sCan(d.kind, o, "post")) ||
      "you can open a poll only as a contributing member of an active space"
    );
  },
  chatPollVote: (d) => {
    const o = byId(d.k, d.c);
    const m = o && (o.chat || []).find((x) => x.id === d.id);
    return (
      (m &&
        m.poll &&
        !m.poll.closed &&
        memberOf(o) &&
        o.state === "Active" &&
        sCan(d.k, o, "post")) ||
      "you can vote only as a contributing member while the poll is open"
    );
  },
  chatPollClose: (d) => {
    const o = byId(d.k, d.c);
    const m = o && (o.chat || []).find((x) => x.id === d.id);
    return (
      (m && m.poll && memberOf(o) && (m.by === myId() || sCan(d.k, o, "moderate"))) ||
      "only the person who opened the poll, or a moderator, can close it"
    );
  },
  // rope teams
  checkin: (d) =>
    sCan("ropes", byId("ropes", d.id), "mentor") ||
    "only the mentor records check-ins",
  ck: (d) =>
    sCan("ropes", byId("ropes", d.id), "mentor") ||
    "only the mentor records check-ins",
  supNew: (d) =>
    sCan("ropes", byId("ropes", d.id), "ask") ||
    "only Rope Team members ask for support",
  sup: (d) =>
    sCan("ropes", byId("ropes", d.id), "ask") ||
    "only Rope Team members ask for support",
  supStatus: (d) =>
    sCan("ropes", byId("ropes", d.r), "support") ||
    "only the mentor or facilitator manages support requests",
  ropeClose: (d) =>
    sCan("ropes", byId("ropes", d.id), "close") ||
    "only the mentor or facilitator can close a Rope Team",
  rcl: (d) =>
    sCan("ropes", byId("ropes", d.id), "close") ||
    "only the mentor or facilitator can close a Rope Team",
  revNew: (d) =>
    (activeMember("ropes", d.id) &&
      sCan("ropes", byId("ropes", d.id), "share")) ||
    "only the project owner and members share work for review",
  rvn: (d) =>
    (activeMember("ropes", d.id) &&
      sCan("ropes", byId("ropes", d.id), "share")) ||
    "only the project owner and members share work for review",
  engageDecide: (d) => {
    const x = byId("ropes", d.id);
    return (
      (x &&
        role() === "F" &&
        isRopeFac(x) &&
        x.engagement?.status === "Exit proposed") ||
      "the Faculty/Steward confirms the mentor’s proposal"
    );
  },
  ropeInvite: (d) =>
    (memberRec(byId("ropes", d.id) || {}) || {}).status === "Invited" ||
    "there is no invitation to respond to",
  mrDetails: (d) => {
    const m = byId("mentorReqs", d.id);
    return (
      (m && (mentorReqVisible(m) || role() === "A")) ||
      "you cannot view this request"
    );
  },
  mrq: (d) => mentorReqOk(d),
  mentorRequest: (d) => mentorReqOk(d),
  pfr: (d) => {
    const c = byId("circles", d.c);
    return (
      (c && canFinalReview(c)) ||
      "only the project owner, Faculty/Steward or facilitator writes the final review"
    );
  },
  cdoc: (d) => {
    const c = byId("circles", d.c);
    return (
      (c && c.state === "Active" && (memberOf(c) || isFac(d.c))) ||
      "only members of this Circle upload documents"
    );
  },
  // action rooms
  ri: (d) => {
    const x = byId("rooms", d.r);
    return (
      (x &&
        x.state === "Active" &&
        (sCan("rooms", x, "propose") || role() === "A")) ||
      "only contributing members add items to an active " + WL()
    );
  },
  roomItem: (d) => {
    const x = byId("rooms", d.r);
    return (
      (x &&
        x.state === "Active" &&
        (sCan("rooms", x, "propose") || role() === "A")) ||
      "only contributing members add items to an active " + WL()
    );
  },
  taskMove: (d) => {
    const [x, k] = taskOf(d);
    if (!k) return "task not found";
    if (!taskCanMove(x, k))
      return "only the assignee, the project owner or the facilitator can move this task";
    return (
      taskTargets(x, k).includes(d.v) ||
      (k.status === "Proposed"
        ? "only the project owner or facilitator approves proposed tasks"
        : "tasks cannot be moved back to Proposed")
    );
  },
  taskView: (d) => roomSees(byId("rooms", d.r)) || "members only",
  myTaskOpen: (d) => roomSees(byId("rooms", d.r)) || "members only",
  tke: (d) => {
    const [x, k] = taskOf(d);
    return (
      (k && x.state === "Active" && (roomLead(d.r) || k.owner === myId())) ||
      "only the assignee, the project owner or the facilitator can change this task"
    );
  },
  cbNew: (d) =>
    (activeMember("rooms", d.r) &&
      sCan("rooms", byId("rooms", d.r), "contribute")) ||
    "only members, partners and mentors submit contributions",
  cbn: (d) =>
    (activeMember("rooms", d.r) &&
      sCan("rooms", byId("rooms", d.r), "contribute")) ||
    "only members, partners and mentors submit contributions",
  cbReview: (d) =>
    (byId("rooms", d.r) &&
      (role() === "A" || sCan("rooms", byId("rooms", d.r), "review"))) ||
    "only a Reviewer or Facilitator in this " + WL() + " reviews contributions",
  cbr: (d) =>
    (byId("rooms", d.r) &&
      (role() === "A" || sCan("rooms", byId("rooms", d.r), "review"))) ||
    "only a Reviewer or Facilitator in this " + WL() + " reviews contributions",
  msAchieve: (d) =>
    sCan("rooms", byId("rooms", d.r), "review") ||
    hasB("Reviewer") ||
    "only a Reviewer can validate an evidence-linked milestone",
  // JF-46: an elevated join is approved explicitly by a Faculty/Steward or Organization Admin, never by the person
  // who asked for it (the project lead or whoever invited), so no one grants elevated access on their own say-so
  joinDecide: (d) => {
    const x = byId("rooms", d.r);
    const j = x && (x.joinReqs || []).find((y) => y.id === d.id);
    if (!j || j.status !== "Pending" || !["Approved", "Declined"].includes(d.v))
      return "there is no pending join request to decide";
    if (!["F", "A"].includes(role()))
      return "only a Faculty/Steward or Organization Admin approves elevated joins";
    return (
      j.by !== myId() ||
      "you asked for this join, so another Faculty/Steward or Organization Admin approves it"
    );
  },
  // opportunity cards: see `card` further down (create from a Circle, edit by the owner, lifecycle rules)
  // pathway
  // step rules (FR-F04): a Blocked step (prerequisite still open) cannot be completed — see pwStepGuard in views/profile.js
  pwStep: (d) => pwStepGuard(d),
  pws: (d) => pwStepGuard(d),
  // Skipping applies to Optional steps only; skipping never needs the step to be open.
  pwStepSet: (d) => {
    const p = byId("pathways", d.id);
    const s = p && p.steps[d.i];
    if (!s || p.pid !== myId() || p.state !== "Current")
      return "only the participant changes steps of their current pathway";
    // JF-25: Mandatory, Conditional and Governance / Safety steps can never be skipped.
    if (d.v === "skip")
      return s.gov
        ? "this step is a Governance / Safety prerequisite, so it can never be skipped — it must be completed"
        : (s.type === "Optional" && !pwClosed(s) && !s.pend) ||
            "only an open Optional step can be skipped";
    return s.st === "Skipped" || "there is nothing to undo on this step";
  },
  pwStart: (d) => {
    const p = byId("pathways", d.id);
    return (
      (p &&
        p.pid === myId() &&
        p.state === "Current" &&
        [PW_S.AVAILABLE, PW_S.NOT_STARTED].includes(pwStepState(p, +d.i).st)) ||
      "only the participant starts an open step of their current pathway"
    );
  },
  // Condition answers: the participant answers questions about themselves; a Facilitator confirms staff-set facts.
  pwFact: (d) => {
    const p = byId("pathways", d.id);
    const s = p && p.steps[d.i];
    if (
      !s ||
      s.type !== "Conditional" ||
      !pwFactDef(s) ||
      p.state !== "Current" ||
      s.done ||
      s.pend
    )
      return "this step has no open condition to answer";
    if (!["yes", "no", "clear"].includes(d.v)) return "answer Yes or No";
    return (
      pwFactWho(p, s) ||
      (pwFactDef(s).who === "S"
        ? "only a Facilitator of this participant confirms this condition"
        : "only the participant answers this question")
    );
  },
  // JF-26: prior evidence only where the template permits it, never on a Governance / Safety prerequisite.
  pwUseEv: (d) => {
    const p = byId("pathways", d.id);
    const s = p && p.steps[d.i];
    if (s && pwPriorBar(s)) return pwPriorBar(s);
    return (
      (s &&
        p.pid === myId() &&
        p.state === "Current" &&
        !pwClosed(s) &&
        !s.pend &&
        ![PW_S.LOCKED, PW_S.NA].includes(pwStepState(p, +d.i).st)) ||
      "only the participant selects prior evidence for an open step that allows it"
    );
  },
  pwue: (d) => G.pwUseEv(d),
  // A Facilitator or Mentor suggests; a Reviewer of this programme may select and confirm directly.
  pwPrior: (d) => {
    const p = byId("pathways", d.id);
    const s = p && p.steps[d.i];
    const who =
      (["F", "M"].includes(role()) && pwCanView(p)) ||
      pwStepReviewers(p || {}).includes(myId());
    if (s && who && pwPriorBar(s)) return pwPriorBar(s);
    return (
      (s &&
        who &&
        p.pid !== myId() &&
        p.state === "Current" &&
        !pwClosed(s) &&
        !s.pend) ||
      "only a facilitator, mentor or Reviewer of this participant uses prior evidence, on open steps that allow it"
    );
  },
  pwStepRev: (d) => {
    const p = byId("pathways", d.id);
    const s = p && p.steps[d.i];
    if (s && s.pend && s.pend.kind === "prior" && d.v !== "return" && pwPriorBar(s)) return pwPriorBar(s) + " — return the step instead";
    return (
      (s &&
        s.pend &&
        p.state === "Current" &&
        p.pid !== myId() &&
        pwStepReviewers(p).includes(myId())) ||
      "only an authorised Reviewer decides on a step waiting for review, and not on their own"
    );
  },
  pwsr: (d) => G.pwStepRev(d),
  // Approving prior evidence: the step must be waiting with prior evidence, and the evidence must still be usable.
  pwpv: (d) => {
    const g = G.pwStepRev(d);
    if (g !== true) return g;
    const p = byId("pathways", d.id);
    const s = p.steps[d.i];
    if (s.pend.kind !== "prior") return "this step is not waiting for prior evidence";
    return pwPriorBar(s) || pwEvBar(p, byId("evidence", s.pend.ev)) || true;
  },
  pwNewVer: (d) =>
    pwCanNewVer(byId("pathways", d.id)) ||
    "only the recommender or a Facilitator of this participant proposes a changed version of an active pathway, one at a time",
  pwnv: (d) => G.pwNewVer(d),
  pwpe: (d) => G.pwPrior(d),
  pwPriorDecide: (d) => {
    const p = byId("pathways", d.id);
    const s = p && p.steps[d.i];
    return (
      (s &&
        p.pid === myId() &&
        s.rec &&
        s.rec.status === "Awaiting participant" &&
        !pwClosed(s)) ||
      "only the participant accepts or declines a recommendation on their pathway"
    ) === true
      ? d.v !== "accept" || pwPriorBar(s) || pwEvBar(p, byId("evidence", s.rec.ev)) || true
      : "only the participant accepts or declines a recommendation on their pathway";
  },
  pwDecline: (d) =>
    (byId("pathways", d.id)?.pid === myId() &&
      byId("pathways", d.id).state === PW_REC) ||
    "only the participant declines a pathway recommended to them",
  pwdc: (d) => G.pwDecline(d),
  // profile change candidates and evolution suggestions: only the person decides
  candDlg: (d) =>
    byId("candidates", d.id)?.pid === myId() ||
    "only the participant decides on their profile",
  ce: (d) =>
    (byId("candidates", d.id)?.pid === myId() &&
      byId("candidates", d.id).status !== "Accepted") ||
    "only the participant decides on their profile",
  evoDlg: (d) =>
    (byId("evolution", d.id)?.pid === myId() &&
      byId("evolution", d.id).status === "Pending") ||
    "only the person whose profile it is can accept, edit or reject a suggested change",
  evoe: (d) => G.evoDlg(d),
  pwr: () =>
    hasB("Reviewer") || "only an authorised Reviewer returns mode 3 pathways",
  pwRevise: (d) => {
    const p = byId("pathways", d.id);
    return (
      (p && p.by === myId() && p.state === "Draft") ||
      "only the person who proposed this pathway can revise it"
    );
  },
  pwv: (d) => {
    const p = byId("pathways", d.id);
    return (
      (p && p.by === myId() && p.state === "Draft") ||
      "only the person who proposed this pathway can revise it"
    );
  },
  pwActivity: (d) =>
    pwCanView(byId("pathways", d.id)) || "you cannot view this pathway",
  // participants list: choose a pathway for an action, open a pathway by its name, go from Edit to its conversation
  pwPick: (d) =>
    S.pathways.some((x) => x.pid === d.pid && inCtx(x) && pwCanView(x)) ||
    "you cannot see this participant’s pathways",
  pwOpen: (d) =>
    pwCanView(byId("pathways", d.id)) || "you cannot view this pathway",
  pwEditTalk: (d) =>
    pwCanView(byId("pathways", d.id)) || "you cannot view this pathway",
});
// ---- organizations and role management: Platform Administrator only
const platformOnly = (what) => () =>
  role() === "T" || "only the Platform Administrator " + what;
Object.assign(G, {
  tenantNew: platformOnly("manages organizations"),
  tnt: platformOnly("manages organizations"),
  tenantState: platformOnly("suspends or reactivates organizations"),
  roleNew: () =>
    "new roles are created only from an approved change; the Platform Administrator applies approved definitions",
  rnew: () =>
    "new roles are created only from an approved change; the Platform Administrator applies approved definitions",
  roleEdit: platformOnly("edits roles"),
  redit: platformOnly("edits roles"),
  rperm: (d) =>
    (role() === "T" && !!String(d.ref || "").trim()) ||
    "a permission change needs the reference of an approved change",
  roleReset: platformOnly("resets role permissions"),
  roleState: platformOnly("archives or restores roles"),
  packRoles: platformOnly("sets role names for packs"),
  pkr: platformOnly("sets role names for packs"),
  // Agreement and consent policy is governed from Trust/Data: Policies in the Platform Administrator console.
  polNew: () =>
    isPolicyAdmin() || "only the Platform Administrator writes policies",
  polEdit: () =>
    isPolicyAdmin() || "only the Platform Administrator writes policies",
  poled: () =>
    isPolicyAdmin() || "only the Platform Administrator writes policies",
  polPublish: () =>
    isPolicyAdmin() || "only the Platform Administrator publishes policies",
  polDel: () =>
    isPolicyAdmin() || "only the Platform Administrator deletes policy drafts",
  polRetire: () =>
    isPolicyAdmin() || "only the Platform Administrator retires policies",
});
// ---- Rope Team documents; project owners create their own Action Room; milestone validation
// Mentor Requests form a Rope Team, so they are not raised on the Circle → Room path.
const mentorReqOk = (d) => {
  const pr = byId("projects", d.project);
  if (pr && skipsRope(pr))
    return (
      "this project’s support path goes from the Circle straight to the " +
      WL() +
      ", without a Rope Team"
    );
  return (
    (role() === "F" && isSteward(d.project)) ||
    pr?.owner === myId() ||
    "only the project owner or an assigned Faculty/Steward raises Mentor Requests"
  );
};
const roomFor = (d) => {
  const pr = d.project && byId("projects", d.project);
  if (pr && !canCreateRoom() && !canCreateRoomFor(pr))
    return (
      "you can create an " +
      WL() +
      " only for your own accepted project that does not have one yet"
    );
  return (
    can("rooms") || "you cannot create or propose a workspace in this role"
  );
};
Object.assign(G, {
  rdoc: (d) =>
    activeMember("ropes", d.id) ||
    "only members of an active Rope Team upload documents",
  // owners edit their own records
  // optional purposes, capability scopes and integration adapters (purposes.js)
  // Programme-level optional purposes are no longer configurable; only the organization level remains.
  scopeSet: (d) =>
    (d.level === "tenant" && role() === "T") ||
    "only the Platform Administrator sets organization-level capability scopes",
  adapterSet: () =>
    role() === "T" ||
    "only the Platform Administrator manages integration adapters",
  evpur: (d) =>
    byId("evidence", d.id)?.owner === myId() ||
    "only the record owner restricts its purposes",
  payVerify: (d) =>
    ((role() === "A" || isFinanceAdmin()) &&
      byId("ents", d.id)?.state === "PAYMENT_PENDING") ||
    "only the Platform Administrator or Organization Admin confirms a pending payment",
  prc: (d) =>
    ((role() === "A" || isFinanceAdmin()) &&
      byId("ents", d.id)?.state === "PAYMENT_PENDING") ||
    "only the Platform Administrator or Organization Admin confirms a pending payment",
  storyReq: (d) => {
    const e = byId("evidence", d.id);
    if (!(role() === "S" && sponsorCleared().some((x) => x.id === d.id)))
      return "only a sponsor can request a story, and only about evidence already cleared for funder reports";
    return (
      purposeOn("public", e.owner, { ctx: e.ctx, rec: e }) ||
      "this person has not allowed public/funder exchange, so their personal story cannot be requested"
    );
  },
  story: (d) => {
    const e = byId("evidence", d.id);
    if (!(role() === "S" && sponsorCleared().some((x) => x.id === d.id)))
      return "only a sponsor can request a story, and only about evidence already cleared for funder reports";
    return (
      purposeOn("public", e.owner, { ctx: e.ctx, rec: e }) ||
      "this person has not allowed public/funder exchange, so their personal story cannot be requested"
    );
  },
  projDelete: (d) =>
    projDeletable(byId("projects", d.id)) ||
    "only the owner can delete a project, and only while it is a draft",
  projEdit: (d) =>
    projEditable(byId("projects", d.id)) ||
    "only the project owner edits it, until it is closed or rejected",
  pje: (d) =>
    projEditable(byId("projects", d.id)) ||
    "only the project owner edits it, until it is closed or rejected",
  spaceEdit: (d) =>
    (SPACE_EDIT[d.kind] && spaceEditable(d.kind, byId(d.kind, d.id))) ||
    "only the owner edits this space while it is open",
  spe: (d) =>
    (SPACE_EDIT[d.kind] && spaceEditable(d.kind, byId(d.kind, d.id))) ||
    "only the owner edits this space while it is open",
  evEdit: (d) =>
    evEditable(byId("evidence", d.id)) ||
    "only the owner edits evidence, while it is under review",
  eve: (d) =>
    evEditable(byId("evidence", d.id)) ||
    "only the owner edits evidence, while it is under review",
  // JF-39: only the owner edits; a closed card is read-only; only a new card or a draft is published from the form
  // (a Paused card is resumed with cardState, never republished by saving the form)
  card: (d) => {
    if (d.id) {
      const k = byId("cards", d.id);
      if (!k || k.owner !== myId()) return "only the card owner edits it";
      if (CARD_CLOSED.includes(k.status))
        return "this card is " + k.status.toLowerCase() + " — a closed card cannot be edited or republished";
      if (d.pub === "yes" && k.status !== "Draft")
        return "only a draft is published from the form — use Resume on the card page";
      return true;
    }
    if (!d.from) return true;
    const c = byId("circles", d.from);
    return (
      (c && (sCan("circles", c, "card") || isFac(c.id))) ||
      "only contributing members of that Circle can create cards from it"
    );
  },
  pwEdit: (d) =>
    pwEditable(byId("pathways", d.id)) ||
    "only the creator edits a pathway, until it is approved or a step is completed",
  pwe: (d) =>
    pwEditable(byId("pathways", d.id)) ||
    "only the creator edits a pathway, until it is approved or a step is completed",
  // replies are to other people's messages
  msgReply: (d) => {
    const o = byId(d.k, d.c);
    const m = o && (o.chat || []).find((x) => x.id === d.id);
    return (m && m.by !== myId()) || "you reply to other people’s messages";
  },
  newRoom: roomFor,
  nr: roomFor,
  // milestones: members add evidence; only the Steward reviews it and validates the milestone
  msEvidence: (d) =>
    msOpen(d, (x) => activeMember("rooms", x.id)) ||
    "only members of an active " + WL() + " add evidence to an open milestone",
  mse: (d) =>
    msOpen(d, (x) => activeMember("rooms", x.id)) ||
    "only members of an active " + WL() + " add evidence to an open milestone",
  msUnlink: (d) =>
    msOpen(d, (x) => activeMember("rooms", x.id) || msIsSteward(x)) ||
    "only members or the Steward remove evidence from an open milestone",
  msRev: (d) => msRevOk(d) || msRevWhy(d),
  msr: (d) => msRevOk(d) || msRevWhy(d),
  msAchieve: (d) =>
    msOpen(d, msIsSteward) || "only the Steward validates a milestone",
});
// An open milestone in an active Action Room, plus a check on the person.
function msOpen(d, who) {
  const x = byId("rooms", d.r);
  const m = x && x.milestones.find((y) => y.id === d.id);
  return !!m && x.state === "Active" && m.status !== "Achieved" && !!who(x);
}
function msRevOk(d) {
  const x = byId("rooms", d.r);
  const m = x && x.milestones.find((y) => y.id === d.id);
  const it = m && msItems(m)[+d.i];
  const e = it && byId("evidence", it.ev);
  // JF-56: a non-conflicted Steward of the project, or the reviewer it was routed to when every Steward is conflicted
  return !!e && msOpen(d, (x) => msCanReview(x, it)) && msToReview(it);
}
function msRevWhy(d) {
  const x = byId("rooms", d.r);
  const m = x && x.milestones.find((y) => y.id === d.id);
  const it = m && msItems(m)[+d.i];
  const e = it && byId("evidence", it.ev);
  const c = e && evConflict(e, myId());
  return c && (msStewards(x).includes(myId()) || it.alt === myId())
    ? "you " + c + ", so you cannot review it — it goes to another eligible reviewer"
    : "only a Steward of the project with no conflict reviews milestone evidence";
}
// ---- deliverables → evidence → Learning Harvest → profile evolution
Object.assign(G, {
  hvGen: (d) => {
    const x = byId("rooms", d.r);
    return (
      (x && x.state === "Active" && activeMember("rooms", d.r)) ||
      "only active members of this " + WL() + " generate its Learning Harvest"
    );
  },
  hv2: (d) => {
    const x = byId("harvests", d.id);
    if (!x || x.tpl !== 2) return "Learning Harvest not found";
    return hvActGuard(x, d.act);
  },
  evoDecide: (d) =>
    byId("evolution", d.id)?.pid === myId() ||
    "only the person whose profile it is can approve or reject a suggested change",
});
// ---- pathways created by participants, reviewer assigned by the Organization Admin
Object.assign(G, {
  dmOpen: (d) => {
    const p = byId("projects", d.project);
    if (!p) return "project not found";
    // BF-08: no automatic sponsor ↔ project-owner messaging in the Alpha, from either side.
    if (
      role() === "S" ||
      S.assign.some((a) => a.pid === d.pid && roleBase(a.role) === "S")
    )
      return "Staged project funding and pitches are outside the Alpha";
    return "only the project owner messages a sponsor about this project";
  },
  editSession: (d) =>
    (isFac(d.c) && activeSpace("circles", d.c)) ||
    "only the project owner or facilitator edits sessions in an active Circle",
  pwNew: () =>
    roleBase(role()) === "P" || "only participants create their own pathway",
  pwn: (d) => {
    if (!d.id)
      return (
        roleBase(role()) === "P" || "only participants create their own pathway"
      );
    const p = byId("pathways", d.id);
    return (
      (p && p.by === myId() && p.state === "Clarification requested") ||
      "only the creator can update a pathway after a clarification request"
    );
  },
  pwUpd: (d) =>
    (byId("pathways", d.id)?.by === myId() &&
      byId("pathways", d.id)?.state === "Clarification requested") ||
    "only the creator can update a pathway after a clarification request",
  pwAssign: (d) =>
    (role() === "A" &&
      ["Awaiting reviewer", "In review", "Clarification requested"].includes(
        byId("pathways", d.id)?.state,
      )) ||
    "only the Organization Admin assigns a reviewer to a pathway under review",
  pwas: (d) =>
    (role() === "A" &&
      ["Awaiting reviewer", "In review", "Clarification requested"].includes(
        byId("pathways", d.id)?.state,
      )) ||
    "only the Organization Admin assigns a reviewer to a pathway under review",
  // Any authorised Reviewer may act on a queued pathway (and picks it up); after that only its reviewer decides.
  // The approver may reject while waiting on a clarification; approving or asking again needs it back in review.
  pwDec: (d) => {
    const p = byId("pathways", d.id);
    return (
      (p &&
        pwCanReview(p) &&
        (["Awaiting reviewer", "In review"].includes(p.state) ||
          (d.v === "Rejected" && p.state === "Clarification requested"))) ||
      "only an authorised Reviewer decides on this pathway, and not on their own"
    );
  },
  pwd: (d) => G.pwDec(d),
});
// Bundle and mandate assignment had no guard entry: protect them like other role management.
Object.assign(G, {
  bund: (d) => {
    const a = byId("assign", d.id);
    return (
      (a && a.pid !== myId() && role() === "A") ||
      "only an administrator in this context assigns capability bundles"
    );
  },
  mand: (d) => {
    const a = byId("assign", d.id);
    return (
      (a && role() === "A") ||
      "only an administrator in this context records mandates"
    );
  },
  mandRevoke: (d) => {
    const a = byId("assign", d.id);
    return (
      (a && role() === "A") ||
      "only an administrator in this context revokes mandates"
    );
  },
});
// Documents (views/documents.js): visibility follows the file's space; Rope Team files never leave its members.
Object.assign(G, {
  docUpOpen: (d) => {
    const p = byId("projects", d.id);
    return (
      (docCanOpen(p) &&
        (d.x
          ? docUpOk(d.f, byId(SPACE_KIND[d.f], d.x))
          : docUpSpaces(p, d.f).some((y) => docUpOk(d.f, y)))) ||
      "only active members of this space upload files to it"
    );
  },
  docUp: (d) => {
    const p = byId("projects", d.id);
    const x = byId(SPACE_KIND[d.f], d.x);
    return (
      (docCanOpen(p) &&
        docUpSpaces(p, d.f).includes(x) &&
        docUpOk(d.f, x) &&
        !!docUpTarget(d)) ||
      "only active members of this space upload files to it"
    );
  },
  docDl: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    if (!(x && docSees(p, x))) return "this file is Private to its space";
    // JF-53: an earlier version is downloaded through a place the person can open, and must exist
    const fl = d.v && fileGet(x.fid);
    return !d.v || (!!fl && fl.versions.some((v) => v.ver === +d.v)) || "that version does not exist";
  },
  // JF-53: versions and references are governed by the place the file is opened from
  docHist: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    return (x && x.fid && docSees(p, x)) || "this file is Private to its space";
  },
  docVer: (d) => docReplaceGuard(d),
  docNv: (d) => docReplaceGuard(d),
  docRef: (d) => docRefGuard(d),
  docRf: (d) => docRefGuard(d),
  docShare: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    return (x && docShareable(p, x)) || "only Public files you can open can be shared by link";
  },
  docCopyLink: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    return (x && docShareable(p, x)) || "only Public files you can open can be shared by link";
  },
  docVis: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    return (
      (x && docCanVis(p, x)) ||
      (x && x.lock) ||
      "only the person who shared a file, the project owner, its steward or an Organization Admin changes its visibility"
    );
  },
  docZip: (d) =>
    docCanOpen(byId("projects", d.id)) ||
    "only people who can open this project download its Public files",
  // JF-63: an export is previewed and generated only by someone who may export that object, checked each time
  expOpen: (d) => {
    const b = expBuild(d.k, d.id);
    return !b.deny || b.deny;
  },
  expx: (d) => {
    const b = expBuild(d.k, d.id);
    return !b.deny || b.deny;
  },
  repoExport: (d) => repoSees(byId("records", d.id)) || "only people who can see this record export it",
  // JF-62: the publication declaration is made by whoever may change the file's visibility; consent only by the person asked
  docDecl: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    return (x && !x.ev && docCanVis(p, x)) || "only the person who shared a file, or a project manager, declares it";
  },
  dvd: (d) => {
    const p = byId("projects", d.id);
    const x = docCanOpen(p) && docFind(p, d.k);
    return (x && !x.ev && docCanVis(p, x)) || "only the person who shared a file, or a project manager, declares it";
  },
  pcDecide: (d) => {
    const x = docFind(byId("projects", d.id), d.k);
    return (!!x && !!pcOf(x) && pcOf(x).holders.some((y) => y.pid === myId())) || "only the person asked decides on their consent";
  },
});
// Public Projects (views/publish.js): a team vote first, then only the owner publishes; only Public files leave.
Object.assign(G, {
  // JF-60: a published project can be put to a new vote only for a corrected (changed) version
  // JF-61: so can a release the authority returned, once the project has been corrected
  pubVoteNew: (d) => {
    const p = byId("projects", d.id);
    return (
      (pubOpener(p) && (["priv", "no"].includes(pubState(p)) || pubCanCorrect(p) || pubRevote(p))) ||
      "only the project owner or its steward opens the team vote, on an accepted project with no open vote"
    );
  },
  pubv: (d) => {
    const p = byId("projects", d.id);
    return (
      (pubOpener(p) && (["priv", "no"].includes(pubState(p)) || pubCanCorrect(p) || pubRevote(p))) ||
      "only the project owner or its steward opens the team vote, on an accepted project with no open vote"
    );
  },
  // JF-61: only an active, independent Publication/Release Authority in the programme checks; owners resubmit returns
  prc: (d) => {
    const p = byId("projects", d.id);
    return (
      (raCan(p, pubVote(p)) && pubState(p) === "chk") ||
      "only an active Publication/Release Authority in this programme, independent of the project, checks an approved release"
    );
  },
  pubResub: (d) => {
    const p = byId("projects", d.id);
    return (pubOpener(p) && pubState(p) === "ret") || "only the project owner or its steward resubmits a returned release";
  },
  prs: (d) => {
    const p = byId("projects", d.id);
    return (pubOpener(p) && pubState(p) === "ret") || "only the project owner or its steward resubmits a returned release";
  },
  pubCast: (d) => {
    const p = byId("projects", d.id);
    return (
      pubCanVote(p, pubOpen(p)) ||
      "only eligible members of the project team vote, while the vote is open"
    );
  },
  pubCloseNow: (d) => {
    const p = byId("projects", d.id);
    return (
      (pubOpener(p) && !!pubOpen(p)) ||
      "only the project owner or its steward closes the vote"
    );
  },
  pubPublish: (d) => {
    const p = byId("projects", d.id);
    return (
      (p && p.owner === myId() && pubState(p) === "ok") ||
      "only the project owner publishes, after the team approves it by vote"
    );
  },
  pubp: (d) => {
    const p = byId("projects", d.id);
    return (
      (p && p.owner === myId() && pubState(p) === "ok") ||
      "only the project owner publishes, after the team approves it by vote"
    );
  },
  pubUnpublish: (d) =>
    pubCanUnpublish(byId("projects", d.id)) ||
    "only the project owner, its steward or an Organization Admin unpublishes",
  pubDl: (d) => {
    const p = byId("projects", d.id);
    return pubDocs(p).some((x) => x.key === d.k) || "this file is not public";
  },
  pubZip: (d) =>
    pubPublished(byId("projects", d.id)) || "this project is not public",
});
// Project room moves (views/journey.js): an accepted, open project; its owner, steward or an Organization Admin.
Object.assign(G, {
  projMove: (d) =>
    projMover(byId("projects", d.id)) ||
    "only the project owner, its steward or an Organization Admin moves the project",
  pmvConfirm: (d) =>
    projMover(byId("projects", d.id)) ||
    "only the project owner, its steward or an Organization Admin moves the project",
  pmv: (d) =>
    projMover(byId("projects", d.id)) ||
    "only the project owner, its steward or an Organization Admin moves the project",
});
// Sponsor projects (views/sponsor.js): the Sponsor lists the project and chooses its owner(s); Participants and
// Collaborators apply to it. In the Action Workspace the Sponsor and the designated owner(s) are the two parties to
// milestones, payment status and disputes; an Organization Admin assigns an independent Steward, who decides disputes.
const spP = (d) => byId("projects", d.id);
const spX = (d) => {
  const x = byId("rooms", d.r);
  return [x, x && spOfRoom(x)];
};
const spMsOf = (d) => {
  const [x, p] = spX(d);
  const m = x && x.milestones.find((y) => y.id === d.m && y.sp);
  return [x, p, m];
};
const spLive = (x, p) => !!x && !!p && x.state === "Active";
const spMsNewOk = (d) => {
  const [x, p, m] = spMsOf(d);
  if (!spLive(x, p) || !spSide(p)) return "only the sponsor and the project owner(s) propose or revise sponsor milestones";
  // A project funded through a sponsor's offer: its milestones are created and managed by the project owner only.
  if (spFunded(p) && spSponsor(p)) return "the project owner creates and manages this project's milestones";
  if (!d.m) return true;
  return (
    (!!m &&
      !dspOn(x, "ms", m.id) &&
      ((["Proposed", "Changes requested"].includes(m.sp.sr) && m.sp.by === myId()) || m.sp.sr === "Agreed")) ||
    "only the proposer revises a milestone, and either side proposes a change to an agreed one"
  );
};
const spMsVote = (d) => {
  const [x, p, m] = spMsOf(d);
  const s = spLive(x, p) && m && spSide(p);
  return (!!s && m.sp.sr === "Proposed" && !m.sp.ok[s]) || "only the other side approves a proposed milestone or asks for changes";
};
const spMsDoneOk = (d) => {
  const [x, p, m] = spMsOf(d);
  return (
    (spLive(x, p) && !!m && spOwner(p) && ["Agreed", "More information requested"].includes(m.sp.sr) && !dspOn(x, "ms", m.id)) ||
    "only a project owner marks an agreed milestone complete"
  );
};
const spMsReview = (d) => {
  const [x, p, m] = spMsOf(d);
  return (spLive(x, p) && !!m && spSponsor(p) && m.sp.sr === "Submitted" && !dspOn(x, "ms", m.id)) || "only the sponsor reviews a milestone awaiting review";
};
const spMsTalk = (d) => {
  const [x, p, m] = spMsOf(d);
  return (spLive(x, p) && !!m && !!spSide(p)) || "only the sponsor and the project owner(s) discuss a sponsor milestone";
};
const spPayOk = (d) => {
  const [x, p] = spX(d);
  const y = d.p && x && spPays(x).find((z) => z.id === d.p);
  if (!spLive(x, p) || !spSide(p)) return "only the sponsor and the project owner(s) record payment status";
  if (d.p && !y) return "not permitted";
  return !y || y.status !== "Disputed" || "a disputed payment changes only through its dispute";
};
const spDspNewOk = (d) => {
  const [x, p] = spX(d);
  if (!spLive(x, p) || !spSide(p)) return "only the sponsor or a project owner raises a dispute";
  if (dspOn(x, d.kind, d.s)) return "there is already an open dispute about this";
  if (d.kind === "ms") {
    const m = x.milestones.find((y) => y.id === d.s && y.sp);
    return (
      (!!m && ["Proposed", "Changes requested", "Submitted", "More information requested"].includes(m.sp.sr)) ||
      "a milestone dispute is about a milestone that is still being agreed or reviewed"
    );
  }
  const y = spPays(x).find((z) => z.id === d.s);
  return (d.kind === "pay" && !!y && y.status !== "Disputed" && !(y.ms && dspOn(x, "ms", y.ms))) || "a payment dispute is about a payment record that is not already disputed";
};
// Evidence attached to a sponsor milestone, viewed read-only by the two sides, workspace members and Organization Admins.
const spEvOk = (d) => {
  const [x, p, m] = spMsOf(d);
  if (!m || !(spSide(p) || memberOf(x) || (role() === "A" && inCtx(p)))) return "only the sponsor, the project team and Organization Admins see a sponsor milestone’s evidence";
  return spMsEvs(x, m).some((v) => v.e.id === d.e) || "this evidence is not attached to the milestone";
};
// The project owner confirms a payment received: one the sponsor marked Sent, or one that is Due; never a disputed one.
const spPayRecvOk = (d) => {
  const [x, p] = spX(d);
  const y = x && spPays(x).find((z) => z.id === d.p);
  if (!spLive(x, p) || !spOwner(p) || !y) return "only a project owner confirms a payment received, while the workspace is active";
  if (y.status === "Disputed" || dspOn(x, "pay", y.id) || (y.ms && dspOn(x, "ms", y.ms))) return "a disputed payment changes only through its dispute";
  return !!spdRec(p, y, "sponsor") || y.status === "Due" || !!y.ow || "a payment is confirmed once the sponsor marks it sent or it is due";
};
const spDsp = (d) => byId("disputes", d.id);
const amM = (d) => byId("aliasMaps", d.id);
const amAdmin = (d) => role() === "A" && !!amM(d) && inCtx(amM(d));
const amResolveOk = (d) => {
  if (!amAdmin(d)) return "only an Organization Admin in this programme resolves a sponsor alias";
  return amLive(amM(d)) || "this alias expired and its mapping was deleted, so it can no longer be resolved";
};
const spDiscloseOk = (d) => {
  const p = spP(d);
  const m = amProj(p);
  if (!spSponsor(p)) return "only the sponsor discloses their own identity";
  if (!spIntroduced(p)) return "the sponsor may disclose their identity only after finalizing the team";
  if (!amLive(m)) return "this alias expired and its mapping was deleted";
  return !m.disclosed || "the identity was already disclosed to the selected team";
};
const spListingOk = (p) => spSponsor(p) && spListing(p) && p.status !== "Withdrawn";
// The sponsor records a payment made against a due payment (or a new advance), never against a disputed one.
const spdPayOk = (d) => {
  const p = spP(d);
  const x = p && spRoom(p);
  if (!spSponsor(p) || !spLive(x, p)) return "only the sponsor records a payment made, while the project’s workspace is active";
  const yid = d.y || (d.for && d.for !== "new" ? d.for : null);
  if (!yid) return true;
  const y = spPays(x).find((z) => z.id === yid);
  return (!!y && y.status !== "Disputed" && (["Due", "Paid Offline"].includes(y.status) || !!y.sp)) || "a payment is recorded once it is due, and a disputed payment changes only through its dispute";
};
const spaRoleOk = (d) =>
  (spaOpen(spP(d)) && spaShort(spP(d)).some((s) => s.pid === d.pid)) || "only the sponsor gives project roles to shortlisted people, before the team is final";
const spAdminDsp = (d) => {
  const dp = spDsp(d);
  if (role() !== "A" || !dp || !inCtx(dp)) return "only an Organization Admin in this programme assigns a Steward";
  return dp.status === "Awaiting Steward assignment" || "a Steward is assigned only while the dispute awaits one";
};
// Funding interest in projects the Sponsor did not create (views/sponsor.js, "Explore projects"). The owner answers
// each request on its own; the amount is agreed in USD before the project gains its sponsor.
const spiReq = (d) => { const p = spP(d); return [p, p && spiOf(p, d.i)]; };
const spiDecideOk = (d) => {
  const [p, i] = spiReq(d);
  if (!spxOwner(p) || !i || isSpP(p)) return "only the project owner answers funding interest, before the project has a sponsor";
  if (d.v === "accept") return i.status === "Requested" || "only a new request is accepted";
  return SPI_OPEN.includes(i.status) || "this request is already closed";
};
const spiTermsOk = (d) => { const [p, i] = spiReq(d); return (!!i && spiCanTerms(p, i)) || "the project owner proposes the amount first; then either side revises it until both agree"; };
const spiAgreeOk = (d) => { const [p, i] = spiReq(d); return (!!i && spiCanAgree(p, i)) || "you agree to the other side’s latest proposal, before the project has a sponsor"; };
Object.assign(G, {
  spiNew: (d) => spxCanInterest(spP(d)) || "only a Sponsor sends funding interest for a programme project they did not create, once at a time",
  spi: (d) => spxCanInterest(spP(d)) || "only a Sponsor sends funding interest for a programme project they did not create, once at a time",
  spiWithdraw: (d) => (role() === "S" && !!spiMine(spP(d)) && !isSpP(spP(d))) || "only the sponsor withdraws their own open request",
  spiDecide: spiDecideOk,
  spid: spiDecideOk,
  spiTerms: spiTermsOk,
  spit: spiTermsOk,
  spiAgree: spiAgreeOk,
});
Object.assign(G, {
  spsl: (d) => spCanShort(spP(d)) || "only Participants and Collaborators apply to a sponsor project, once each, while it accepts applications",
  spUnshort: (d) => (!!spShort(spP(d)) && spListing(spP(d))) || "you can withdraw only your own application, before the owner is chosen",
  spApp: (d) => (spSponsor(spP(d)) && spShortlist(spP(d)).some((s) => s.pid === d.pid)) || "only the sponsor sees applications to their own project",
  spNew: (d) => (d.id ? spListingOk(spP(d)) : role() === "S") || "only a Sponsor lists a project, and edits it until the owner is chosen",
  spEdit: (d) => spListingOk(spP(d)) || "only the sponsor edits the project, until the owner is chosen",
  spn: (d) => (d.id ? spListingOk(spP(d)) : role() === "S") || "only a Sponsor lists a project, and edits it until the owner is chosen",
  spState: (d) => {
    const p = spP(d);
    if (!spListingOk(p)) return "only the sponsor changes the listing, until the owner is chosen or it is withdrawn";
    return (["Open", "Listing closed", "Withdrawn"].includes(d.v) && d.v !== p.status) || "not permitted";
  },
  // Applications (views/applications.js): only the Sponsor decides, and only while the project is still a listing
  spaSel: (d) => (spaOpen(spP(d)) && spShortlist(spP(d)).some((s) => s.pid === d.pid) && ["Interested", "Shortlisted", "Not selected"].includes(d.v)) || "only the sponsor reviews applications to their own project, before the team is final",
  spaRole: spaRoleOk,
  spar: spaRoleOk,
  spaChatNew: (d) => (spaOpen(spP(d)) && !spaChat(spP(d)) && spaShort(spP(d)).length > 0) || "only the sponsor opens one project discussion, once someone is shortlisted",
  spcm: (d) => {
    const c = byId("spchats", d.id);
    return (!!c && c.state === "Active" && spaSees(c)) || "only the sponsor and shortlisted people post, while the discussion is open";
  },
  // the same project discussion, posted to from a shortlisted member's Messages (views/messages.js)
  spmsg: (d) => {
    const c = byId("spchats", d.id);
    return (!!c && c.state === "Active" && spaMember(c)) || "only the sponsor and shortlisted people post, while the discussion is open";
  },
  spmReply: (d) => {
    const c = byId("spchats", d.c);
    const m = c && c.msgs.find((x) => x.id === d.id);
    return (!!m && !m.sys && m.by !== myId() && c.state === "Active" && spaMember(c)) || "you reply to other people’s messages";
  },
  spaFinal: (d) => (spaOpen(spP(d)) && spaShort(spP(d)).length > 0) || "only the sponsor finalizes the team, once, from the shortlist",
  spaf: (d) => (spaOpen(spP(d)) && spaShort(spP(d)).length > 0) || "only the sponsor finalizes the team, once, from the shortlist",
  // The Sponsor's project page (sponsor.js, route sponsorproject)
  spdArchive: (d) => {
    const p = spP(d);
    if (!spSponsor(p)) return "only the sponsor archives their own post";
    return (d.v === "archive" ? !p.spArchived : !!p.spArchived && !spListing(p)) || "not permitted";
  },
  spdApp: (d) => (spSponsor(spP(d)) && (spP(d).shortlist || []).some((s) => s.pid === d.pid)) || "only the sponsor sees applications to their own project",
  spdev: (d) => (spaOpen(spP(d)) && spShortlist(spP(d)).some((s) => s.pid === d.pid)) || "only the sponsor evaluates applications to their own project, before the team is final",
  spdcm: (d) => {
    const c = byId("spchats", d.id);
    return (!!c && c.state === "Active" && role() === "S" && c.sponsor === myId()) || "only the sponsor and shortlisted people post, while the chat room is open";
  },
  spdAns: (d) => {
    const c = byId("spchats", d.c);
    return (!!c && c.state === "Active" && role() === "S" && c.sponsor === myId() && c.msgs.some((m) => m.id === d.id && m.q)) || "not permitted";
  },
  spdPay: spdPayOk,
  spdp: spdPayOk,
  spMsNew: spMsNewOk,
  spMsEdit: spMsNewOk,
  spms: spMsNewOk,
  spMsAgree: spMsVote,
  spMsChanges: spMsVote,
  spmr: spMsVote,
  spmc: spMsTalk,
  spMsDone: spMsDoneOk,
  spmd: spMsDoneOk,
  spMsMore: spMsReview,
  spmi: spMsReview,
  spMsApprove: spMsReview,
  spma: spMsReview,
  spEv: spEvOk,
  spPayRecv: spPayRecvOk,
  sppr: spPayRecvOk,
  spPayNew: spPayOk,
  sppn: spPayOk,
  spPayUpd: spPayOk,
  sppu: spPayOk,
  spDspNew: spDspNewOk,
  spdn: spDspNewOk,
  spDspAssign: spAdminDsp,
  spda: spAdminDsp,
  // JF-42: the Sponsor alias is a controlled pseudonym (sponsor.js). Only an Organization Admin of the programme
  // resolves one, and only while its mapping exists; the Sponsor alone discloses to the team they selected.
  amResolve: amResolveOk,
  amr: amResolveOk,
  amNotice: (d) => (amAdmin(d) && amM(d).res.some((r) => r.id === d.r && r.notice === "Deferred")) || "only an Organization Admin in this programme sends a deferred notice",
  amHold: (d) => (amAdmin(d) && amLive(amM(d)) && !amHoldOf(amM(d))) || "only an Organization Admin in this programme places a hold, once, while the mapping exists",
  amh: (d) => (amAdmin(d) && amLive(amM(d)) && !amHoldOf(amM(d))) || "only an Organization Admin in this programme places a hold, once, while the mapping exists",
  amHoldEnd: (d) => (amAdmin(d) && !!amHoldOf(amM(d))) || "only an Organization Admin in this programme releases a hold",
  spDisclose: spDiscloseOk,
  spdx: spDiscloseOk,
  spdsa: (d) => (role() === "F" && !!spDsp(d) && spDsp(d).steward === myId() && spDsp(d).status === "Awaiting Steward acceptance") || "only the assigned Steward accepts or declines",
  spds: (d) => {
    const dp = spDsp(d);
    return (!!dp && dspOpen(dp) && (!!dspMine(dp) || (role() === "F" && dp.steward === myId() && !!dp.accepted))) || "only the two sides, and the Steward once they have accepted, post here";
  },
  spdd: (d) => (role() === "F" && !!spDsp(d) && spDsp(d).steward === myId() && spDsp(d).status === "Under review") || "only the independent Steward decides, after confirming independence",
  spDspWithdraw: (d) => {
    const dp = spDsp(d);
    return (!!dp && dp.raisedBy === myId() && dspOpen(dp) && !!dspMine(dp)) || "only the side that raised the dispute withdraws it, before a decision";
  },
});
// A closed Circle, Rope Team or Action Room is read-only: any guarded action aimed at it is refused, whatever the
// screen shows. Viewing, downloads and moving the project back (which reopens it) stay allowed (RO_OK, journey.js).
const closedRoomIn = (d) => {
  for (const v of [d.c, d.r, d.x, d.id]) {
    if (!v) continue;
    for (const k of SPACE_KINDS) {
      const o = byId(k, v);
      if (o && roomClosed(o)) return [k, o];
    }
  }
  return null;
};
// JF-31: a Draft or Pending Review Circle cannot operate. Only the proposal actions (and editing it) are allowed.
const CIRCLE_PRE_OK = ["circleSubmit", "circleApprove", "circleReturn", "cret", "spaceEdit", "spe", "docDl", "docZip", "fakeDl"];
const unapprovedCircleIn = (d) => {
  for (const v of [d.c, d.r, d.x, d.id]) {
    const o = v && byId("circles", v);
    if (o && circleUnapproved(o)) return o;
  }
  return null;
};
// JF-91: a profile suggestion withdrawn because its source was corrected or withdrawn can no longer be accepted.
[["candidates", ["cand", "candDlg", "ce"]], ["evolution", ["evoDlg", "evoe", "evoDecide"]]].forEach(([store, keys]) =>
  keys.forEach((k) => {
    const g = G[k];
    if (!g) return;
    G[k] = (d, ...rest) =>
      /^Withdrawn — source/.test((byId(store, d.id) || {}).status || "")
        ? "this suggestion was withdrawn because its source was corrected or withdrawn"
        : g(d, ...rest);
  }),
);
// Wrap handlers. Same key may exist in A (click) and F (form submit); both are guarded.
Object.keys(G).forEach((k) => {
  [A, F].forEach((T) => {
    if (typeof T[k] === "function") {
      const orig = T[k];
      T[k] = (d, ...rest) => {
        if (!S.session) return;
        let r;
        try {
          const cl = !RO_OK.includes(k) && closedRoomIn(d || {});
          const un = !CIRCLE_PRE_OK.includes(k) && unapprovedCircleIn(d || {});
          r = cl
            ? "this " + OBJ_LABEL(cl[0]) + " is closed, so it is read-only"
            : un
              ? "this Circle is not approved yet, so it cannot be used"
              : G[k](d || {}, ...rest); // rest: the changed element or submitted form, when a rule needs it
        } catch (e) {
          r = "not permitted";
        }
        if (r !== true) {
          UI.modal = null;
          return deny(r, k);
        }
        return orig(d, ...rest);
      };
    }
  });
});
