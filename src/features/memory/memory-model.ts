export type MemoryScope = "company" | "personal";
import { memoryFolders } from "./memory-folders.mjs";
export const folders = memoryFolders.filter((folder) => folder !== "Unfiled");
export type MemoryVersion = {
  at: string;
  actor: string;
  reason: string;
  body: string;
};
export type MemoryDocument = {
  id: string;
  scope: MemoryScope;
  title: string;
  summary: string;
  folder: string;
  kind: string;
  tags: string[];
  reviewer: string;
  body: string;
  revision: number | string;
  sources: string[];
  history: MemoryVersion[];
  frontmatter: string;
  protectedTail: string;
  archived?: boolean;
  unpublished?: boolean;
  originalFile?: File;
  original?: { id: string; name: string };
};
export type MemoryDraft = {
  title: string;
  body: string;
  baseRevision: number | string;
  draftRevision?: string;
};
export type MemoryProposal = {
  id: string;
  documentId: string;
  baseRevision: number | string;
  before: string;
  after: string;
  sourceId: string;
  status: "pending" | "accepted" | "dismissed";
  reason?: string;
  actor?: string;
  at?: string;
};
export type MemoryState = {
  loading?: boolean;
  error?: string;
  saving?: boolean;
  owner?: string;
  mode?: string;
  documents: MemoryDocument[];
  drafts: Record<string, MemoryDraft>;
  proposals: MemoryProposal[];
  connections: Record<
    string,
    {
      enabled: boolean;
      permission: "read" | "propose";
      lastUsed?: string | null;
    }
  >;
};

const launchSentence =
  "The first collection is planned for **early February**.";
const seedBody = `## Current understanding

Northstar is an independent furniture studio building a quieter, more considered online shopping experience. The team wants a website that feels as thoughtful as the furniture. [1](#source-discovery)

## What matters to them

- **Show the details.** Materials, dimensions and care information should be easy to find without crowding the product pages. [1](#source-discovery)
- **Keep it manageable.** Their small team needs to update collections without calling a developer. [2](#source-planning)
- **Make room for the story.** The workshop and the people behind each piece matter as much as the finished object. [1](#source-discovery)

## Where things stand

${launchSentence} Product photography is the next dependency; Maya is confirming the final shot list with the workshop. [2](#source-planning)`;

export function createMemoryState(): MemoryState {
  const make = (
    id: string,
    title: string,
    folder: string,
    kind: string,
    body: string,
    summary = "",
    scope: MemoryScope = "company",
  ): MemoryDocument => ({
    id,
    title,
    folder,
    kind,
    body,
    summary,
    scope,
    tags: scope === "company" ? ["Client"] : ["Reflection"],
    reviewer: "Alex Morgan",
    revision: 1,
    sources: [],
    frontmatter: "",
    protectedTail: "",
    history: [
      {
        at: "2026-11-24T10:00:00Z",
        actor: "Alex Morgan · sample",
        reason: "Document created",
        body,
      },
    ],
  });
  const documents = [
    make(
      "northstar",
      "Northstar Studio",
      "Organisations",
      "Organisation",
      seedBody,
      "A shared understanding of the client, their priorities and our work together.",
    ),
    make(
      "maya",
      "Maya Chen",
      "Contacts",
      "Contact",
      "## Working together\n\nMaya leads Northstar’s creative direction and signs off product photography and website content. She prefers one consolidated feedback document after each review.\n\n## Useful context\n\nShare design previews ahead of meetings so Maya has time to talk them through with the workshop.\n\nThis is external-contact knowledge. Staff records remain in People.",
      "Founder at Northstar Studio. Our main contact for the website and collection launch.",
    ),
    make(
      "check-in",
      "Northstar · Weekly check-in",
      "Meetings",
      "Meeting note",
      "## Launch planning\n\nMaya confirmed that the collection launch should move to **18 February** to allow time for photography and product-page checks.\n\n> We would rather give the photography another week and launch on the 18th.\n\n## Actions\n\n- Maya to confirm the final shot list by Friday.\n- Ella to update the website delivery plan.\n- Alex to review the proposed update to the organisation document.",
      "26 November 2026 · Maya Chen, Alex Morgan and Ella Brooks",
    ),
    make(
      "website",
      "Northstar · Website",
      "Projects",
      "Project",
      "## Project brief\n\nDesign a product-led website for the next collection. The site must be straightforward for a small team to maintain.\n\n## Scope\n\n- Collection and product pages\n- Material and care guidance\n- Workshop story and enquiry flow",
      "An online home for the collection, the workshop and the people behind it.",
    ),
    make(
      "reviews",
      "How we run client reviews",
      "Knowledge",
      "Guide",
      "## Before the review\n\nShare the preview and the decisions we need at least one working day ahead.\n\n## During the review\n\n- Review the work in the context of the brief.\n- Separate observations from decisions.\n- Capture unanswered questions with an owner.\n\n## After the review\n\nRecord a dated meeting note and propose updates to current understanding. Process definitions remain in Processes.",
      "Keep feedback clear, decisions traceable and the next step obvious.",
    ),
    make(
      "discovery",
      "Northstar · Discovery notes",
      "Sources",
      "Source",
      "## Discovery conversation\n\nThe website should show the materials and the people who make each piece. Product information needs to be complete without overwhelming the page.\n\n> We want people to understand the materials and the people behind each piece.",
      "Original notes · 12 November 2026",
    ),
    make(
      "planning",
      "Northstar · Website planning",
      "Sources",
      "Source",
      "## Timing and responsibilities\n\nThe initial target was early February. Maya will confirm the shot list and workshop availability. The team needs to manage collections without developer help.",
      "Original notes · 24 November 2026",
    ),
    make(
      "reflection",
      "Notes for the next client review",
      "Personal",
      "Private note",
      "## A useful observation\n\nMaya gives clearer feedback when she sees the product photography alongside the layout. Include real images in the next design review.\n\n## For me\n\nLeave more time between calls to write up decisions. I rushed the follow-up last week and had to revisit my notes.",
      "A few things I want to bring into the next conversation.",
      "personal",
    ),
  ];
  documents[0].sources = ["discovery", "planning"];
  return {
    documents,
    drafts: {},
    proposals: [
      {
        id: "launch-date",
        documentId: "northstar",
        baseRevision: 1,
        before: launchSentence,
        after:
          "The first collection is planned for **18 February**, allowing time for photography and product-page checks.",
        sourceId: "check-in",
        status: "pending",
      },
    ],
    connections: {
      Codex: { enabled: true, permission: "propose" },
      Claude: { enabled: true, permission: "read" },
    },
  };
}

export function searchMemory(
  state: MemoryState,
  scope: MemoryScope,
  query = "",
  filter = "",
) {
  const term = query.toLocaleLowerCase().trim();
  return state.documents.filter(
    (d) =>
      d.scope === scope &&
      !d.archived &&
      (!filter || d.kind === filter || d.tags.includes(filter)) &&
      `${d.title}\n${d.body}`.toLocaleLowerCase().includes(term),
  );
}
function scopedDocument(state: MemoryState, scope: MemoryScope, id: string) {
  const doc = state.documents.find((d) => d.id === id && d.scope === scope);
  if (!doc) throw new Error("Document is not available in this memory scope.");
  return doc;
}
export function changeDraft(
  state: MemoryState,
  scope: MemoryScope,
  id: string,
  change: Partial<Pick<MemoryDraft, "title" | "body">>,
): MemoryState {
  const doc = scopedDocument(state, scope, id);
  const previous = state.drafts[id] ?? {
    title: doc.title,
    body: doc.body,
    baseRevision: doc.revision,
  };
  return {
    ...state,
    drafts: { ...state.drafts, [id]: { ...previous, ...change } },
  };
}
export function discardDraft(
  state: MemoryState,
  scope: MemoryScope,
  id: string,
): MemoryState {
  const doc = scopedDocument(state, scope, id);
  const drafts = { ...state.drafts };
  delete drafts[id];
  return {
    ...state,
    drafts,
    documents: doc.unpublished
      ? state.documents.filter((d) => d.id !== id)
      : state.documents,
  };
}
export function saveDraft(
  state: MemoryState,
  scope: MemoryScope,
  id: string,
): MemoryState {
  const doc = scopedDocument(state, scope, id),
    draft = state.drafts[id];
  if (!draft) return state;
  if (!draft.title.trim())
    throw new Error("Give this document a title before saving.");
  if (draft.baseRevision !== doc.revision)
    throw new Error(
      "The current version changed. Your draft is retained. Download it or discard it before editing the latest version.",
    );
  const updated = {
    ...doc,
    title: draft.title.trim(),
    body: draft.body,
    revision: Number(doc.revision) + 1,
    unpublished: false,
    history: [
      {
        at: new Date().toISOString(),
        actor: "You · interface preview",
        reason: doc.unpublished ? "Document created" : "Direct edit",
        body: draft.body,
      },
      ...doc.history,
    ],
  };
  const drafts = { ...state.drafts };
  delete drafts[id];
  return {
    ...state,
    drafts,
    documents: state.documents.map((d) => (d.id === id ? updated : d)),
  };
}
export function reviewProposal(
  state: MemoryState,
  id: string,
  decision: "accepted" | "dismissed",
  edited?: string,
): MemoryState {
  const proposal = state.proposals.find((p) => p.id === id);
  if (!proposal || proposal.status !== "pending")
    throw new Error("This proposal has already been reviewed.");
  const doc = scopedDocument(state, "company", proposal.documentId);
  if (
    decision === "accepted" &&
    (doc.revision !== proposal.baseRevision ||
      !doc.body.includes(proposal.before))
  )
    throw new Error(
      "This proposal is based on an earlier version. Dismiss it and request an updated proposal; your document has not changed.",
    );
  if (decision === "accepted" && !(edited ?? proposal.after).trim())
    throw new Error("The proposed change cannot be empty.");
  const body = doc.body.replace(
    proposal.before,
    `${edited ?? proposal.after} [3](#source-${proposal.sourceId})`,
  );
  return {
    ...state,
    proposals: state.proposals.map((p) =>
      p.id === id ? { ...p, status: decision } : p,
    ),
    documents: state.documents.map((d) =>
      d.id === doc.id
        ? {
            ...d,
            body: decision === "accepted" ? body : d.body,
            revision: Number(d.revision) + (decision === "accepted" ? 1 : 0),
            sources:
              decision === "accepted"
                ? [...new Set([...d.sources, proposal.sourceId])]
                : d.sources,
            history: [
              {
                at: new Date().toISOString(),
                actor: "You · interface preview",
                reason: `Proposal ${decision}`,
                body: decision === "accepted" ? body : d.body,
              },
              ...d.history,
            ],
          }
        : d,
    ),
  };
}
export function createDocument(
  state: MemoryState,
  scope: MemoryScope,
  title: string,
  folder: string,
  body = "",
  extra: Partial<
    Pick<MemoryDocument, "frontmatter" | "protectedTail" | "originalFile">
  > = {},
): [MemoryState, string] {
  if (!title.trim()) throw new Error("Enter a document title.");
  const id = crypto.randomUUID();
  const doc: MemoryDocument = {
    id,
    scope,
    title: title.trim(),
    summary: "",
    folder: scope === "personal" ? "Personal" : folder,
    kind: "Document",
    tags: [],
    reviewer: "You",
    body: "",
    revision: 0,
    sources: [],
    history: [],
    frontmatter: "",
    protectedTail: "",
    unpublished: true,
    ...extra,
  };
  const next = { ...state, documents: [...state.documents, doc] };
  return [changeDraft(next, scope, id, { body }), id];
}
export function shareContribution(
  state: MemoryState,
  personalId: string,
  title: string,
  body: string,
): [MemoryState, string] {
  scopedDocument(state, "personal", personalId);
  if (!body.trim()) throw new Error("Choose the exact text to share.");
  const [next, id] = createDocument(state, "company", title, "Knowledge", body);
  return [saveDraft(next, "company", id), id];
}
// Metadata and protected history never pass through the rich-text editor.
export function splitMarkdown(raw: string) {
  const frontmatter =
    raw.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0] ?? "";
  const rest = raw.slice(frontmatter.length);
  const boundary = rest.search(/\r?\n--- timeline ---(?:\r?\n|$)/);
  return {
    frontmatter,
    body: boundary < 0 ? rest : rest.slice(0, boundary),
    protectedTail: boundary < 0 ? "" : rest.slice(boundary),
  };
}
export function exportMarkdown(
  doc: Pick<MemoryDocument, "frontmatter" | "body" | "protectedTail">,
  body = doc.body,
) {
  return doc.frontmatter + body + doc.protectedTail;
}
