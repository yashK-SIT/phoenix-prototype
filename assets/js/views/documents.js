// ---------- DOCUMENTS: every file of a project, by the space it was shared in ----------
// Folders: Circle Team, Rope Team, Action Room (with Milestones and Tasks) and Evidence. Nothing is copied: each row
// points at the record that holds the file (a space document, chat attachment, contribution, work review, milestone or
// task file, or evidence), so the visibility set here travels with that record.
// Public: everyone in the programme context who can open Documents. Private: the people of the space it was shared in
// (and the project owner, its steward and Organization Admins, except in a Rope Team).
// A Private project is listed only for its team, and its Public files are shared with that team only.
const DOC_ROLES = ["P", "M", "F", "C", "A"];
const DOC_VIS = ["Public", "Private", "Project", "Organization"];
// JF-64: a file is shared with its Space (stored Private), the Project team, or the Organization (the programme's
// Documents users), stored as docVis "Public" + docAud. All signed-in PHOENIX users only ever see a file through a
// project release (views/publish.js). Earlier "Public" files without docAud count as Project.
const docAudVals = (v) => (v === "Project" || v === "Organization" ? { docVis: "Public", docAud: v } : v === "Public" ? { docVis: "Public", docAud: "Project" } : { docVis: "Private" });
const DOC_AUD_OPTS = [
  ["Private", "Space — the people of this space"],
  ["Project", "Project — the project team"],
  ["Organization", "Organization — everyone in the programme who can open Documents"],
];
// The folder name the Documents module uses for every pack (the execution space is called Action Room everywhere).
const DOC_ROOM = "Action Room";
const docFolders = () => [
  [
    "circle",
    "Circle Team",
    "users",
    "t-purple",
    "Files shared in the project’s Circle: uploaded documents and chat attachments.",
  ],
  [
    "rope",
    "Rope Team",
    "route",
    "t-teal",
    "Files shared in the project’s Rope Team. Open only to its members.",
  ],
  [
    "room",
    DOC_ROOM,
    "room",
    "t-navy",
    "Files of the " +
      DOC_ROOM +
      ", with a folder for each milestone and each task.",
  ],
  [
    "evidence",
    "Evidence",
    "award",
    "t-soft",
    "Evidence linked to the project or to any of its spaces.",
  ],
];
const docFolder = (f) => docFolders().find((x) => x[0] === f);
const DOC_ROPE_LOCK =
  "Rope Team content is ROPE_TEAM_ONLY: it stays Private to the Rope Team’s members.";
// Every room of the project: its own, ones created for it, and ones linked to it (the project can move between them).
const docSpaces = (p) => {
  const ln = new Set(linkedIds(p.id));
  return {
    circles: S.circles.filter(
      (c) => c.id === p.circle || c.project === p.id || ln.has(c.id),
    ),
    ropes: S.ropes.filter(
      (x) => x.id === p.rope || x.project === p.id || ln.has(x.id),
    ),
    rooms: S.rooms.filter(
      (x) => x.id === p.room || roomProject(x) === p || ln.has(x.id),
    ),
  };
};
// The owner, the project's stewards and Organization Admins manage a project's documents.
const docMgr = (p) =>
  !!p &&
  (p.owner === myId() || (role() === "F" && stewardOf(p)) || role() === "A");
// The project team: its owner, stewards and the active members of any of its spaces.
const docTeam = (p) => {
  if (!p) return false;
  if (p.owner === myId() || p.stewards.includes(myId())) return true;
  const sp = docSpaces(p);
  return [...sp.circles, ...sp.ropes, ...sp.rooms].some((o) => memberOf(o));
};
// A project is Public once its team approved it by vote and its owner published it (views/publish.js).
const projVis = (p) => (pubPublished(p) ? "Public" : "Private");
const docCanOpen = (p) =>
  !!p &&
  inCtx(p) &&
  p.status !== "Draft" &&
  DOC_ROLES.includes(role()) &&
  (projVis(p) === "Public" || docTeam(p) || docMgr(p) || docHasOrg(p));
// JF-64: a project with files shared with the Organization can be opened by the programme's Documents users, who see
// only those files.
const docHasOrg = (p) => docIndex(p).some((d) => !d.lock && d.h && d.h.docVis === "Public" && d.h.docAud === "Organization");
// The project's own audience: All signed-in PHOENIX users once a version is released (JF-60), else its team.
const projAudPill = (p) => (projVis(p) === "Public" ? `<span class="pill doc-vis p-green" title="${h(AUD_WEB)}">${ic("globe", 12)}Released to all signed-in PHOENIX users</span>` : `<span class="pill doc-vis p-grey">${ic("users", 12)}Project team only</span>`);
const docProjects = () => S.projects.filter(docCanOpen);
// Evidence keeps its own governance: only approved, programme-level, non-sensitive evidence can be Public.
const evDocLock = (e) =>
  (e.lifecycle || "Active") !== "Active"
    ? (e.lifecycle || "Withdrawn") + " evidence stays Private."
    : e.conf && e.conf !== "Programme"
      ? "Evidence confidentiality is “" + e.conf + "”, so it stays Private."
      : e.sens === "High"
        ? "High-sensitivity evidence stays Private."
        : e.review !== "Approved"
          ? "Evidence can be made Public once it is approved (now: " +
            e.review +
            ")."
          : null;
const docVisOf = (d) => (d.lock ? "Private" : d.h.docVis || d.def || "Private");
const SPACE_KIND = { circle: "circles", rope: "ropes", room: "rooms" };

// ---------- JF-53: single storage, many governed references ----------
// Every file is stored once in S.files, with one ID, a version number and its history. The places it appears — a
// space's documents or chat, a contribution or work review, a milestone, task or decision folder, an evidence record —
// hold a reference to it (fid). Each reference keeps its own visibility, so who can open the file is still decided by
// the folder it sits in. Replacing a file adds a version, and every folder that references it shows the new version.
// File contents (this browser's IndexedDB) are keyed per version; a production build keeps them server-side.
const fileGet = (fid) => !!fid && byId("files", fid);
const fileProjOf = (kind, sp) =>
  !sp ? null : kind === "rooms" ? roomProject(sp) : byId("projects", sp.project) || null;
// Every place in the data that holds a file reference:
// { h (the reference), kind, sp (space), where, by, at, sub ('ms' | 'tk' | 'dc'), o (milestone, task or decision) }.
function fileHolders() {
  const out = [];
  const add = (h, kind, sp, where, by, at, extra) =>
    h && typeof h === "object" && out.push({ h, kind, sp, where, by: h.by || by, at: h.at || at, ...(extra || {}) });
  const chat = (kind, sp, where) =>
    (sp.chat || []).forEach((m) => {
      if (m.att && typeof m.att === "string") m.att = { n: m.att, mb: null };
      if (m.att) add(m.att, kind, sp, where, m.by, m.at);
    });
  S.circles.forEach((c) => {
    (c.docs || []).forEach((y) => add(y, "circles", c, "Circle documents"));
    chat("circles", c, "Circle chat");
  });
  S.ropes.forEach((x) => {
    (x.docs || []).forEach((y) => add(y, "ropes", x, "Rope Team documents"));
    chat("ropes", x, "Rope Team chat");
    (x.reviews || []).forEach((v) => v.att && add(v.att, "ropes", x, "Work review", v.by, v.at));
  });
  S.rooms.forEach((x) => {
    (x.docs || []).forEach((y) => add(y, "rooms", x, DOC_ROOM + " documents"));
    chat("rooms", x, DOC_ROOM + " chat");
    (x.contribs || []).forEach((c) => c.att && add(c.att, "rooms", x, "Contribution", c.by, c.at));
    (x.milestones || []).forEach((m) => (m.files || []).forEach((y) => add(y, "rooms", x, "Milestone “" + m.t + "”", null, null, { sub: "ms", o: m })));
    (x.tasks || []).forEach((k) => (k.files || []).forEach((y) => add(y, "rooms", x, "Task “" + k.t + "”", null, null, { sub: "tk", o: k })));
    (x.decisions || []).forEach((k) => (k.files || []).forEach((y) => add(y, "rooms", x, "Decision “" + k.t + "”", null, null, { sub: "dc", o: k })));
  });
  return out;
}
function fileCreate(m) {
  const f = {
    id: uid("fl"),
    ctx: m.ctx || null,
    project: m.project || null,
    n: m.n,
    mb: m.mb == null ? null : m.mb,
    ver: 1,
    by: m.by || null,
    at: m.at || now(),
    versions: [{ ver: 1, n: m.n, mb: m.mb == null ? null : m.mb, by: m.by || null, at: m.at || now(), note: "Original", blob: m.blob || null }],
  };
  S.files.push(f);
  return f;
}
// Gives every holder without one its stored file and ID (idempotent: runs at boot and before every save). A holder
// whose contents were kept in this browser (blob) keeps that stored copy as version 1.
function filesEnsure() {
  S.files = S.files || [];
  fileHolders().forEach((r) => {
    if (fileGet(r.h.fid)) return;
    const pr = fileProjOf(r.kind, r.sp);
    r.h.fid = fileCreate({ ctx: r.sp.ctx, project: pr ? pr.id : null, n: r.h.n, mb: r.h.mb, by: r.by, at: r.at, blob: r.h.blob && r.h.id ? r.h.id : null }).id;
  });
  (S.evidence || []).forEach((e) => {
    if (!e.file || fileGet(e.fid)) return;
    e.fid = fileCreate({ ctx: e.ctx, project: e.project, n: e.file, mb: e.sizeMB, by: e.owner, at: (e.history && e.history[0] && e.history[0].at) || "" }).id;
  });
}
// Every reference to a file, wherever it is (evidence included).
const fileRefs = (fid) => [
  ...fileHolders().filter((r) => r.h.fid === fid),
  ...(S.evidence || []).filter((e) => e.fid === fid).map((e) => ({ h: e, kind: "evidence", ev: e, where: "Evidence “" + e.title + "”", by: e.owner })),
];
// Adds a version to the stored file and shows it through every reference (they all point at the same ID).
function fileAddVersion(fl, m) {
  const v = { ver: fl.ver + 1, n: m.n, mb: m.mb, by: myId(), at: now(), note: m.note, blob: m.blob || null };
  fl.versions.push(v);
  Object.assign(fl, { ver: v.ver, n: v.n, mb: v.mb });
  fileRefs(fl.id).forEach((r) => {
    if (r.kind === "evidence") Object.assign(r.h, { file: v.n, sizeMB: v.mb });
    else Object.assign(r.h, { n: v.n, mb: v.mb });
  });
  return v;
}

// Every file of a project, as rows: { key, f (folder), sub ('ms' | 'tk'), it (milestone or task id), sp (space),
// n, mb, by, at, src, h (the record holding visibility), ev (evidence id), lock (why it must stay Private) }.
function docIndex(p) {
  filesEnsure();
  const { circles, ropes, rooms } = docSpaces(p);
  const out = [];
  const chat = (f, sp, ab) =>
    (sp.chat || []).forEach((m) => {
      if (!m.att || m.hidden) return;
      if (typeof m.att === "string") m.att = { n: m.att, mb: null };
      out.push({
        key: ab + "a:" + sp.id + ":" + m.id,
        f,
        sp,
        n: m.att.n,
        mb: m.att.mb,
        by: m.by,
        at: m.at,
        src: "Chat attachment",
        h: m.att,
      });
    });
  const docs = (f, sp, ab, list, extra) =>
    (list || []).forEach((x) =>
      out.push({
        key: ab + ":" + sp.id + ":" + (extra ? extra.it + ":" : "") + x.id,
        f,
        sp,
        n: x.n,
        mb: x.mb,
        by: x.by,
        at: x.at,
        src: (extra && extra.src) || "Uploaded document",
        h: x,
        file: x,
        ...(extra || {}),
      }),
    );
  const evRow = (f, sp, e, extra) => ({
    f,
    sp,
    n: e.file || e.title,
    mb: e.sizeMB,
    by: e.owner,
    at: (e.history && e.history[0] && e.history[0].at) || "",
    h: e,
    ev: e.id,
    lock: evDocLock(e),
    def: "Private",
    title: e.title,
    ...extra,
  });
  circles.forEach((c) => {
    docs("circle", c, "cd", c.docs);
    chat("circle", c, "c");
  });
  ropes.forEach((x) => {
    docs("rope", x, "rd", x.docs);
    chat("rope", x, "r");
    (x.reviews || []).forEach(
      (v) =>
        v.att &&
        out.push({
          key: "rv:" + x.id + ":" + v.id,
          f: "rope",
          sp: x,
          n: v.att.n,
          mb: v.att.mb,
          by: v.by,
          at: v.at,
          src: "Work review",
          h: v.att,
        }),
    );
  });
  rooms.forEach((x) => {
    docs("room", x, "xd", x.docs);
    chat("room", x, "x");
    (x.contribs || []).forEach(
      (c) =>
        c.att &&
        out.push({
          key: "xc:" + x.id + ":" + c.id,
          f: "room",
          sp: x,
          n: c.att.n,
          mb: c.att.mb,
          by: c.by,
          at: c.at,
          src: "Contribution",
          h: c.att,
        }),
    );
    (x.milestones || []).forEach((m) => {
      docs("room", x, "md", m.files, {
        sub: "ms",
        it: m.id,
        src: "Milestone file",
      });
      msItems(m).forEach((it) => {
        const e = byId("evidence", it.ev);
        if (e)
          out.push(
            evRow("room", x, e, {
              key: "me:" + x.id + ":" + m.id + ":" + e.id,
              sub: "ms",
              it: m.id,
              src: "Milestone evidence",
              at: it.at || "",
            }),
          );
      });
    });
    (x.tasks || []).forEach((k) => {
      docs("room", x, "td", k.files, { sub: "tk", it: k.id, src: "Task file" });
      (k.evidence || []).forEach((id) => {
        const e = byId("evidence", id);
        if (e)
          out.push(
            evRow("room", x, e, {
              key: "te:" + x.id + ":" + k.id + ":" + e.id,
              sub: "tk",
              it: k.id,
              src: "Task evidence",
            }),
          );
      });
    });
    // JF-53: a decision has a folder of its own, like a milestone or task
    (x.decisions || []).forEach((k) =>
      docs("room", x, "dd", k.files, { sub: "dc", it: k.id, src: "Decision file" }),
    );
  });
  S.evidence
    .filter((e) => evProjects(e).includes(p))
    .forEach((e) => {
      const sp =
        (e.linked || [])
          .map(
            (l) => byId("circles", l) || byId("ropes", l) || byId("rooms", l),
          )
          .find(Boolean) || null;
      out.push(
        evRow("evidence", sp, e, {
          key: "ev:" + e.id,
          src: "Evidence · " + e.review,
        }),
      );
    });
  out.forEach((d) => {
    if (d.f === "rope") d.lock = DOC_ROPE_LOCK;
    // JF-53: every row resolves to its stored file: one ID and its current version, wherever it is shown
    const fl = fileGet(d.h && d.h.fid);
    if (fl) Object.assign(d, { fid: fl.id, ver: fl.ver, n: d.ev ? d.n : fl.n, mb: fl.mb });
  });
  return out;
}
const docKind = (d) =>
  d.sp
    ? SPACE_KIND[d.f] ||
      (S.circles.includes(d.sp)
        ? "circles"
        : S.ropes.includes(d.sp)
          ? "ropes"
          : "rooms")
    : null;
// Who may see a file: Rope Team files only its members; evidence by its own rules; other files the people of their
// space and the project's managers. Public files are open to everyone who can open the project.
function docSees(p, d) {
  if (d.f === "rope") return memberOf(d.sp);
  if (
    d.ev
      ? evVisible(byId("evidence", d.ev))
      : memberOf(d.sp) || docMgr(p) || spaceAdmin(docKind(d), d.sp)
  )
    return true;
  // JF-64: Project files reach the project team; Organization files also reach the programme's Documents users
  return docVisOf(d) === "Public" && (docTeam(p) || (docAudOf(d) === "Organization" && inCtx(p) && DOC_ROLES.includes(role())));
}
// The person who shared it, or a project manager, changes a file's visibility (never a locked one).
// JF-62: a chat attachment is the poster's own message: only the person who posted it can make it Public.
const docCanVis = (p, d) =>
  !!d && !d.lock && docSees(p, d) && (d.by === myId() || (docMgr(p) && d.src !== "Chat attachment"));
const docList = (p) => docIndex(p).filter((d) => docSees(p, d));
const docPublic = (p) => docList(p).filter((d) => docVisOf(d) === "Public");
const docFind = (p, k) => p && docIndex(p).find((d) => d.key === k);
const docSize = (mb) =>
  mb == null
    ? "—"
    : mb < 1
      ? Math.max(1, Math.round(mb * 1024)) + " KB"
      : (+mb).toFixed(1) + " MB";
const docIcon = (n) => (IMG_RE.test(n) ? "image" : "file");
const docAudOf = (d) => (d.lock || docVisOf(d) !== "Public" ? "Space" : d.h && d.h.docAud === "Organization" ? "Organization" : "Project");
const docVisPill = (v, a) => {
  const t = v === "Public" ? a || "Project" : v === "Private" ? "Space" : a || v;
  return `<span class="pill doc-vis ${t === "Space" || t === "Project" ? "p-grey" : "p-green"}" title="${h(AUD_DESC[t] || "")}">${ic(t === "Space" ? "lock" : t === "Project" ? "users" : "globe", 12)}${h(t)}</span>`;
};
const DOC_SUB = { ms: "Milestones", tk: "Tasks", dc: "Decisions" };
const docItemName = (p, d) => {
  const x = d.sp;
  if (d.sub === "dc") return ((x.decisions || []).find((k) => k.id === d.it) || {}).t || "Decision";
  if (d.sub === "ms")
    return (
      ((x.milestones || []).find((m) => m.id === d.it) || {}).t || "Milestone"
    );
  if (d.sub === "tk") {
    const k = (x.tasks || []).find((t) => t.id === d.it);
    return k ? taskKey(x, k) + " " + k.t : "Task";
  }
  return "";
};
// Where the file came from, as a link where the viewer can open it.
function docSrcLink(d) {
  if (d.ev) return L(h(d.title || d.n), "evidence", { id: d.ev });
  if (!d.sp) return "";
  const r = { circles: "circle", ropes: "rope", rooms: "room" }[docKind(d)];
  return memberOf(d.sp) || spaceAdmin(docKind(d), d.sp)
    ? L(h(d.sp.name), r, { id: d.sp.id })
    : h(d.sp.name);
}

// ---- file contents: files uploaded here are kept in this browser's IndexedDB, keyed by document id. Seeded files
// and files shared elsewhere in the prototype keep only a name and size, and download as a labelled placeholder.
// A production build stores files server-side and serves them through authorised, short-lived links.
const DOC_DB = "phoenix-document-files";
const docTx = (mode, fn) =>
  new Promise((res, rej) => {
    const r = indexedDB.open(DOC_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction("files", mode);
      const out = fn(tx.objectStore("files"));
      tx.oncomplete = () => (db.close(), res(out && out.result));
      tx.onerror = tx.onabort = () => (
        db.close(),
        rej(tx.error || new Error("Storage failed"))
      );
    };
  });
const docPlaceholder = (p, d) =>
  new Blob(
    [
      [
        "PHOENIX prototype placeholder for: " + d.n,
        "Project: " + p.title,
        "Folder: " + docPath(p, d).join(" / "),
        "Shared by: " + P(d.by).name + (d.at ? " on " + fmt(d.at) : ""),
        "Visibility: " + docVisOf(d),
        "",
        "The prototype keeps only this file’s name and size, so no content was stored.",
        "Generated " + now(),
      ].join("\r\n"),
    ],
    { type: "text/plain;charset=utf-8" },
  );
// The real file when one was uploaded in Documents, else a placeholder: [blob, file name].
// JF-53: contents come from the stored file's version (the current one unless a version is asked for).
const docBlob = (p, d, ver) => {
  const fl = fileGet(d.fid);
  const v = fl && fl.versions.find((x) => x.ver === (+ver || fl.ver));
  const key = v ? v.blob : d.file && d.file.blob ? d.file.id : null;
  const name = v ? v.n : d.n;
  return (key ? docTx("readonly", (st) => st.get(key)).catch(() => null) : Promise.resolve(null)).then((b) =>
    b ? [b, name] : [docPlaceholder(p, { ...d, n: name + (v && fl.versions.length > 1 ? " (version " + v.ver + ")" : "") }), name + ".txt"],
  );
};
const docSave = (blob, name) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

// ---- ZIP (stored, no compression), written in the browser so the prototype needs no library
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
// files: [{ path, data: Uint8Array }] → Blob (application/zip). Names are UTF-8 (general purpose flag bit 11).
function zipBlob(files) {
  const enc = new TextEncoder();
  const d = new Date();
  const time =
    (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date =
    ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [];
  const cen = [];
  let off = 0;
  files.forEach((f) => {
    const name = enc.encode(f.path);
    const crc = crc32(f.data);
    const sz = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(10, time, true);
    lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, sz, true);
    lh.setUint32(22, sz, true);
    lh.setUint16(26, name.length, true);
    parts.push(lh, name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, time, true);
    ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, sz, true);
    ch.setUint32(24, sz, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, off, true);
    cen.push(ch, name);
    off += 30 + name.length + sz;
  });
  const cenSize = cen.reduce((s, x) => s + x.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, end], { type: "application/zip" });
}
const zipSafe = (s) =>
  String(s || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "file";
// A file's folder path inside the project, as the Documents screens and the ZIP show it.
function docPath(p, d) {
  const sp = docSpaces(p);
  const many = {
    circle: sp.circles.length > 1,
    rope: sp.ropes.length > 1,
    room: sp.rooms.length > 1,
  }[d.f];
  const path = [docFolder(d.f)[1]];
  if (many && d.sp) path.push(d.sp.name);
  if (d.sub) path.push(DOC_SUB[d.sub], docItemName(p, d));
  return path;
}

// ---- screens
const docBack = (p) =>
  L(ic("chevl", 14) + "All projects", "documents", {}, "btn btn-g btn-sm");
route("documents", "any", () => {
  if (!DOC_ROLES.includes(role())) return deniedView("documents");
  const p = UI.p.id && byId("projects", UI.p.id);
  if (UI.p.id && !p)
    return empty(
      "folder",
      "Project not found",
      "It may have been removed.",
      docBack(),
    );
  // JF-19: a Private project's existence is sensitive, so outside its team it gets the missing-project answer
  if (p && !docCanOpen(p))
    return notFound(
      "folder",
      "Project not found",
      "Private project; not in the project team",
      "It may have been removed.",
      docBack(),
    );
  return p ? docProjectView(p) : docListView();
});
function docListView() {
  const list = docProjects();
  return (
    head(
      "Documents",
      "Every file from every stage of your projects, by the space it was shared in.",
    ) +
    card(
      "Projects",
      "Public projects are open to everyone in " +
        h(ctxName(ctxId())) +
        ". Private projects are open to their team only.",
      dataView("docs:projects", {
        label: "projects",
        items: list,
        search: (p) =>
          [
            p.title,
            p.type,
            P(p.owner).name,
            p.area || "",
            ...(p.tags || []),
          ].join(" "),
        quick: {
          label: "Visibility",
          options: DOC_VIS.map((v) => [v, v]),
          test: (p, v) => projVis(p) === v,
        },
        filters: [
          dvOpts(list, (p) => p.status).length > 1 && {
            key: "status",
            label: "Status",
            options: dvOpts(list, (p) => p.status),
            test: (p, v) => p.status === v,
          },
          dvOpts(list, (p) => p.owner).length > 1 && {
            key: "owner",
            label: "Owner",
            options: dvOpts(
              list,
              (p) => p.owner,
              (id) => P(id).name,
            ),
            test: (p, v) => p.owner === v,
          },
        ].filter(Boolean),
        sorts: [
          ["title", "Title", (a, b) => a.title.localeCompare(b.title)],
          [
            "files",
            "Most files",
            (a, b) => docList(b).length - docList(a).length,
          ],
        ],
        defaultSort: "title",
        row: (p) => {
          const all = docList(p);
          const pub = all.filter((d) => docVisOf(d) === "Public").length;
          return {
            lead: `<span class="tile t-navy" aria-hidden="true">${ic("folder", 18)}</span>`,
            title: L(h(p.title), "documents", { id: p.id }, "dv-link"),
            sub: h(p.type) + (p.area ? " · " + h(p.area) : ""),
            meta: [
              "Owner <b>" + nm(p.owner) + "</b>",
              "<b>" + all.length + "</b> file" + (all.length === 1 ? "" : "s"),
              "<b>" + pub + "</b> shared",
            ],
            badges: projAudPill(p) + pill(p.status),
            primary: L("Open", "documents", { id: p.id }, "btn btn-s btn-sm"),
          };
        },
        empty: [
          "folder",
          "No project documents yet",
          "Projects you own or work on, and Public projects in this programme, appear here once they are submitted.",
          can("projects", "C") && role() === "P"
            ? B(
                ic("plus", 16) + "Start a project",
                "go",
                { r: "newproject" },
                "btn-p btn-sm",
              )
            : "",
        ],
      }),
      "",
      "rec-list",
    )
  );
}
// Header shared by the project and folder screens: visibility, the project switch and the public ZIP.
function docHead(p, title, trail) {
  const pub = docPublic(p);
  const v = projVis(p);
  // Publishing needs a team vote first, so it is done from the project page, not switched here.
  const sw =
    docMgr(p) && pubEligible(p)
      ? L(
          ic("vote", 14) +
            (v === "Public" ? "Publication" : "Publish project…"),
          "project",
          { id: p.id },
          "btn btn-s btn-sm",
        )
      : "";
  const zip = pub.length
    ? B(
        ic("download", 14) + "Download shared files (" + pub.length + ")",
        "docZip",
        { id: p.id },
        "btn-p btn-sm",
        'title="One ZIP file with every Public file of this project, in its folders"',
      )
    : `<button type="button" class="btn btn-p btn-sm" disabled title="No files are shared with the Project or Organization yet">${ic("download", 14)}Download shared files</button>`;
  return (
    crumbsHtml([["Documents", "documents", {}], ...trail]) +
    // on a folder the label would read as the folder's own visibility, so the project's goes in the subtitle there
    head(
      title,
      (trail.length > 1 ? h(p.title) + " · " + v + " project · " : "") +
        h(p.type) +
        " · owner " +
        nm(p.owner) +
        " · " +
        h(p.status),
      (trail.length > 1 ? "" : projAudPill(p)) + sw + zip,
    ) +
    (v === "Private"
      ? banner(
          "info",
          "Private project",
          "Each file is shared with its Space, the Project team or the Organization. Nothing here is on the open web. Files reach all signed-in PHOENIX users only when the team approves an exact version by vote and the owner publishes it; files shared later need a new vote.",
        )
      : banner(
          "ok",
          "Published",
          "This project is in " +
            L("Public Projects", "publicproject", { id: p.id }) +
            ", released to all signed-in PHOENIX users (not the open web). Only the files in its released version are shown there; in Documents each file keeps its own audience.",
        ))
  );
}
function docProjectView(p) {
  const f = UI.p.f;
  if (f && docFolder(f)) return docFolderView(p, f);
  const all = docList(p).filter((d) => d.f !== "rope" || ropeExists(d.sp));
  const sp = docSpaces(p);
  // JF-32: a Rope Team the viewer is outside of is not named, counted or locked here — the folder simply looks empty
  const spaces = { circle: sp.circles, rope: sp.ropes.filter(ropeExists), room: sp.rooms };
  const tiles = docFolders()
    .map(([k, label, icon, tile, desc]) => {
      const fs = all.filter((d) => d.f === k);
      const pub = fs.filter((d) => docVisOf(d) === "Public").length;
      const names =
        k === "evidence"
          ? ""
          : (spaces[k] || []).map((o) => h(o.name)).join(", ") ||
            "Not linked yet";
      const shut =
        k === "rope" &&
        spaces.rope.length &&
        !spaces.rope.some((o) => memberOf(o));
      return `<button type="button" class="doc-fold" data-a="go" data-r="documents" data-id="${p.id}" data-f="${k}"><span class="tile ${tile}" aria-hidden="true">${ic(icon, 20)}</span><span class="doc-fold-t"><b>${h(label)}</b><span class="cap">${desc}</span>${names ? `<span class="cap doc-fold-sp">${names}</span>` : ""}</span><span class="doc-fold-n">${shut ? `<span class="cap">${ic("lock", 12)} Members only</span>` : `<b>${fs.length}</b><span class="cap">file${fs.length === 1 ? "" : "s"} · ${pub} shared</span>`}</span></button>`;
    })
    .join("");
  return (
    docHead(p, h(p.title), [[h(p.title)]]) +
    `<section class="doc-folds" aria-label="Folders">${tiles}</section>` +
    card(
      "All files",
      "Every file in this project you can open, from every folder.",
      docFilesView(p, all, "docs:all:" + p.id, true),
      "",
      "rec-list",
    )
  );
}
// The rows of one folder (or of all of them) as a Data View.
function docFilesView(p, list, k, withFolder) {
  // JF-53: how many places the viewer can open hold each stored file (counted once for the whole list)
  const placeN = {};
  docList(p).forEach((r) => r.fid && (placeN[r.fid] = (placeN[r.fid] || 0) + 1));
  return dataView(k, {
    label: "files",
    items: list,
    search: (d) =>
      [d.n, d.src, P(d.by).name, d.sp ? d.sp.name : "", d.title || ""].join(
        " ",
      ),
    quick: {
      label: "Audience",
      options: ["Space", "Project", "Organization"].map((v) => [v, v]),
      test: (d, v) => docAudOf(d) === v,
    },
    filters: [
      withFolder && {
        key: "folder",
        label: "Folder",
        options: docFolders()
          .filter((x) => list.some((d) => d.f === x[0]))
          .map((x) => [x[0], x[1]]),
        test: (d, v) => d.f === v,
      },
      dvOpts(list, (d) => d.src).length > 1 && {
        key: "src",
        label: "Source",
        options: dvOpts(list, (d) => d.src),
        test: (d, v) => d.src === v,
      },
      dvOpts(list, (d) => d.by).length > 1 && {
        key: "by",
        label: "Shared by",
        options: dvOpts(
          list,
          (d) => d.by,
          (id) => P(id).name,
        ),
        test: (d, v) => d.by === v,
      },
    ].filter(Boolean),
    sorts: [
      [
        "at",
        "Newest",
        (a, b) => String(b.at || "").localeCompare(String(a.at || "")),
      ],
      ["n", "Name", (a, b) => a.n.localeCompare(b.n)],
      ["mb", "Size", (a, b) => (b.mb || 0) - (a.mb || 0)],
    ],
    defaultSort: "at",
    dense: true,
    row: (d) => {
      const v = docVisOf(d);
      const places = placeN[d.fid] || 0;
      // JF-64: share with one named audience: Space, Project or Organization (never all PHOENIX users from here)
      const cur = docAudOf(d);
      const sw = docCanVis(p, d)
        ? [
            ["Private", "Space", "lock", "Only the people of its space can open it"],
            ["Project", "Project", "users", "The project team can open it"],
            ["Organization", "Organization", "globe", "Everyone in " + ctxName(p.ctx) + " who can open Documents"],
          ]
            .filter(([, a]) => a !== cur)
            .map(([v, a, icon, help]) =>
              CB(ic(icon, 16) + menuT("Share with: " + a, help), "docVis", { id: p.id, k: d.key, v }, "Share “" + d.n + "” with " + a + "? " + help + ". " + AUD_WEB, "menu-i", "Share"),
            )
            .join("")
        : "";
      return {
        lead: `<span class="tile t-soft" aria-hidden="true">${ic(docIcon(d.n), 16)}</span>`,
        title: `<b class="doc-n">${h(d.n)}</b>`,
        sub:
          h(d.src) +
          (withFolder
            ? " · " + h(docPath(p, d).join(" / "))
            : !d.sub && d.sp && docUpSpaces(p, d.f).length > 1
              ? " · " + h(d.sp.name)
              : ""),
        meta: [
          d.fid ? `<span class="doc-ver" title="File ${h(d.fid)}">v${d.ver}</span>` : "",
          places > 1 ? `<span class="cap" title="The same file and version, filed by reference">${ic("link", 12)} In ${places} places you can open</span>` : "",
          d.h && d.h.ref ? `<span class="cap">Filed here by reference</span>` : "",
          docSize(d.mb),
          "Shared by " + nm(d.by),
          d.at ? fmt(d.at) : "",
          d.ev ? "Record " + docSrcLink(d) : "",
        ],
        badges:
          docVisPill(v, docAudOf(d)) +
          // JF-62: what still stops a Public file from entering a release
          (v === "Public" && !d.ev && !d.lock && pcBlock(d) ? `<span class="pill p-amber" title="${h(pcLine(pcOf(d)))}">${h(pcBlock(d))}</span>` : "") +
          (d.lock
            ? `<span class="doc-lock" title="${h(d.lock)}" aria-label="${h(d.lock)}">${ic("lock", 14)}</span>`
            : ""),
        primary:
          docShareBtn(p, d) +
          B(
            ic("download", 14) + '<span class="hide-sm">Download</span>',
            "docDl",
            { id: p.id, k: d.key },
            "btn-s btn-sm",
            'aria-label="Download ' + h(d.n) + '"',
          ),
        menu:
          sw +
          (v === "Public" && !d.ev && docCanVis(p, d)
            ? B(ic("shield", 16) + menuT("Publication declaration", pcLine(pcOf(d)).replace(/<[^>]+>/g, "")), "docDecl", { id: p.id, k: d.key }, "menu-i", 'role="menuitem"')
            : "") +
          docFileMenu(p, d),
      };
    },
    empty: [
      "file",
      "No files here yet",
      "Files shared in this space appear here as soon as they are uploaded or attached.",
      "",
    ],
  });
}
function docFolderView(p, f) {
  const [, label, icon, tile, desc] = docFolder(f);
  const all = docList(p).filter((d) => d.f === f && (d.f !== "rope" || ropeExists(d.sp)));
  const sp = docSpaces(p);
  const spaces =
    { circle: sp.circles, rope: sp.ropes.filter(ropeExists), room: sp.rooms }[f] || [];
  const trail = [[h(p.title), "documents", { id: p.id }]];
  const s = UI.p.s;
  const it = UI.p.it;
  if (f === "rope" && spaces.length && !spaces.some((o) => memberOf(o)))
    return (
      docHead(p, h(label), [...trail, [h(label)]]) +
      card(
        "",
        "",
        empty(
          "lock",
          "Open to Rope Team members only",
          DOC_ROPE_LOCK +
            " Platform roles and Organization administration do not open it.",
        ),
      )
    );
  if (!spaces.length && f !== "evidence")
    return (
      docHead(p, h(label), [...trail, [h(label)]]) +
      card(
        "",
        "",
        empty(
          icon,
          "No " + h(label) + " linked to this project yet",
          "Files appear here once the project has a " +
            h(label === "Circle Team" ? "Circle" : label) +
            ".",
          L("Open the project", "project", { id: p.id }, "btn btn-s btn-sm"),
        ),
      )
    );
  // Action Room: Milestones and Tasks are folders of their own
  if (f === "room" && DOC_SUB[s]) {
    const isMs = s === "ms";
    const isDc = s === "dc";
    const subL = DOC_SUB[s];
    const items = spaces.flatMap((x) =>
      (isMs ? x.milestones || [] : isDc ? x.decisions || [] : x.tasks || []).map((o) => ({ x, o })),
    );
    const ftrail = [...trail, [h(label), "documents", { id: p.id, f }]];
    if (it) {
      const hit = items.find((y) => y.o.id === it);
      if (!hit)
        return (
          docHead(p, subL, [...ftrail, [subL]]) +
          card(
            "",
            "",
            empty("folder", "Not found", "It may have been removed."),
          )
        );
      const name = isMs || isDc ? hit.o.t : taskKey(hit.x, hit.o) + " " + hit.o.t;
      const files = all.filter((d) => d.sub === s && d.it === it);
      const info = isMs
        ? pill(hit.o.status) + `<span class="cap">Due ${fmt(hit.o.due)}</span>`
        : isDc
          ? pill(hit.o.state) + `<span class="cap">Owner ${nm(hit.o.owner)}</span>`
          : pill(hit.o.status) +
          `<span class="cap">Assigned to ${nm(hit.o.owner)}${hit.o.due ? " · due " + fmt(hit.o.due) : ""}</span>`;
      return (
        docHead(p, h(name), [
          ...ftrail,
          [subL, "documents", { id: p.id, f, s }],
          [h(name)],
        ]) +
        card(
          h(name),
          `<span class="row wrap doc-info">${info}<span class="cap">${h(hit.x.name)}</span></span>`,
          docFilesView(p, files, "docs:" + s + ":" + it, false),
          docUpBtn(p, f, hit.x, { s, it }) +
            L(
              ic(isMs ? "flag" : isDc ? "check" : "checks", 14) + "Open in " + DOC_ROOM,
              "room",
              { id: hit.x.id, tab: isDc ? "dec" : "plan" },
              "btn btn-g btn-sm",
            ),
          "rec-list",
        )
      );
    }
    const rows = items
      .map(({ x, o }) => {
        const n = all.filter((d) => d.sub === s && d.it === o.id);
        const pub = n.filter((d) => docVisOf(d) === "Public").length;
        const name = isMs || isDc ? o.t : taskKey(x, o) + " " + o.t;
        return `<li><button type="button" class="doc-sub" data-a="go" data-r="documents" data-id="${p.id}" data-f="${f}" data-s="${s}" data-it="${o.id}"><span class="tile t-soft" aria-hidden="true">${ic("folder", 16)}</span><span class="doc-sub-t"><b>${h(name)}</b><span class="cap">${spaces.length > 1 ? h(x.name) + " · " : ""}${isMs ? "Due " + fmt(o.due) : nm(o.owner)}</span></span>${pill(isDc ? o.state : o.status)}<span class="cap doc-sub-n">${n.length} file${n.length === 1 ? "" : "s"} · ${pub} shared</span>${ic("chevr", 16)}</button></li>`;
      })
      .join("");
    return (
      docHead(p, subL, [...ftrail, [subL]]) +
      card(
        subL,
        isMs
          ? "A folder for each milestone: its evidence and the files uploaded for it."
          : isDc
            ? "A folder for each decision: the files it relies on. A file already elsewhere in the project can be filed here by reference — the same file and version, not a copy."
            : "A folder for each task: the evidence attached to it and the files uploaded for it.",
        rows
          ? `<ul class="doc-subs" role="list">${rows}</ul>`
          : empty(
              "folder",
              "No " + subL.toLowerCase() + " yet",
              "They appear here once the " + DOC_ROOM + " plans them.",
            ),
        "",
        "rec-list",
      )
    );
  }
  let top = "";
  if (f === "room") {
    const ms = all.filter((d) => d.sub === "ms");
    const tk = all.filter((d) => d.sub === "tk");
    const dc = all.filter((d) => d.sub === "dc");
    const nMs = spaces.reduce((a, x) => a + (x.milestones || []).length, 0);
    const nTk = spaces.reduce((a, x) => a + (x.tasks || []).length, 0);
    const nDc = spaces.reduce((a, x) => a + (x.decisions || []).length, 0);
    const sub = (k, l, ic_, n, files) =>
      `<li><button type="button" class="doc-sub" data-a="go" data-r="documents" data-id="${p.id}" data-f="room" data-s="${k}"><span class="tile t-navy" aria-hidden="true">${ic(ic_, 16)}</span><span class="doc-sub-t"><b>${l}</b><span class="cap">${n} folder${n === 1 ? "" : "s"}</span></span><span class="cap doc-sub-n">${files.length} file${files.length === 1 ? "" : "s"} · ${files.filter((d) => docVisOf(d) === "Public").length} shared</span>${ic("chevr", 16)}</button></li>`;
    top = card(
      "Folders",
      "",
      `<ul class="doc-subs" role="list">${sub("ms", "Milestones", "flag", nMs, ms)}${sub("tk", "Tasks", "checks", nTk, tk)}${sub("dc", "Decisions", "check", nDc, dc)}</ul>`,
      "",
      "rec-list",
    );
  }
  const files = all.filter((d) => !d.sub);
  const up =
    f === "evidence"
      ? (() => {
          const space = p.room || p.rope || p.circle;
          const x =
            space &&
            (byId("rooms", space) ||
              byId("ropes", space) ||
              byId("circles", space));
          return x && memberOf(x) && can("evidence", "CRM")
            ? B(ic("upload", 14) + "Upload evidence", "go", {
                r: "newevidence",
                link: space,
              })
            : "";
        })()
      : spaces.length
        ? docUpBtn(p, f, spaces.length === 1 ? spaces[0] : null)
        : "";
  return (
    docHead(p, h(label), [...trail, [h(label)]]) +
    top +
    card(
      f === "room" ? h(label) + " files" : h(label),
      desc +
        (f === "evidence"
          ? " Evidence is uploaded and reviewed in Evidence; its rules decide whether it can be Public."
          : ""),
      docFilesView(p, files, "docs:" + f + ":" + p.id, false),
      up,
      "rec-list",
    )
  );
}

// ---- upload: into a Circle, Rope Team or Action Room, or a milestone or task of one
const docUpSpaces = (p, f) =>
  ({
    circle: docSpaces(p).circles,
    rope: docSpaces(p).ropes,
    room: docSpaces(p).rooms,
  })[f] || [];
const docUpOk = (f, x) =>
  !!x &&
  x.state === "Active" &&
  (memberOf(x) ||
    (f === "circle" && isFac(x.id)) ||
    (f === "room" && role() === "A"));
function docUpBtn(p, f, x, o = {}) {
  const ok_ = x ? docUpOk(f, x) : docUpSpaces(p, f).some((y) => docUpOk(f, y));
  return ok_
    ? B(
        ic("upload", 14) + "Upload files",
        "docUpOpen",
        { id: p.id, f, x: x ? x.id : "", s: o.s || "", it: o.it || "" },
        "btn-p btn-sm",
      )
    : "";
}
A.docUpOpen = (d) => {
  const p = byId("projects", d.id);
  const where = docUpSpaces(p, d.f).filter((y) => docUpOk(d.f, y));
  const rope = d.f === "rope";
  clearF("docup");
  UI.form.docup = { x: d.x || (where[0] || {}).id || "", vis: "Private" };
  const target = d.it
    ? { ms: "milestone", tk: "task", dc: "decision" }[d.s] || "task"
    : docFolder(d.f)[1];
  modal(
    "Upload files",
    () =>
      `<form data-f="docUp" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="f" value="${h(d.f)}"><input type="hidden" name="s" value="${h(d.s || "")}"><input type="hidden" name="it" value="${h(d.it || "")}">
  ${!d.x && where.length > 1 ? fi("docup", "x", "Space", { type: "select", opts: where.map((y) => [y.id, y.name]), req: true }) : `<input type="hidden" name="x" value="${h(UI.form.docup.x)}">`}
  ${
    rope
      ? `<div class="field"><span class="lbl">Visibility</span>${docVisPill("Private")}<span class="help">${DOC_ROPE_LOCK}</span></div><input type="hidden" name="vis" value="Private">`
      : fi("docup", "vis", "Visibility", {
          type: "select",
          opts: DOC_AUD_OPTS,
          help: "You can change it later from the file’s menu.",
        })
  }
  <div class="field"><label class="lbl" for="docup_f">Files <span class="req">*</span></label><input id="docup_f" type="file" name="files" accept="${uploadAccept()}" class="input${fe("docup", "files") ? " err" : ""}" style="padding:8px" multiple aria-invalid="${!!fe("docup", "files")}">${fe("docup", "files") ? `<span class="emsg" role="alert">${ic("alert", 14)}${fe("docup", "files")}</span>` : ""}<span class="help">${uploadRuleText()}. They go into this ${h(target)} folder and are shown to the people who can open it.</span></div>
  <div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">${ic("upload", 14)}Upload</button></div></form>`,
  );
};
// The record a new file is added to: the space, or a milestone or task of an Action Room.
const docUpTarget = (d) => {
  const x = byId(SPACE_KIND[d.f], d.x);
  if (!x) return null;
  if (!d.it) return { x, list: (x.docs = x.docs || []) };
  const o = ((d.s === "ms" ? x.milestones : d.s === "dc" ? x.decisions : x.tasks) || []).find(
    (y) => y.id === d.it,
  );
  return o ? { x, o, list: (o.files = o.files || []) } : null;
};
F.docUp = (d, form) => {
  const files = [...(form.querySelector("input[type=file]")?.files || [])];
  // JF-52: approved types, the programme's size limit and the malware scan
  const chk = files.length ? uploadCheck(files, { where: "Documents" }) : null;
  const bad = !files.length ? "Choose at least one file." : chk.pass ? "" : chk.msg;
  if (bad) {
    UI.err.docup = { files: bad };
    UI.form.docup = { ...(UI.form.docup || {}), x: d.x, vis: d.vis };
    return render();
  }
  const t = docUpTarget(d);
  if (!t) return toast("That folder is no longer available.", "err");
  const vis =
    d.f === "rope" ? "Private" : DOC_VIS.includes(d.vis) ? d.vis : "Private";
  const recs = files.map((f) => ({
    id: uid("dc"),
    n: f.name,
    mb: +(f.size / 1048576).toFixed(2),
    by: myId(),
    at: now(),
    ...docAudVals(vis),
    blob: true,
  }));
  recs.forEach((r) => t.list.push(r));
  const where = t.o
    ? ({ ms: "milestone", tk: "task", dc: "decision" }[d.s] || "task") + " “" + t.o.t + "”"
    : "Documents";
  sysMsg(
    t.x,
    me().name +
      " uploaded " +
      files.length +
      " file" +
      (files.length > 1 ? "s" : "") +
      " to " +
      where,
  );
  if (t.o && d.s === "tk")
    (t.o.log = t.o.log || []).push({
      at: now(),
      by: myId(),
      t: "Files added: " + files.map((f) => f.name).join(", "),
    });
  audit(
    "Documents uploaded",
    t.x.id + (t.o ? " " + t.o.id : ""),
    files.map((f) => f.name).join(", ") + " · " + vis,
  );
  UI.modal = null;
  clearF("docup");
  docTx("readwrite", (st) =>
    recs.forEach((r, i) => st.put(files[i], r.id)),
  ).catch(() => {
    recs.forEach((r) => (r.blob = false));
    toast(
      "Uploaded, but this browser could not store the file contents. Downloads will be placeholders.",
      "warn",
    );
    ok();
  });
  toast(
    files.length === 1 ? "File uploaded." : files.length + " files uploaded.",
  );
  ok();
};

// ---- visibility (a project's own visibility follows its publication: views/publish.js)
A.docVis = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  if (!x || !DOC_VIS.includes(d.v)) return render();
  // JF-64: Private = Space; Project or Organization (an older "Public" means Project)
  const vals = docAudVals(d.v);
  const aud = vals.docVis === "Public" ? vals.docAud : "Space";
  // JF-62: sharing beyond the space asks for the file's publication declaration first (evidence keeps its own rules)
  if (vals.docVis === "Public" && !x.ev && !x.h.pubCtl) return A.docDecl({ id: p.id, k: d.k, pub: vals.docAud });
  x.h.docVis = vals.docVis;
  if (vals.docAud) x.h.docAud = vals.docAud;
  else delete x.h.docAud;
  audit("Document audience changed", d.k, x.n + " · " + aud);
  if (x.by && x.by !== myId())
    notify(
      x.by,
      me().name + " shared “" + x.n + "” with " + aud + " in " + p.title,
      "documents",
      { id: p.id, f: x.f },
    );
  UI.dvMenu = null;
  toast("“" + x.n + "” is now shared with " + aud + ".");
  ok();
};

// ---------- JF-62: protected content — consent, rights and financial redaction ----------
// Each Public file carries a publication declaration (h.pubCtl): whether it identifies people or uses someone else's
// material, the PHOENIX people who must consent (each approves or declines; they can withdraw later), an outside
// rights-holder's recorded written consent, and whether it holds financial or confidential organisational data.
// A file enters a release version only when it is declared, every named person has approved, and — for financial
// data — a version marked Redacted exists; only that redacted version is released. A team vote never overrides this.
// A later decline or withdrawal removes the file from public display straight away (views/publish.js).
const PC_ST = { wait: "Awaiting consent", ok: "Approved", no: "Declined", wd: "Withdrawn" };
const pcOf = (d) => (d && d.h && d.h.pubCtl) || null;
const pcPool = (p) =>
  [...new Set(S.assign.filter((a) => a.ctx === p.ctx && a.status === "Active").map((a) => a.pid))]
    .filter((pid) => pid !== myId() && byId("people", pid))
    .map((pid) => ({ pid, sub: roleName((S.assign.find((a) => a.pid === pid && a.ctx === p.ctx) || {}).role, p.ctx) }));
// Why a non-evidence file cannot enter a release version now ('' = it can).
const pcBlock = (d) => {
  const c = pcOf(d);
  if (!c) return "Publication declaration needed";
  if (c.ident && c.holders.some((y) => y.status !== PC_ST.ok)) return c.holders.some((y) => [PC_ST.no, PC_ST.wd].includes(y.status)) ? "Consent declined or withdrawn" : "Awaiting consent";
  if (c.fin && !c.redVer) return "Needs a redacted version";
  return "";
};
// Why a file already released must leave public display (a later decline or withdrawal of consent).
const pcPulled = (d) => {
  const c = pcOf(d);
  return !!c && c.ident && c.holders.some((y) => [PC_ST.no, PC_ST.wd].includes(y.status));
};
const pcLine = (c) =>
  !c
    ? "No publication declaration yet"
    : [
        c.ident ? "Identifies: " + [...c.holders.map((y) => nm(y.pid) + " (" + h(y.status) + ")"), c.ext ? h(c.ext.name) + " — outside PHOENIX, written consent: " + h(c.ext.how) : ""].filter(Boolean).join("; ") : "Identifies no one and uses no one else's material",
        c.fin ? (c.redVer ? "Financial/confidential data — redacted version v" + c.redVer + " is the one released" : "Financial/confidential data — needs a redacted version") : "",
      ]
        .filter(Boolean)
        .join(" · ");
A.docDecl = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  const c = pcOf(x);
  clearF("dvd");
  mselReset("dvd", "holders");
  UI.dvMenu = null;
  UI.form.dvd = { ident: c ? (c.ident ? "yes" : "no") : "", fin: c ? (c.fin ? "yes" : "no") : "", extName: (c && c.ext && c.ext.name) || "", extHow: (c && c.ext && c.ext.how) || "" };
  if (c) UI.msel.dvd_holders = c.holders.map((y) => y.pid);
  modal("Publication declaration", () => `<form data-f="dvd" class="col" style="gap:14px" novalidate>${errSum("dvd")}<input type="hidden" name="id" value="${p.id}"><input type="hidden" name="k" value="${h(d.k)}"><input type="hidden" name="pub" value="${h(d.pub || "")}">${banner("info", h(x.n), "Before a file can be part of a public release, say whether it identifies anyone or uses someone else's material, and whether it holds financial or confidential organisational data. A team vote never overrides the consent of the people it identifies.")}
  ${fi("dvd", "ident", "Does it identify people, or use material that belongs to someone else (quotes, photos, testimony, third-party or community IP)?", { type: "select", req: true, ph: "Select", ch: "dvdCh", opts: [["yes", "Yes"], ["no", "No"]] })}
  ${fv("dvd", "ident") === "yes" ? msel("dvd", "holders", "People on PHOENIX it identifies or whose material it uses", pcPool(p), [], { help: "Each is asked to approve. You consent for yourself by declaring it." }) + `<div class="f2">${fi("dvd", "extName", "Rights-holder outside PHOENIX (optional)", { ph: "e.g. Ward 7 residents’ association" })}${fi("dvd", "extHow", "How their written consent was obtained", { ph: "e.g. signed consent forms, 2 Oct" })}</div>` : ""}
  ${fi("dvd", "fin", "Does it hold financial or confidential organisational data?", { type: "select", req: true, ph: "Select", ch: "dvdCh", opts: [["yes", "Yes"], ["no", "No"]] })}
  ${fv("dvd", "fin") === "yes" ? banner("warn", "Only a redacted version is released", "Upload a redacted version of this file (Upload new version → mark it Redacted). The unredacted versions are never released.") : ""}
  <div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">${d.pub ? ic("globe", 14) + "Declare and share with " + h(d.pub === "yes" ? "Project" : d.pub) : "Save declaration"}</button></div></form>`);
};
A.dvdCh = (d, el) => {
  snapForms();
  UI.form.dvd = { ...(UI.form.dvd || {}), [el.name]: el.value };
  render();
};
F.dvd = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  if (!x || !docCanVis(p, x) || x.ev) return deny("only the person who shared a file, or a project manager, declares it");
  const holders = [...new Set([].concat(d.holders || []))].filter((pid) => pid && pid !== myId());
  const ident = d.ident === "yes";
  const ext = ident && (d.extName || "").trim() ? { name: d.extName.trim(), how: (d.extHow || "").trim() } : null;
  const rules = { ident: [["req", "Answer this question."]], fin: [["req", "Answer this question."]] };
  if (ident) rules.holders = [["fn", { f: () => holders.length > 0 || !!ext, m: "Choose the people it identifies, or record a rights-holder outside PHOENIX." }]];
  if (ident && ext) rules.extHow = [["req", "Say how their written consent was obtained."]];
  if (!validate("dvd", d, rules)) return render();
  const was = pcOf(x);
  const old = was ? Object.fromEntries(was.holders.map((y) => [y.pid, y])) : {};
  // people already asked keep their answer; new people are asked
  x.h.pubCtl = {
    ident,
    holders: ident ? holders.map((pid) => old[pid] || { pid, status: PC_ST.wait, at: null }) : [],
    ext,
    fin: d.fin === "yes",
    redVer: d.fin === "yes" ? (was && was.redVer) || null : null,
    by: myId(),
    at: now(),
  };
  if (d.pub) Object.assign(x.h, docAudVals(d.pub === "yes" ? "Project" : d.pub)); // JF-64: the audience chosen
  x.h.pubCtl.holders.filter((y) => y.status === PC_ST.wait && !old[y.pid]).forEach((y) => notify(y.pid, me().name + " asks your consent to publish “" + x.n + "” from “" + p.title + "”.", "fileconsent", {}));
  audit("Publication declaration", d.k, x.n + " · " + pcLine(x.h.pubCtl).replace(/<[^>]+>/g, "") + (d.pub ? " · made Public" : ""));
  UI.modal = null;
  clearF("dvd");
  mselReset("dvd", "holders");
  toast((d.pub ? "“" + x.n + "” is shared with " + (x.h.docAud || "Project") + ". " : "Declaration saved. ") + (pcBlock(x) ? "It enters a release once: " + pcBlock(x).toLowerCase() + " is resolved." : "It can be part of a release."));
  ok();
};
// Consent requests addressed to me, across the projects of my programmes.
const pcMine = () =>
  S.projects.flatMap((p) =>
    docIndex(p)
      .filter((d) => pcOf(d) && pcOf(d).holders.some((y) => y.pid === myId()))
      .map((d) => ({ p, d, y: pcOf(d).holders.find((y) => y.pid === myId()) })),
  );
route("fileconsent", "any", () => {
  const list = pcMine();
  const row = ({ p, d, y }) =>
    lrow(
      docIcon(d.n),
      `<b>${h(d.n)}</b>`,
      [h(p.title), "Declared by " + nm(pcOf(d).by), pcOf(d).fin ? "only a redacted version can be released" : "", y.at ? h(y.status) + " " + fmt(y.at) : ""].filter(Boolean).join(" · "),
      `<span class="row wrap" style="gap:6px">${pill(y.status)}${y.status === PC_ST.wait || y.status === PC_ST.no || y.status === PC_ST.wd ? B("Approve", "pcDecide", { id: p.id, k: d.key, v: "ok" }, "btn-p btn-sm") : ""}${y.status === PC_ST.wait ? B("Decline", "pcDecide", { id: p.id, k: d.key, v: "no" }) : ""}${y.status === PC_ST.ok ? CB("Withdraw consent", "pcDecide", { id: p.id, k: d.key, v: "wd" }, "Withdraw your consent to publish “" + d.n + "”? If it is already public it is taken off the public page straight away; the record of your earlier consent stays.", "btn-s btn-sm", "Withdraw") : ""}</span>`,
    );
  return (
    head("Publication consent", "Files in project releases that identify you or use your material. A team vote cannot publish them without your consent.") +
    card("Your consent requests", list.length + "", list.map(row).join("") || '<p class="cap">No one has asked for your consent.</p>', "", "rec-list")
  );
});
A.pcDecide = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  const y = x && pcOf(x) && pcOf(x).holders.find((z) => z.pid === myId());
  if (!y || !PC_ST[d.v]) return deny("only the person asked decides on their consent");
  const live = typeof pubDocs === "function" && pubDocs(p).some((z) => z.key === x.key);
  Object.assign(y, { status: PC_ST[d.v], at: now() });
  (y.log = y.log || []).push({ status: y.status, at: y.at });
  const pulled = live && pcPulled(x);
  if (pulled) p.history.push({ at: now(), by: myId(), t: "“" + x.n + "” taken off the public page: " + me().name + " " + y.status.toLowerCase() + " consent" });
  [pcOf(x).by, p.owner].filter((pid, i, a) => pid && pid !== myId() && a.indexOf(pid) === i).forEach((pid) => notify(pid, me().name + " " + y.status.toLowerCase() + " consent to publish “" + x.n + "”" + (pulled ? "; it was taken off the public page" : "") + ".", "documents", { id: p.id, f: x.f }));
  audit("Publication consent " + y.status.toLowerCase(), d.k, x.n + " · " + p.title + (pulled ? " · removed from public display" : ""));
  UI.modal = null;
  toast(y.status === PC_ST.ok ? "Consent given." : pulled ? "Recorded. The file is no longer shown publicly." : "Recorded.");
  ok();
};

// ---------- JF-53: versions and references ----------
// The rows, in this project, that resolve to one stored file and that the viewer can open.
const docPlaces = (p, fid) => docList(p).filter((d) => d.fid === fid);
// Replace with a new version: the person who first shared the file or a project manager, while its space is active.
// Evidence keeps its own review process, so its file is not replaced from Documents.
const docCanReplace = (p, d) => {
  const fl = d && fileGet(d.fid);
  return !!fl && !d.ev && docSees(p, d) && !!d.sp && d.sp.state === "Active" && (fl.by === myId() || docMgr(p));
};
// File by reference: any file but evidence and Rope Team content (which stays in its Rope Team). Sharing it into
// another folder is a disclosure, so a Private file is filed elsewhere only by the person who shared it or a manager.
const docCanRef = (p, d) => {
  const fl = d && fileGet(d.fid);
  return !!fl && !d.ev && d.f !== "rope" && docSees(p, d) && (docVisOf(d) === "Public" || fl.by === myId() || docMgr(p));
};
// Folders this person may add to (the space folder, or a milestone, task or decision of an Action Room) that do not
// hold this file yet. Value: "f|space|sub|item".
function docRefTargets(p, fid) {
  const out = [];
  const has = (list) => (list || []).some((y) => y.fid === fid);
  [["circle", docSpaces(p).circles], ["rope", docSpaces(p).ropes.filter(ropeExists)], ["room", docSpaces(p).rooms]].forEach(([f, xs]) =>
    xs.filter((x) => docUpOk(f, x)).forEach((x) => {
      const lab = docFolder(f)[1] + (xs.length > 1 ? " · " + x.name : "");
      if (!has(x.docs)) out.push([[f, x.id, "", ""].join("|"), lab]);
      if (f !== "room") return;
      (x.milestones || []).forEach((m) => !has(m.files) && out.push([[f, x.id, "ms", m.id].join("|"), lab + " / Milestones / " + m.t]));
      (x.tasks || []).forEach((k) => !has(k.files) && out.push([[f, x.id, "tk", k.id].join("|"), lab + " / Tasks / " + taskKey(x, k) + " " + k.t]));
      (x.decisions || []).forEach((k) => !has(k.files) && out.push([[f, x.id, "dc", k.id].join("|"), lab + " / Decisions / " + k.t]));
    }),
  );
  return out;
}
function docFileMenu(p, d) {
  if (!d.fid) return "";
  return (
    B(ic("clock", 16) + menuT("Versions and places", "One file ID, its versions and where it is filed"), "docHist", { id: p.id, k: d.key }, "menu-i", 'role="menuitem"') +
    (docCanReplace(p, d) ? B(ic("upload", 16) + menuT("Upload a new version", "Every folder that has this file shows it"), "docVer", { id: p.id, k: d.key }, "menu-i", 'role="menuitem"') : "") +
    (docCanRef(p, d) && docRefTargets(p, d.fid).length ? B(ic("link", 16) + menuT("Also file in…", "The same file, not a copy"), "docRef", { id: p.id, k: d.key }, "menu-i", 'role="menuitem"') : "")
  );
}
A.docHist = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  const fl = x && fileGet(x.fid);
  if (!fl) return;
  UI.dvMenu = null;
  modal(
    h(fl.n),
    () =>
      `<div class="col" style="gap:12px">${dl([
        ["File ID", `<code class="adm-mono">${h(fl.id)}</code>`],
        ["Current version", "v" + fl.ver + " · " + docSize(fl.mb)],
        ["Project", h(p.title)],
      ])}<h3 class="h3">Versions</h3>${table(
        ["Version", "Name", "Size", "By", "When", "Note", ""],
        fl.versions
          .slice()
          .reverse()
          .map((v) => [
            "v" + v.ver + (v.ver === fl.ver ? " " + pill("Current", "p-teal") : ""),
            h(v.n),
            docSize(v.mb),
            v.by ? nm(v.by) : "—",
            v.at ? fmt(v.at) : "—",
            h(v.note || ""),
            B(ic("download", 14) + "Download", "docDl", { id: p.id, k: x.key, v: v.ver }, "btn-s btn-sm"),
          ]),
      )}<h3 class="h3">Filed in</h3><ul class="col" style="gap:4px;margin:0;padding-left:18px">${docPlaces(p, fl.id)
        .map((r) => `<li>${h(docPath(p, r).join(" / "))} ${docVisPill(docVisOf(r), docAudOf(r))}${r.h && r.h.ref ? ' <span class="cap">by reference</span>' : ""}</li>`)
        .join("")}</ul><p class="cap">Every place shows the same file and its current version. Each keeps its own visibility, so you see only the places you can open.</p><div class="actions">${B("Close", "closeM")}</div></div>`,
    true,
  );
};
A.docVer = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  UI.dvMenu = null;
  clearF("docnv");
  modal("Upload a new version", () => {
    const fl = fileGet(x.fid);
    const n = docPlaces(p, fl.id).length;
    return `<form data-f="docNv" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="k" value="${h(x.key)}">${banner("info", h(fl.n) + " · v" + fl.ver, "The new file becomes v" + (fl.ver + 1) + " of the same file. " + (n > 1 ? "It is filed in " + n + " places you can open, and every place that has it" : "Every place that has it") + " shows the new version. Earlier versions stay in its history.")}
  <div class="field"><label class="lbl" for="docnv_f">File <span class="req">*</span></label><input id="docnv_f" type="file" name="file" accept="${uploadAccept()}" class="input${fe("docnv", "file") ? " err" : ""}" style="padding:8px">${fe("docnv", "file") ? `<span class="emsg" role="alert">${ic("alert", 14)}${fe("docnv", "file")}</span>` : ""}<span class="help">${uploadRuleText()}.</span></div>
  ${fi("docnv", "note", "What changed", { req: true, max: 200, ph: "e.g. Added the October scores" })}
  ${pcOf(x) && pcOf(x).fin ? fi("docnv", "red", "This version is the redacted one: financial and confidential details are removed. Only this version will be released.", { type: "checkbox" }) : ""}
  <div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">${ic("upload", 14)}Save as v${fl.ver + 1}</button></div></form>`;
  });
};
F.docNv = (d, form) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  const fl = fileGet(x.fid);
  const file = form && form.querySelector("input[type=file]")?.files?.[0];
  const okv = validate("docnv", d, { note: [["req", "Say what changed in this version."]] });
  // JF-52 rules apply to a new version like any upload
  const chk = file ? uploadCheck([file], { where: "New version of " + fl.n, ctx: p.ctx }) : null;
  if (!file) UI.err.docnv = { ...(UI.err.docnv || {}), file: "Choose the new file." };
  else if (!chk.pass) UI.err.docnv = { ...(UI.err.docnv || {}), file: chk.msg };
  if (!okv || !file || !chk.pass) {
    if (chk && chk.quarantined.length) {
      UI.modal = null;
      clearF("docnv");
      toast(chk.msg, "err");
      return ok();
    }
    return render();
  }
  const key = fl.id + "@" + (fl.ver + 1);
  const v = fileAddVersion(fl, { n: file.name, mb: +(file.size / 1048576).toFixed(2), note: d.note.trim(), blob: key });
  docTx("readwrite", (st) => st.put(file, key)).catch(() => {
    v.blob = null;
    toast("Saved, but this browser could not store the file contents. Downloads of this version will be placeholders.", "warn");
    ok();
  });
  // tell each space that holds it (once), and the people who filed it elsewhere
  const refs = fileRefs(fl.id);
  [...new Set(refs.map((r) => r.sp).filter(Boolean))].forEach((sp) => sysMsg(sp, me().name + " uploaded version " + v.ver + " of “" + v.n + "”: " + v.note));
  [...new Set(refs.map((r) => r.h.by).filter((pid) => pid && pid !== myId()))].forEach((pid) =>
    notify(pid, "New version v" + v.ver + " of “" + v.n + "” in " + p.title, "documents", { id: p.id, f: x.f }),
  );
  // JF-62: a version marked Redacted is the only one of a financial/confidential file that can be released
  if (pcOf(x) && pcOf(x).fin && d.red === "yes") {
    Object.assign(x.h.pubCtl, { redVer: v.ver, redBy: myId(), redAt: now() });
    audit("Redacted version marked", fl.id, "v" + v.ver + " · " + v.n + " is the version released");
  }
  audit("Document version added", fl.id, "v" + v.ver + " · " + v.n + " · " + v.note + " · shown in " + refs.length + " place" + (refs.length === 1 ? "" : "s"));
  UI.modal = null;
  clearF("docnv");
  toast("Saved as version " + v.ver + ". Every place that has this file now shows it.");
  ok();
};
A.docRef = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  UI.dvMenu = null;
  clearF("docrf");
  UI.form.docrf = { vis: "Private" };
  modal("Also file in…", () => {
    const fl = fileGet(x.fid);
    const pubOk = docVisOf(x) === "Public" || docMgr(p);
    return `<form data-f="docRf" class="col" style="gap:14px" novalidate><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="k" value="${h(x.key)}">${banner("info", "The same file, not a copy", h(fl.n) + " (v" + fl.ver + ", file " + h(fl.id) + ") is filed in another folder by reference. A new version shows in every folder that has it.")}
  ${fi("docrf", "to", "Folder", { type: "select", req: true, ph: "Choose a folder", opts: docRefTargets(p, fl.id) })}
  ${fi("docrf", "vis", "Visibility here", { type: "select", opts: pubOk ? DOC_AUD_OPTS : [DOC_AUD_OPTS[0]], help: pubOk ? "Each place keeps its own visibility." : "This file is Private where it is now, so it can be filed elsewhere only as Private." })}
  <div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit">${ic("link", 14)}File here</button></div></form>`;
  });
};
F.docRf = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  const fl = fileGet(x.fid);
  const tgt = docRefTargets(p, fl.id).find(([v]) => v === d.to);
  if (!validate("docrf", d, { to: [["req", "Choose a folder."]] }) || !tgt) {
    if (!tgt && d.to) UI.err.docrf = { to: "Choose one of the listed folders." };
    return render();
  }
  const [f, sid, s, it] = d.to.split("|");
  const t = docUpTarget({ f, x: sid, s, it });
  const vis = f === "rope" || !(docVisOf(x) === "Public" || docMgr(p)) ? "Private" : DOC_VIS.includes(d.vis) ? d.vis : "Private";
  t.list.push({ id: uid("dc"), fid: fl.id, n: fl.n, mb: fl.mb, by: myId(), at: now(), ...docAudVals(vis), ref: { from: x.key, by: myId() } });
  sysMsg(t.x, me().name + " filed “" + fl.n + "” (v" + fl.ver + ") here by reference" + (t.o ? " — " + ({ ms: "milestone", tk: "task", dc: "decision" }[s]) + " “" + t.o.t + "”" : ""));
  audit("Document filed by reference", fl.id, fl.n + " v" + fl.ver + " → " + tgt[1] + " · " + vis);
  UI.modal = null;
  clearF("docrf");
  toast("Filed in " + tgt[1] + ". It is the same file: a new version will show in both places.");
  ok();
};

// ---- share links
// A Public file gets a link to it. The link grants nothing by itself: the person signs in and must still be able to
// see the file under its normal rules. A missing, Private or hidden file gives the same "not available" answer.
// JF-52: a link also expires after the programme's set number of hours (to the minute), and access is checked
// again when it is opened and on every download. A link without an expiry is treated as expired.
const docLinkExp = (p) => Math.floor((Date.now() + linkHours(p.ctx) * 3600e3) / 60000) * 60000;
const docShareUrl = (p, d) =>
  location.href.split("#")[0] +
  "#doc?p=" +
  encodeURIComponent(p.id) +
  "&k=" +
  encodeURIComponent(d.key) +
  "&exp=" +
  docLinkExp(p);
const docShareable = (p, d) =>
  !!p &&
  !!d &&
  !d.lock &&
  docCanOpen(p) &&
  docVisOf(d) === "Public" &&
  docSees(p, d);
const docShareBtn = (p, d) =>
  docShareable(p, d)
    ? B(
        ic("link", 14) + '<span class="hide-sm">Share link</span>',
        "docShare",
        { id: p.id, k: d.key },
        "btn-s btn-sm",
        'aria-label="Share link to ' + h(d.n) + '"',
      )
    : "";
// Circle and Rope Team Documents tabs list their own upload records; find that record's row in its project.
function docShareBtnFor(rec) {
  for (const p of S.projects || []) {
    const d = docIndex(p).find((x) => x.h === rec);
    if (d) return docShareBtn(p, d);
  }
  return "";
}
const docShareWho = (p, d) =>
  d.f === "rope"
    ? "Members of this Rope Team"
    : docAudOf(d) === "Organization" // JF-64: the file's own audience decides, not the project's publication
      ? "Everyone in " + ctxName(p.ctx) + " who can open Documents (Organization)"
      : "The project team (Project)";
A.docShare = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  if (!docShareable(p, x))
    return toast("Only Public files can be shared by link.", "warn");
  modal(
    "Share link",
    `<div class="col" style="gap:12px"><p>Anyone with this link who can see “${h(x.n)}” can open and download it after signing in.</p>
    ${dl([["Can open it", h(docShareWho(p, x))], ["Visibility", docVisPill("Public")]])}
    <div class="adm-link"><code class="adm-mono">${h(docShareUrl(p, x))}</code></div>
    <span class="help">The link expires in ${linkHours(p.ctx)} hour${linkHours(p.ctx) === 1 ? "" : "s"} (${h(new Date(docLinkExp(p)).toLocaleString())}). Access is checked again when it is opened and on every download, so if the file is made Private the link stops working at once.</span>
    <div class="actions">${B("Close", "closeM")}${B(ic("link", 14) + "Copy link", "docCopyLink", { id: p.id, k: x.key }, "btn-p")}</div></div>`,
  );
};
A.docCopyLink = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  if (!docShareable(p, x)) return;
  const u = docShareUrl(p, x);
  try {
    navigator.clipboard.writeText(u).then(
      () => {
        audit("Document share link copied", d.k, x.n);
        save();
        toast("Link copied.");
      },
      () => toast("Copy did not work. Select the link and copy it.", "warn"),
    );
  } catch (e) {
    toast("Copy did not work. Select the link and copy it.", "warn");
  }
};
// Opens a #doc?p=…&k=… link once signed in (called from boot and after sign-in).
function docLinkOpen() {
  const m = /^#doc\?(.*)$/.exec(location.hash);
  if (!m || !S.session) return;
  history.replaceState(null, "", location.href.split("#")[0]);
  const q = new URLSearchParams(m[1]);
  const exp = +q.get("exp") || 0;
  if (exp < Date.now()) {
    audit("Share link refused", q.get("k") || "—", exp ? "Link expired " + new Date(exp).toISOString() : "Link has no expiry", "denied");
    save();
    return toast("This link has expired. Ask the person who shared it for a new link.", "warn");
  }
  const p = byId("projects", q.get("p") || "");
  const x = p && docFind(p, q.get("k") || "");
  if (!docShareable(p, x))
    return toast("This link is not available to you.", "warn");
  go("documents", { id: p.id, f: x.f });
  modal(
    h(x.n),
    `<div class="col" style="gap:12px">${dl([
      ["Project", h(p.title)],
      ["Where", h(docPath(p, x).join(" / "))],
      ["Shared by", nm(x.by)],
      ["Size", docSize(x.mb)],
      ["Visibility", docVisPill("Public")],
    ])}<div class="actions">${B("Close", "closeM")}${B(ic("download", 14) + "Download", "docDl", { id: p.id, k: x.key }, "btn-p")}</div></div>`,
  );
}

// ---- downloads
A.docDl = (d) => {
  const p = byId("projects", d.id);
  const x = docFind(p, d.k);
  if (!x) return;
  docBlob(p, x, d.v).then(([b, n]) => {
    docSave(b, n);
    audit("Document downloaded", d.k, x.n + (x.fid ? " · file " + x.fid + " v" + (+d.v || x.ver) : "") + " · access checked at download");
    save();
    toast(
      "Downloaded " + x.n + (n !== x.n ? " (prototype placeholder)" : "") + ".",
    );
    render();
  });
};
A.docZip = (d) => {
  const p = byId("projects", d.id);
  if (!docPublic(p).length)
    return toast("This project has no Public files yet.", "warn");
  A.expOpen({ k: "docs", id: p.id }); // JF-63: preview, reason and access check before the ZIP is generated
};
// ---------- JF-63 (CAP-15 / CAP-20; extends BF-22): export preview, manifest and access-checked generation ----------
// Applies to the project-files ZIPs (Documents: the team's Public files; Public Projects: the released version) and
// to the Repository record export.
// 1. Preview: what is included (object ID, version, provenance), what is left out and why, which fields are left
//    out, and a required reason. Files the exporter may not open are only counted, never named.
// 2. Generation: access and authorisation are checked again at that moment and the set is rebuilt; if it changed
//    since the preview, the preview is shown again instead of exporting.
// 3. Manifest: MANIFEST.txt and MANIFEST.xlsx in the ZIP: export ID, scope, audience, release and version,
//    exporter, role, programme, time and reason, then one row per object (included or left out, and why).
// 4. Log: audited with the export ID, who, role, programme, when, why and the counts.
// The file is generated in the browser after the access check; expiring download links are a production backend item.
const EXP_KIND = { docs: "Project documents — files shared with the Project or Organization", pub: "Public Projects — released version", rec: "Repository record" };
const EXP_ACCESS = "Access and authorisation checked when the export was generated. Expiring download links are a production item.";
const expSpace = (id) => byId("circles", id) || byId("rooms", id) || byId("ropes", id);
// Builds what an export would contain, for the person asking, now. { deny } when they may not export it.
function expBuild(k, id) {
  if (k === "docs") {
    const p = byId("projects", id);
    if (!docCanOpen(p)) return { deny: "only people who can open this project export its Public files" };
    const all = docIndex(p).filter((d) => docVisOf(d) === "Public" || (d.h && d.h.docVis === "Public"));
    const seen = all.filter((d) => docSees(p, d));
    const rows = seen.map((d) => ({
      inc: !d.lock,
      why: d.lock || "",
      obj: d.fid ? "File " + d.fid : d.key,
      name: d.n,
      ver: "v" + (d.ver || 1),
      prov: ["audience: " + docAudOf(d), d.src, "shared by " + P(d.by).name, d.at ? fmt(d.at) : "", d.ev ? "evidence rules apply" : "release readiness: " + (pcBlock(d) || "ready")].filter(Boolean).join(" · "),
      folder: docPath(p, d).join(" / "),
      mb: d.mb,
      x: d,
    }));
    return {
      p,
      k,
      title: p.title,
      obj: "Project " + p.id,
      aud: "Per file: Project (the project team) or Organization (the programme's Documents users)",
      rel: "Current versions (not a release)",
      rows,
      hidden: all.length - seen.length,
      fields: {
        inc: ["Object ID", "Name", "Version", "Audience", "Folder", "Source", "Sharer", "Date", "Size", "Release readiness"],
        exc: [["Files you cannot open", "not named; only their number is shown"]],
      },
    };
  }
  if (k === "pub") {
    const p = byId("projects", id);
    if (!pubPublished(p)) return { deny: "this project is not public" };
    const rel = pubRel(p);
    const s = pubRelSnap(p);
    const shown = new Map(pubDocs(p).map((d) => [d.key, d]));
    const rows = s.files.map((f) => {
      const d = shown.get(f.key);
      return {
        inc: !!d,
        why: d ? "" : "No longer shown publicly: consent withdrawn, made Private or removed since the release",
        obj: "File " + (f.fid || f.key),
        name: f.n,
        ver: "v" + f.ver,
        prov: ["release " + rel.id + " (" + verLbl(rel) + ")", "shared by " + P(f.by).name, f.at ? fmt(f.at) : "", f.ctl && f.ctl.redacted ? "redacted version" : ""].filter(Boolean).join(" · "),
        folder: d ? docPath(p, d).join(" / ") : "",
        mb: f.mb,
        x: d,
      };
    });
    return {
      p,
      k,
      title: s.title,
      obj: "Project " + p.id,
      aud: rel.aud,
      rel: "Release " + rel.id + " · " + verLbl(rel) + " · purpose: " + rel.purpose,
      rows,
      hidden: 0,
      fields: {
        inc: ["Object ID", "Name", "Version (as released)", "Folder", "Release", "Sharer", "Date", "Size"],
        exc: [["Consent decisions and declarations of individual files", "team-only; the Release record lists the consent references"]],
      },
    };
  }
  if (k === "rec") {
    const x = byId("records", id);
    if (!x || !repoSees(x)) return { deny: "only people who can see this record export it" };
    const full = x.owner === myId() || role() === "A";
    const noConsent = /missing/i.test(x.consent || "");
    const contentOk = !noConsent && (x.sens !== "High" || full);
    // a linked space is named only to its members; a linked project only to people who can open it
    const linked = x.linked.filter((l) => {
      const pr = byId("projects", l);
      if (pr) return role() === "A" || pr.owner === myId() || docCanOpen(pr);
      const o = expSpace(l);
      return o && (memberOf(o) || role() === "A");
    });
    const hiddenLinks = x.linked.length - linked.length;
    const fields = [
      ["Record ID", x.id],
      ["Title", x.title],
      ["Type", x.kind],
      ["Date", x.date],
      ["Owner", P(x.owner).name],
      ["Linked to", linked.map(cName).join(", ") || "—"],
      ["Sensitivity", x.sens],
      ["Visibility", x.vis],
      ["Consent", x.consent],
      ["Retention", x.retention],
      ["Review", x.review],
      ["State", x.state],
      ["Version", "v" + (x.ver || 1)],
      ["Version history", (x.versions || [{ ver: 1, note: "Original" }]).map((v) => "v" + v.ver + " " + v.note).join("; ")],
      ["Tags", x.tags || ""],
      ["Size", docSize(x.sizeMB)],
    ];
    const exc = [];
    if (hiddenLinks) exc.push(["Linked spaces you are not a member of", hiddenLinks + " not named"]);
    if (!contentOk) exc.push(["Record content", noConsent ? "recording consent is missing for at least one participant, so broader sharing is blocked" : "high-sensitivity content is exported only by its owner or an Organization Admin"]);
    return {
      x,
      k,
      title: x.title,
      obj: "Record " + x.id,
      aud: "You (" + roleName(roleId()) + ")",
      rel: "Record version v" + (x.ver || 1),
      rows: [
        { inc: true, why: "", obj: "Record " + x.id, name: "Metadata (authorised fields)", ver: "v" + (x.ver || 1), prov: [x.kind, "owner " + P(x.owner).name, fmt(x.date)].join(" · "), folder: "", mb: null, meta: true },
        { inc: contentOk, why: contentOk ? "" : exc[exc.length - 1][1], obj: "Record " + x.id, name: "Record content", ver: "v" + (x.ver || 1), prov: x.kind, folder: "", mb: x.sizeMB, content: true },
      ],
      recFields: fields,
      hidden: 0,
      fields: { inc: fields.map((f) => f[0]), exc },
    };
  }
  return { deny: "unknown export" };
}
// What would be exported, as one string, to detect a change between preview and generation.
const expSig = (b) => JSON.stringify([b.rows.map((r) => [r.obj, r.ver, r.inc]), b.hidden, b.fields.exc.map((f) => f[0])]);
A.expOpen = (d) => {
  const b = expBuild(d.k, d.id);
  if (b.deny) return deny(b.deny);
  clearF("expx");
  if (d.why) UI.form.expx = { why: d.why };
  const inc = b.rows.filter((r) => r.inc);
  const exc = b.rows.filter((r) => !r.inc);
  UI.dvMenu = null;
  modal(
    "Export preview",
    () =>
      `<form data-f="expx" class="col" style="gap:14px" novalidate><input type="hidden" name="k" value="${h(d.k)}"><input type="hidden" name="id" value="${h(d.id)}"><input type="hidden" name="sig" value="${h(expSig(b))}">${d.changed ? banner("warn", "What would be exported changed since the preview", "Access or content changed. Review the list again before exporting.") : ""}${dl([
        ["Export", h(EXP_KIND[d.k])],
        ["Object", h(b.obj) + " · " + h(b.title)],
        ["Version", h(b.rel)],
        ["Audience", h(b.aud)],
      ])}<div class="field"><span class="lbl">Included (${inc.length})</span>${inc.length ? `<div class="exp-tbl" role="table"><div class="exp-r exp-h" role="row"><span role="columnheader">Object</span><span role="columnheader">Name</span><span role="columnheader">Version</span><span role="columnheader">Provenance</span></div>${inc.map((r) => `<div class="exp-r" role="row"><span role="cell">${h(r.obj)}</span><span role="cell"><b>${h(r.name)}</b>${r.folder ? `<span class="cap"> · ${h(r.folder)}</span>` : ""}</span><span role="cell">${h(r.ver)}</span><span role="cell" class="cap">${h(r.prov)}</span></div>`).join("")}</div>` : '<p class="cap">Nothing can be exported.</p>'}</div>${exc.length || b.hidden ? `<div class="field"><span class="lbl">Left out (${exc.length + b.hidden})</span><ul class="pub-cons">${exc.map((r) => `<li><b>${h(r.name)}</b> (${h(r.obj)}): ${h(r.why)}</li>`).join("")}${b.hidden ? `<li>${b.hidden} file${b.hidden === 1 ? "" : "s"} you cannot open (not named)</li>` : ""}</ul></div>` : ""}<div class="field"><span class="lbl">Fields</span><span class="cap">Included: ${b.fields.inc.map(h).join(", ")}.${b.fields.exc.length ? " Left out: " + b.fields.exc.map(([f, why]) => h(f) + " (" + h(why) + ")").join("; ") + "." : ""}</span></div>${fi("expx", "why", "Why are you exporting this?", { type: "textarea", rows: 2, max: 300, req: true, ph: "e.g. Sharing the public survey results with the ward council", help: "Recorded in the manifest and the audit log." })}<p class="cap">The ZIP holds the included items with MANIFEST.txt and MANIFEST.xlsx. ${EXP_ACCESS}</p><div class="actions">${B("Cancel", "closeM")}<button class="btn btn-p" type="submit" ${inc.length ? "" : "disabled"}>${ic("download", 14)}Generate export</button></div></form>`,
    true,
  );
};
F.expx = (d) => {
  if (!validate("expx", d, { why: [["req", "Say why you are exporting this."], ["min", 10]] })) return render();
  // the access check and the contents are worked out again at generation time
  const b = expBuild(d.k, d.id);
  if (b.deny) return deny(b.deny);
  if (expSig(b) !== d.sig) return A.expOpen({ k: d.k, id: d.id, why: d.why, changed: true });
  const why = d.why.trim();
  const exId = uid("ex");
  const t = now();
  const enc = new TextEncoder();
  const root = zipSafe(b.title);
  const used = new Set();
  const uniq = (path) => {
    let q = path;
    let i = 2;
    while (used.has(q.toLowerCase())) q = path.replace(/(\.[^./]+)?$/, (m) => " (" + i++ + ")" + m);
    used.add(q.toLowerCase());
    return q;
  };
  const inc = b.rows.filter((r) => r.inc);
  UI.modal = null;
  clearF("expx");
  toast("Preparing the export…");
  const parts = inc.map((r) => {
    if (b.k === "rec") {
      if (r.meta) return Promise.resolve({ r, path: root + "/record-metadata.txt", data: enc.encode(b.recFields.map(([k, v]) => k + ": " + v).join("\r\n")) });
      return Promise.resolve({ r, path: root + "/record-content.txt", data: enc.encode(["PHOENIX Repository — " + b.title, "The prototype keeps this record's metadata only; its content would be here.", "Size on record: " + docSize(b.x.sizeMB)].join("\r\n")) });
    }
    return docBlob(b.p, r.x, b.k === "pub" ? r.x.pinVer : undefined).then(([blob, n]) =>
      blob.arrayBuffer().then((buf) => ({ r, ph: n !== r.x.n, path: uniq([root, ...docPath(b.p, r.x).map(zipSafe), zipSafe(n)].join("/")), data: new Uint8Array(buf) })),
    );
  });
  Promise.all(parts)
    .then((files) => {
      const pathOf = new Map(files.map((f) => [f.r, f.path.slice(root.length + 1)]));
      const head_ = [
        ["Export ID", exId],
        ["Export", EXP_KIND[b.k]],
        ["Object", b.obj + " · " + b.title],
        ["Version", b.rel],
        ["Audience", b.aud],
        ["Exported by", me().name + " (" + roleName(roleId()) + ")"],
        ["Programme", ctxName(ctxId())],
        ["Generated", t],
        ["Reason", why],
        ["Access", EXP_ACCESS],
        ["Fields included", b.fields.inc.join(", ")],
        ["Fields left out", b.fields.exc.map(([f, w]) => f + " (" + w + ")").join("; ") || "None"],
      ];
      const cols = ["Status", "Object ID", "Name", "Version", "Provenance", "Path in ZIP", "Size", "Why left out"];
      const rows = [
        ...b.rows.map((r) => [r.inc ? "Included" : "Left out", r.obj, r.name, r.ver, r.prov, r.inc ? pathOf.get(r) || "" : "", docSize(r.mb), r.why]),
        ...(b.hidden ? [["Left out", "—", b.hidden + " file(s) you cannot open (not named)", "", "", "", "", "not authorised for you"]] : []),
      ];
      const txt = ["PHOENIX export manifest", ...head_.map(([k, v]) => k + ": " + v), "", cols.join(" | "), ...rows.map((r) => r.join(" | "))].join("\r\n");
      const sheets = [{ name: "Manifest", rows: [...head_, [], cols, ...rows] }];
      if (b.k === "rec") sheets.push({ name: "Record fields", rows: [["Field", "Value"], ...b.recFields] });
      return xlsxBlob(sheets)
        .arrayBuffer()
        .then((xl) => {
          const out = [...files.map((f) => ({ path: f.path, data: f.data })), { path: root + "/MANIFEST.txt", data: enc.encode(txt) }, { path: root + "/MANIFEST.xlsx", data: new Uint8Array(xl) }];
          docSave(zipBlob(out), root + " - export " + exId + ".zip");
          audit("Export generated", exId, [EXP_KIND[b.k], b.obj, b.rel, "by " + me().name + " (" + roleName(roleId()) + ", " + ctxName(ctxId()) + ")", "reason: " + why, inc.length + " included", b.rows.length - inc.length + b.hidden + " left out", "fields left out: " + (b.fields.exc.map((f) => f[0]).join(", ") || "none")].join(" · "));
          save();
          toast("Export " + exId + " generated: " + inc.length + " included, with its manifest.");
          render();
        });
    })
    .catch(() => toast("The export could not be prepared in this browser. Try again.", "err"));
};
// A minimal .xlsx (Office Open XML) workbook: one sheet per entry, text cells only. sheets: [{ name, rows: [[...]] }]
function xlsxBlob(sheets) {
  const enc = new TextEncoder();
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const col = (i) => {
    let s = "";
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = "http://schemas.openxmlformats.org";
  const sheet = (rows) => `${X}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(c)}</t></is></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const parts = [
    ["[Content_Types].xml", `${X}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${X}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${NS}/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s.rows)]),
  ];
  return zipBlob(parts.map(([path, x]) => ({ path, data: enc.encode(x) })));
}

// ---- data: project visibility, and the demo files for the seeded project (runs once, from migrate())
function docsMigrate() {
  S.projects.forEach((p) => {
    if (!p.docVis) p.docVis = p.id === "pr1" ? "Public" : "Private";
  });
  if (S.docsSeeded) return;
  S.docsSeeded = true;
  const r = (id) => byId("rooms", id);
  const put = (list, n, mb, by, at, vis) =>
    list &&
    !list.some((x) => x.n === n) &&
    list.push({ id: uid("dc"), n, mb, by, at, docVis: vis });
  const ci = byId("circles", "ci1");
  if (ci) {
    ci.docs = ci.docs || [];
    put(
      ci.docs,
      "Circle-working-agreement-v1.pdf",
      0.3,
      "p2",
      "2026-09-15T08:30",
      "Public",
    );
    put(
      ci.docs,
      "Priority-streets-shortlist.xlsx",
      0.1,
      "p10",
      "2026-10-01T18:00",
      "Private",
    );
    const m = (ci.chat || []).find((x) => x.id === "m102");
    if (m && m.att && typeof m.att === "object") m.att.docVis = "Public";
  }
  const rt = byId("ropes", "rt1");
  if (rt)
    put(
      (rt.docs = rt.docs || []),
      "GIS-approach-notes.docx",
      0.2,
      "p3",
      "2026-09-28T09:45",
      "Private",
    );
  const x = r("ar2");
  if (x) {
    put(
      (x.docs = x.docs || []),
      "Elm-Road-audit-method.pdf",
      0.4,
      "p10",
      "2026-09-08T10:00",
      "Public",
    );
    const ms = (x.milestones || []).find((m) => m.id === "ms21");
    if (ms) {
      put(
        (ms.files = ms.files || []),
        "Residents-meeting-agenda.pdf",
        0.1,
        "p10",
        "2026-10-03T09:00",
        "Public",
      );
      put(
        ms.files,
        "Residents-meeting-sign-in.pdf",
        0.2,
        "p10",
        "2026-10-05T19:30",
        "Private",
      );
    }
    const tk = (id) => (x.tasks || []).find((k) => k.id === id);
    if (tk("tk21"))
      put(
        (tk("tk21").files = tk("tk21").files || []),
        "Elm-Road-stop-photos.zip",
        18.4,
        "p1",
        "2026-09-18T15:40",
        "Private",
      );
    if (tk("tk22"))
      put(
        (tk("tk22").files = tk("tk22").files || []),
        "Shade-scores-12-stops.xlsx",
        0.1,
        "p1",
        "2026-09-29T10:50",
        "Public",
      );
    if (tk("tk23"))
      put(
        (tk("tk23").files = tk("tk23").files || []),
        "Residents-summary-draft.docx",
        0.3,
        "p10",
        "2026-10-02T14:55",
        "Public",
      );
  }
}
// JF-53: the sample shade scores (task tk22) are also filed by reference in the decision they support (dc21), so one
// file is shown in two folders with one ID and version.
function filesSeed() {
  if (S.jf53) return;
  S.jf53 = 1;
  filesEnsure();
  {
    const x = byId("rooms", "ar2");
    const k = x && (x.tasks || []).find((y) => y.id === "tk22");
    const src = k && (k.files || []).find((y) => y.n === "Shade-scores-12-stops.xlsx");
    const dc = x && (x.decisions || []).find((y) => y.id === "dc21");
    if (src && dc && !(dc.files || []).some((y) => y.fid === src.fid))
      (dc.files = dc.files || []).push({ id: uid("dc"), fid: src.fid, n: src.n, mb: src.mb, by: "p10", at: "2026-09-29T12:00", docVis: "Public", ref: { from: "td:ar2:tk22:" + src.id, by: "p10" } });
  }
}
// Files uploaded for a milestone or task, shown with it in its Action Room, and the way to its Documents folder.
function docFilesLine(x, files, o) {
  const p = roomProject(x);
  const open = p && docCanOpen(p);
  const list = (files || []).filter(
    (f) =>
      memberOf(x) ||
      role() === "A" ||
      (open && docVisOf({ h: f }) === "Public"),
  );
  if (!list.length && !open) return "";
  return `<div class="field doc-line"><span class="lbl">Files</span>${list.length ? `<span class="doc-line-l">${list.map((f) => `<span class="att">${ic(docIcon(f.n), 14)}${h(f.n)} ${docVisPill(docVisOf({ h: f }), docAudOf({ h: f }))}</span>`).join("")}</span>` : '<span class="cap">None uploaded yet</span>'}${open ? L(ic("folder", 14) + "Open folder in Documents", "documents", { id: p.id, f: "room", s: o.s, it: o.it }, "lnk doc-line-a") : ""}</div>`;
}

// ---- documents attached when a Circle, Rope Team or Action Room is created. They are stored on the new room, so
// they appear in the project's Documents folder for that room and stay with the project wherever it moves.
function docCreateField(f, kind) {
  const e = fe(f, "docs");
  const rope = kind === "ropes";
  return `<fieldset class="np-fs col doc-create"><legend class="lbl">Project documents <span class="req">*</span></legend><div class="field"><label class="lbl" for="${f}_docs">Files</label><input id="${f}_docs" type="file" name="docs" accept="${uploadAccept()}" class="input${e ? " err" : ""}" multiple aria-invalid="${!!e}" aria-describedby="${f}_docs_h">${e ? `<span class="emsg" role="alert">${ic("alert", 14)}${e}</span>` : ""}<span class="help" id="${f}_docs_h">At least one document that defines the work — a brief, charter, requirements or plan. ${uploadRuleText()}. If the form shows an error, choose the files again.</span></div>${
    rope
      ? `<div class="field"><span class="lbl">Visibility</span><span>${docVisPill("Private")}</span><span class="help">${DOC_ROPE_LOCK}</span></div>`
      : fi(f, "docVis", "Visibility", {
          type: "select",
          opts: [
            ["Private", "Space — the people of this room"],
            ["Project", "Project — the project team"],
            ["Organization", "Organization — everyone in the programme who can open Documents"],
          ],
          help: "You can change each file later in Documents.",
        })
  }</fieldset>`;
}
// The chosen files, or null with the error shown on the field.
function docTake(f, form) {
  const files = [...(form?.querySelector('input[name="docs"]')?.files || [])];
  // JF-52: approved types, the programme's size limit and the malware scan
  const chk = files.length ? uploadCheck(files, { where: "Documents for a new space" }) : null;
  const err = !files.length ? "Upload at least one document." : chk.pass ? "" : chk.msg;
  if (!err) return files;
  UI.err[f] = { ...(UI.err[f] || {}), docs: err };
  return null;
}
// Adds the records to a room's document list and keeps the file contents in this browser for download.
function docAttach(list, files, vis, pid) {
  const v = DOC_VIS.includes(vis) ? vis : "Private";
  const recs = files.map((x) => ({
    id: uid("dc"),
    n: x.name,
    mb: +(x.size / 1048576).toFixed(2),
    by: myId(),
    at: now(),
    ...docAudVals(v),
    blob: true,
    ...(pid ? { project: pid } : {}),
  }));
  recs.forEach((r) => list.push(r));
  docTx("readwrite", (st) =>
    recs.forEach((r, i) => st.put(files[i], r.id)),
  ).catch(() => {
    recs.forEach((r) => (r.blob = false));
    save();
  });
  return recs;
}
