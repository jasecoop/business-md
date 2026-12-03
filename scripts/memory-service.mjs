import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  readdirSync,
  openSync,
  closeSync,
  fsyncSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import {
  createHash,
  randomUUID,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { userInfo } from "node:os";
import { parseDocument } from "yaml";
import { workspaceLayout } from "./workspace-layout.mjs";
import { folderMemory, memoryDocumentPath, memoryDocumentPaths } from "./memory-storage.mjs";
import { rebaseMarkdownLinks } from "./markdown-paths.mjs";

import {
  memoryFolders,
  validMemoryFolder,
} from "../src/features/memory/memory-folders.mjs";
export { memoryFolders };
const hash = (value) => createHash("sha256").update(value).digest("hex");
const now = () => new Date().toISOString();
export function memoryError(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
const text = (value, label, max = 2_000_000) => {
  if (typeof value !== "string" || value.length > max)
    memoryError(`Invalid ${label}.`);
  return value;
};
const title = (value) => {
  const v = text(value, "title", 300).trim();
  if (!v) memoryError("Enter a document title.");
  return v;
};
const identifier = (value) => {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(value))
    memoryError("Invalid document identifier.");
  return value;
};
export function safeMemoryPath(root, relative = "") {
  root = resolve(root);
  const path = resolve(root, relative);
  if (path !== root && !path.startsWith(root + sep))
    memoryError("Path outside memory store.", 403);
  let current = path;
  while (true) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink())
      memoryError("Memory symlinks are not allowed.", 403);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path;
}
function atomic(root, relative, raw) {
  const file = safeMemoryPath(root, relative);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = safeMemoryPath(root, relative + "." + randomUUID() + ".tmp");
  let fd;
  try {
    fd = openSync(tmp, "wx", 0o600);
    writeFileSync(fd, raw);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(tmp, file);
  } finally {
    if (fd !== undefined) closeSync(fd);
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
function json(root, relative, fallback) {
  const file = safeMemoryPath(root, relative);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
}
function locked(root, fn) {
  const dir = safeMemoryPath(root, ".write-lock");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  try {
    mkdirSync(dir, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = json(root, ".write-lock/owner.json", null)?.pid;
    let stale = false;
    if (Number.isInteger(pid)) {
      try {
        process.kill(pid, 0);
      } catch (error) {
        stale = error.code === "ESRCH";
      }
    }
    if (!stale) memoryError("Memory is being updated. Retry shortly.", 409);
    rmSync(dir, { recursive: true });
    mkdirSync(dir, { mode: 0o700 });
  }
  writeFileSync(join(dir, "owner.json"), JSON.stringify({ pid: process.pid }), {
    mode: 0o600,
  });
  try {
    return fn();
  } finally {
    rmSync(dir, { recursive: true });
  }
}
export function splitMemoryMarkdown(raw) {
  text(raw, "Markdown", 12_000_000);
  const frontmatter =
    raw.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0] ?? "";
  const rest = raw.slice(frontmatter.length),
    boundary = rest.search(/\r?\n--- timeline ---(?:\r?\n|$)/);
  return {
    frontmatter,
    body: boundary < 0 ? rest : rest.slice(0, boundary),
    protectedTail: boundary < 0 ? "" : rest.slice(boundary),
  };
}
function yamlHeader(frontmatter) {
  const doc = parseDocument(
    frontmatter
      ? frontmatter.replace(/^---\r?\n/, "").replace(/\r?\n---(?:\r?\n|$)$/, "")
      : "{}",
  );
  if (
    doc.errors.length ||
    (doc.toJSON() !== null &&
      (typeof doc.toJSON() !== "object" || Array.isArray(doc.toJSON())))
  )
    memoryError(
      "Metadata must be a YAML mapping. The original file is preserved.",
    );
  return doc;
}
export function createMemoryService({
  companyRoot,
  privateRoot = resolve(import.meta.dirname, "../.local-memory"),
  owner = String(userInfo().uid),
  actor = userInfo().username,
} = {}) {
  const privateBase = safeMemoryPath(privateRoot, `users/${identifier(owner)}`);
  const ownerRoot = safeMemoryPath(privateBase, "personal");
  const rootFor = (company, scope) => {
    const root = companyRoot(company);
    if (!["company", "personal"].includes(scope))
      memoryError("Choose a memory scope.");
    return scope === "personal"
      ? ownerRoot
      : safeMemoryPath(root, workspaceLayout(root).version === 2 ? "memory" : "memory/company");
  };
  const draftDir = (company, scope) =>
    `drafts/${scope === "personal" ? "personal" : identifier(company)}`;
  function readRecord(company, scope, id, knownPath) {
    const root = rootFor(company, scope),
      path = knownPath ?? memoryDocumentPaths(root).get(identifier(id)),
      file = path ? safeMemoryPath(root, path) : null;
    if (!file || !existsSync(file))
      memoryError("Document unavailable in this memory scope.", 404);
    const raw = readFileSync(file, "utf8"),
      parts = splitMemoryMarkdown(raw),
      yaml = yamlHeader(parts.frontmatter),
      data = yaml.toJSON(),
      meta = data?.control_station;
    if (meta?.schema !== 1 || meta.id !== id || meta.scope !== scope)
      memoryError("Invalid memory document metadata.");
    const revision = hash(
      JSON.stringify({
        ...data,
        control_station: { ...meta, proposals: undefined },
      }) +
        parts.body +
        parts.protectedTail,
    );
    return {
      root,
      path,
      yaml,
      meta,
      parts,
      doc: {
        id,
        scope,
        title: meta.title,
        summary: meta.summary ?? "",
        folder: meta.folder,
        kind: meta.kind ?? "Document",
        tags: meta.tags ?? [],
        reviewer: meta.reviewer ?? actor,
        sources: meta.sources ?? [],
        history: meta.history ?? [],
        archived: !!meta.archived,
        original: meta.original,
        revision,
        ...parts,
      },
    };
  }
  function writeRecord(record, meta, body = record.parts.body) {
    const path = record.path && record.meta?.folder === meta.folder
      ? record.path : memoryDocumentPath(record.root, meta);
    if (record.path && record.path !== path) body = rebaseMarkdownLinks(body, record.path, path);
    record.yaml.set("control_station", meta);
    const raw = `---\n${record.yaml.toString({ collectionStyle: "block", lineWidth: 0 })}---\n${body}${record.parts.protectedTail}`;
    if (Buffer.byteLength(raw) > 12_000_000)
      memoryError(
        "Document history is too large; export it before continuing.",
      );
    // A manual folder move keeps its path on ordinary edits. A folder change
    // in Details moves the same ID only after the destination was written.
    if (record.path !== path && existsSync(safeMemoryPath(record.root, path)))
      memoryError("A document already occupies the destination.", 409);
    atomic(record.root, path, raw);
    if (record.path && record.path !== path) unlinkSync(safeMemoryPath(record.root, record.path));
  }
  function documentList(company, scope) {
    const root = rootFor(company, scope);
    return [...memoryDocumentPaths(root)].map(([id, path]) => readRecord(company, scope, id, path));
  }
  function drafts(company, scope) {
    const dir = safeMemoryPath(privateBase, draftDir(company, scope));
    return existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".json"))
          .map((f) =>
            json(privateBase, `${draftDir(company, scope)}/${f}`, null),
          )
      : [];
  }
  function getDraft(company, scope, id) {
    return json(
      privateBase,
      `${draftDir(company, scope)}/${identifier(id)}.json`,
      null,
    );
  }
  function writeDraft(company, scope, draft) {
    draft.draftRevision = randomUUID();
    atomic(
      privateBase,
      `${draftDir(company, scope)}/${draft.id}.json`,
      JSON.stringify(draft),
    );
    return draft;
  }
  function removeDraft(company, scope, id) {
    const file = safeMemoryPath(
      privateBase,
      `${draftDir(company, scope)}/${identifier(id)}.json`,
    );
    if (existsSync(file)) unlinkSync(file);
  }
  function connections(company) {
    companyRoot(company);
    return json(privateBase, `connections/${identifier(company)}.json`, {});
  }
  function publicConnections(company) {
    const c = connections(company);
    return Object.fromEntries(
      ["Codex", "Claude"].map((name) => [
        name,
        {
          enabled: !!c[name]?.enabled,
          permission: c[name]?.permission ?? "read",
          lastUsed: c[name]?.lastUsed ?? null,
        },
      ]),
    );
  }
  function snapshot(company, scope = "company") {
    const records = documentList(company, scope),
      pending = drafts(company, scope);
    return {
      company,
      scope,
      owner: actor,
      mode: "local",
      documents: [
        ...records.map((r) => r.doc),
        ...pending
          .filter(
            (d) => d.unpublished && !records.some((r) => r.doc.id === d.id),
          )
          .map((d) => ({
            id: d.id,
            scope,
            title: d.title,
            summary: "",
            folder: d.folder,
            kind: "Document",
            tags: [],
            reviewer: actor,
            body: "",
            revision: "new",
            sources: [],
            history: [],
            unpublished: true,
            frontmatter: d.frontmatter,
            protectedTail: d.protectedTail,
            original: d.original,
          })),
      ],
      drafts: Object.fromEntries(pending.map((d) => [d.id, d])),
      proposals: records.flatMap((r) => r.meta.proposals ?? []),
      connections: scope === "company" ? publicConnections(company) : {},
    };
  }
  function expected(record, revision) {
    if (record.doc.revision !== revision)
      memoryError(
        "The document changed. Your draft is retained. Refresh and compare before saving.",
        409,
      );
  }
  function draftExpected(draft, revision) {
    if ((draft?.draftRevision ?? null) !== (revision ?? null))
      memoryError(
        "This draft changed in another tab. Refresh before editing it.",
        409,
      );
  }
  function folder(value, scope) {
    if (scope === "personal") return "Personal";
    if (!validMemoryFolder(value))
      memoryError("Choose a supported folder path (up to five levels).");
    return value;
  }
  function originalRoot(company, scope) {
    const root = rootFor(company, scope);
    return folderMemory(root) ? safeMemoryPath(companyRoot(company), ".control-station/memory") : root;
  }
  function ensureSource(company, scope, id) {
    const source = readRecord(company, scope, id);
    if (source.doc.archived) memoryError("Choose an active source.");
    return source;
  }
  function operate(
    company,
    scope,
    operation,
    input = {},
    authority = { role: "human" },
  ) {
    rootFor(company, scope);
    if (authority.role !== "human" && !["propose", "suggest"].includes(operation))
      memoryError("This connection can only propose changes.", 403);
    return locked(privateBase, () => {
      const id = input.id;
      if (operation === "create") {
        const nextId = randomUUID(),
          fm = text(input.frontmatter ?? "", "metadata"),
          tail = text(input.protectedTail ?? "", "protected history");
        yamlHeader(fm);
        const draft = {
          id: nextId,
          title: title(input.title),
          body: text(input.body ?? "", "body"),
          baseRevision: "new",
          folder: folder(input.folder ?? "Unfiled", scope),
          unpublished: true,
          frontmatter: fm,
          protectedTail: tail,
        };
        if (input.importId) {
          const imp = json(
            privateBase,
            `imports/${identifier(input.importId)}.json`,
            null,
          );
          if (!imp || imp.company !== company || imp.scope !== scope)
            memoryError("Import unavailable.", 404);
          draft.original = {
            id: input.importId,
            name: imp.name,
            mime: imp.mime,
          };
          // Original stays private until the user explicitly saves the document.
        }
        writeDraft(company, scope, draft);
        return { id: nextId };
      }
      if (operation === "draft") {
        const prior = getDraft(company, scope, id);
        draftExpected(prior, input.draftRevision);
        const doc = prior?.unpublished ? null : readRecord(company, scope, id);
        if (!prior) expected(doc, input.baseRevision);
        const next = prior ?? {
          id,
          title: doc.doc.title,
          body: doc.doc.body,
          baseRevision: doc.doc.revision,
        };
        if (input.title !== undefined)
          next.title = text(input.title, "title", 300);
        if (input.body !== undefined) next.body = text(input.body, "body");
        writeDraft(company, scope, next);
        return {};
      }
      if (operation === "discard") {
        const prior = getDraft(company, scope, id);
        draftExpected(prior, input.draftRevision);
        removeDraft(company, scope, id);
        return {};
      }
      if (operation === "save") {
        const draft = getDraft(company, scope, id);
        if (!draft) memoryError("No saved draft to publish.");
        draftExpected(draft, input.draftRevision);
        title(draft.title);
        let record;
        if (draft.unpublished) {
          const root = rootFor(company, scope);
          if (memoryDocumentPaths(root).has(id))
            memoryError(
              "This document has already been saved. Refresh first.",
              409,
            );
          record = {
            root,
            yaml: yamlHeader(draft.frontmatter),
            parts: { body: "", protectedTail: draft.protectedTail },
            meta: {
              schema: 1,
              id,
              scope,
              title: draft.title,
              folder: draft.folder,
              kind:
                {
                  Contacts: "Contact",
                  Organisations: "Organisation",
                  Meetings: "Meeting note",
                  Sources: "Source note",
                  Projects: "Project",
                }[draft.folder] ?? "Document",
              reviewer: actor,
              history: [],
              sources: [],
              tags: [],
              created: now(),
            },
          };
          if (draft.original) {
            const bytes = readFileSync(
              safeMemoryPath(privateBase, `imports/${draft.original.id}.bin`),
            );
            atomic(
              originalRoot(company, scope),
              `originals/${draft.original.id}.bin`,
              bytes,
            );
            record.meta.original = draft.original;
          }
        } else {
          record = readRecord(company, scope, id);
          expected(record, draft.baseRevision);
        }
        const meta = {
          ...record.meta,
          title: draft.title.trim(),
          updated: now(),
          history: [
            {
              at: now(),
              actor,
              reason: draft.unpublished ? "Document created" : "Direct edit",
              body: draft.body,
            },
            ...(record.meta.history ?? []),
          ],
        };
        writeRecord(record, meta, draft.body);
        removeDraft(company, scope, id);
        return { id };
      }
      if (operation === "share") {
        if (scope !== "personal" || input.confirmed !== true)
          memoryError("Review the exact personal contribution before sharing.");
        readRecord(company, scope, id);
        const body = text(input.body, "contribution");
        if (!body.trim()) memoryError("Choose content to share.");
        const nextId = randomUUID(),
          meta = {
            schema: 1,
            id: nextId,
            scope: "company",
            title: title(input.title),
            folder: "Knowledge",
            reviewer: actor,
            sources: [],
            tags: [],
            created: now(),
            history: [
              {
                at: now(),
                actor,
                reason: "Contribution shared after explicit review",
                body,
              },
            ],
          };
        writeRecord(
          {
            root: rootFor(company, "company"),
            yaml: yamlHeader(""),
            parts: { body: "", protectedTail: "" },
          },
          meta,
          body,
        );
        return { id: nextId };
      }
      if (operation === "connect" || operation === "revoke") {
        if (scope !== "company" || !["Codex", "Claude"].includes(input.name))
          memoryError("Choose a company assistant.");
        const config = connections(company),
          token = randomBytes(32).toString("hex");
        if (
          operation === "connect" &&
          !["read", "propose"].includes(input.permission)
        )
          memoryError("Invalid connection permission.");
        config[input.name] =
          operation === "connect"
            ? {
                enabled: true,
                permission: input.permission,
                tokenHash: hash(token),
                created: now(),
              }
            : { ...config[input.name], enabled: false, tokenHash: null };
        atomic(
          privateBase,
          `connections/${company}.json`,
          JSON.stringify(config),
        );
        return operation === "connect"
          ? {
              config: {
                mcpServers: {
                  [`control-station-${company}`]: {
                    command: process.execPath,
                    args: [
                      resolve(import.meta.dirname, "memory-mcp.mjs"),
                      company,
                      input.name,
                    ],
                    env: { CONTROL_STATION_MEMORY_TOKEN: token },
                  },
                },
              },
            }
          : {};
      }
      if (operation === "archive") {
        const record = readRecord(company, scope, id);
        expected(record, input.revision);
        if (typeof input.archived !== "boolean")
          memoryError("Choose archive or restore.");
        writeRecord(record, {
          ...record.meta,
          archived: input.archived,
          updated: now(),
          history: [
            {
              at: now(),
              actor,
              reason: input.archived
                ? "Document archived"
                : "Document restored",
              body: record.doc.body,
            },
            ...record.doc.history,
          ],
        });
        return {};
      }
      if (operation === "details") {
        const record = readRecord(company, scope, id);
        expected(record, input.revision);
        if (
          !Array.isArray(input.tags) ||
          input.tags.length > 30 ||
          input.tags.some((t) => typeof t !== "string" || t.length > 80)
        )
          memoryError("Invalid tags.");
        const sourceIds = input.sources ?? record.doc.sources;
        if (!Array.isArray(sourceIds) || sourceIds.length > 100)
          memoryError("Invalid sources.");
        for (const source of sourceIds) {
          if (source === id) memoryError("A document cannot source itself.");
          ensureSource(company, scope, source);
        }
        writeRecord(record, {
          ...record.meta,
          folder: folder(input.folder, scope),
          tags: [...new Set(input.tags)],
          sources: [...new Set(sourceIds)],
          updated: now(),
          history: [
            {
              at: now(),
              actor,
              reason: "Details updated",
              body: record.doc.body,
            },
            ...record.doc.history,
          ],
        });
        return {};
      }
      if (operation === "suggest") {
        // A Jev-triaged memory update (see memory-triage.mjs). Appends to an
        // existing document are recorded as a pending proposal unless the
        // server-side decision allowed them without review; new documents
        // always become a private draft for a person to save.
        if (scope !== "company")
          memoryError("Company connections cannot access personal memory.", 403);
        const decision = input.decision;
        if (!decision || typeof decision !== "object")
          memoryError("A triage decision is required.");
        const after = text(input.text, "memory update", 6000).trim(),
          reason = title(input.reason ?? "Memory update");
        if (!after) memoryError("Supply the memory update.");
        if (input.sourceId) ensureSource(company, scope, input.sourceId);
        if (decision.target?.kind === "new") {
          const draft = {
            id: randomUUID(),
            title: title(input.title ?? reason),
            body: after,
            baseRevision: "new",
            folder: folder(decision.target.folder ?? "Unfiled", scope),
            unpublished: true,
            frontmatter: "",
            protectedTail: "",
            suggestion: { reason, actor: authority.actor ?? actor, decision },
          };
          writeDraft(company, scope, draft);
          return { outcome: "draft", id: draft.id };
        }
        const record = readRecord(company, scope, decision.target?.documentId);
        if (record.doc.archived) memoryError("Choose an active document.");
        const sourceLink = input.sourceId
          ? ` [Source](#source-${input.sourceId})`
          : "";
        if (decision.approvalRequired === false && authority.decided === true) {
          const body = `${record.doc.body.trimEnd()}\n\n${after}${sourceLink}\n`;
          writeRecord(
            record,
            {
              ...record.meta,
              sources: input.sourceId
                ? [...new Set([...record.doc.sources, input.sourceId])]
                : record.doc.sources,
              updated: now(),
              history: [
                {
                  at: now(),
                  actor: authority.actor ?? actor,
                  reason: `Added without review (${decision.explanation ?? "Jev triage"}): ${reason}`,
                  body,
                  decision: {
                    version: decision.version,
                    model: decision.model,
                    probabilities: decision.probabilities,
                  },
                },
                ...record.doc.history,
              ],
            },
            body,
          );
          return { outcome: "applied", id: record.doc.id };
        }
        const proposal = {
          id: randomUUID(),
          kind: "append",
          documentId: record.doc.id,
          baseRevision: record.doc.revision,
          before: "",
          after,
          sourceId: input.sourceId ?? null,
          status: "pending",
          reason,
          reviewReasons: Array.isArray(decision.reasons) ? decision.reasons : [],
          actor: authority.actor ?? actor,
          at: now(),
        };
        if ((record.meta.proposals ?? []).filter((p) => p.status === "pending").length >= 50)
          memoryError("Review existing proposals first.");
        writeRecord(record, {
          ...record.meta,
          proposals: [...(record.meta.proposals ?? []), proposal],
        });
        return { outcome: "pending", id: proposal.id, documentId: record.doc.id };
      }
      if (operation === "propose") {
        if (scope !== "company")
          memoryError(
            "Company connections cannot access personal memory.",
            403,
          );
        const record = readRecord(company, scope, id);
        expected(record, input.revision);
        if (input.sourceId === id)
          memoryError("Choose a separate supporting source.");
        ensureSource(company, scope, input.sourceId);
        const before = text(input.before, "current passage"),
          after = text(input.after, "proposed passage"),
          reason = title(input.reason);
        if (
          !before ||
          !after.trim() ||
          record.doc.body.split(before).length !== 2
        )
          memoryError("Choose one exact, unambiguous passage to replace.");
        const proposal = {
          id: randomUUID(),
          documentId: id,
          baseRevision: record.doc.revision,
          before,
          after,
          sourceId: input.sourceId,
          status: "pending",
          reason,
          actor: authority.actor ?? actor,
          at: now(),
        };
        if (
          (record.meta.proposals ?? []).filter((p) => p.status === "pending")
            .length >= 50
        )
          memoryError("Review existing proposals first.");
        writeRecord(record, {
          ...record.meta,
          proposals: [...(record.meta.proposals ?? []), proposal],
        });
        return { id: proposal.id };
      }
      if (operation === "review") {
        if (
          scope !== "company" ||
          !["accepted", "dismissed"].includes(input.decision)
        )
          memoryError("Invalid review decision.");
        const record = readRecord(company, scope, id),
          proposal = record.meta.proposals?.find(
            (p) => p.id === input.proposalId,
          );
        if (!proposal || proposal.status !== "pending")
          memoryError("This proposal is no longer pending.", 409);
        let body = record.doc.body,
          sources = record.doc.sources;
        if (input.decision === "accepted" && proposal.kind === "append") {
          // An addition does not depend on the exact earlier revision.
          if (proposal.sourceId) ensureSource(company, scope, proposal.sourceId);
          const after = text(input.after ?? proposal.after, "proposed text");
          if (!after.trim()) memoryError("The addition is empty.");
          body = `${body.trimEnd()}\n\n${after}${proposal.sourceId ? ` [Source](#source-${proposal.sourceId})` : ""}\n`;
          if (proposal.sourceId) sources = [...new Set([...sources, proposal.sourceId])];
        } else if (input.decision === "accepted") {
          expected(record, proposal.baseRevision);
          ensureSource(company, scope, proposal.sourceId);
          const after = text(input.after ?? proposal.after, "proposed text");
          if (!after.trim() || body.split(proposal.before).length !== 2)
            memoryError("The proposal no longer matches one passage.", 409);
          body = body.replace(
            proposal.before,
            () => `${after} [Source](#source-${proposal.sourceId})`,
          );
          sources = [...new Set([...sources, proposal.sourceId])];
        }
        writeRecord(
          record,
          {
            ...record.meta,
            sources,
            proposals: record.meta.proposals.map((p) =>
              p.id === proposal.id
                ? {
                    ...p,
                    status: input.decision,
                    reviewedBy: actor,
                    reviewedAt: now(),
                  }
                : p,
            ),
            history: [
              {
                at: now(),
                actor,
                reason: `Proposal ${input.decision}: ${proposal.reason}`,
                body,
              },
              ...record.doc.history,
            ],
            updated: now(),
          },
          body,
        );
        return {};
      }
      memoryError("Unsupported memory operation.");
    });
  }
  function authenticate(company, name, token) {
    const c = connections(company)[name],
      digest = hash(typeof token === "string" ? token : "");
    if (
      !c?.enabled ||
      !c.tokenHash ||
      !timingSafeEqual(Buffer.from(c.tokenHash), Buffer.from(digest))
    )
      memoryError("Memory connection is revoked or invalid.", 403);
    return { role: "agent", actor: name, permission: c.permission };
  }
  function agent(company, name, token, operation, input = {}) {
    const authority = authenticate(company, name, token);
    if (operation === "search") {
      const query = text(input.query ?? "", "search", 1000).toLowerCase();
      return documentList(company, "company")
        .map((r) => r.doc)
        .filter(
          (d) =>
            !d.archived &&
            `${d.title} ${d.body} ${d.tags.join(" ")}`
              .toLowerCase()
              .includes(query),
        )
        .slice(0, 30)
        .map((d) => ({
          id: d.id,
          title: d.title,
          revision: d.revision,
          excerpt: d.body.slice(
            Math.max(0, d.body.toLowerCase().indexOf(query) - 80),
            Math.max(0, d.body.toLowerCase().indexOf(query) - 80) + 500,
          ),
        }));
    }
    if (operation === "read") {
      const d = readRecord(company, "company", input.id).doc;
      return {
        id: d.id,
        title: d.title,
        body: d.body,
        revision: d.revision,
        sources: d.sources,
        history: d.history,
      };
    }
    if (operation === "propose" && authority.permission === "propose")
      return operate(company, "company", "propose", input, authority);
    if (operation === "triage-candidates") return triageCandidates(company);
    memoryError("This connection cannot perform that operation.", 403);
  }
  // Bounded, accepted company documents for a Jev placement decision.
  function triageCandidates(company) {
    return documentList(company, "company")
      .map((r) => r.doc)
      .filter((d) => !d.archived)
      .map((d) => ({
        id: d.id,
        title: d.title,
        folder: d.folder,
        body: d.body,
        updated: d.history[0]?.at ?? "",
      }));
  }
  // Records a triaged update. The decision comes from this installation's
  // own Jev call, never from the calling assistant's arguments.
  function suggest(company, input, decision, authority = { role: "human" }) {
    const { text: body, reason, title: name, sourceId } = input ?? {};
    return operate(
      company,
      "company",
      "suggest",
      { text: body, reason, title: name, sourceId, decision },
      { ...authority, decided: true },
    );
  }
  function stageImport(
    company,
    scope,
    { name, mime, bytes, body, frontmatter = "", protectedTail = "" },
  ) {
    rootFor(company, scope);
    const id = randomUUID();
    locked(privateBase, () => {
      atomic(privateBase, `imports/${id}.bin`, bytes);
      atomic(
        privateBase,
        `imports/${id}.json`,
        JSON.stringify({ company, scope, name, mime, created: now() }),
      );
    });
    return { importId: id, name, body, frontmatter, protectedTail };
  }
  function original(company, scope, id) {
    const draft = getDraft(company, scope, id),
      record = draft?.unpublished ? null : readRecord(company, scope, id),
      meta = record?.doc.original ?? draft?.original;
    if (!meta) memoryError("Original unavailable.", 404);
    const root = record ? originalRoot(company, scope) : privateBase,
      relative = record
        ? `originals/${identifier(meta.id)}.bin`
        : `imports/${identifier(meta.id)}.bin`;
    return { ...meta, bytes: readFileSync(safeMemoryPath(root, relative)) };
  }
  return {
    snapshot,
    operate,
    agent,
    suggest,
    triageCandidates,
    authenticate,
    stageImport,
    original,
    readRecord,
  };
}
