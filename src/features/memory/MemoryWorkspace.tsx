import { Loader } from "@/components/ui/loader";
import {
  folderContains,
  memoryFolderPaths,
  validMemoryFolder,
} from "./memory-folders.mjs";
import { MemoryFolderPicker } from "./MemoryFolderPicker";
import { memoryDocumentIdFromHref } from "./memory-links.mjs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  History,
  Info,
  LockKeyhole,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  Users,
  X,
  Download,
  Archive,
  Inbox,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { companyId, companyName } from "@/lib/brain";
import { MemoryMarkdown } from "./MemoryMarkdown";
import {
  useMemory,
  commitMemory,
  editMemoryDraft,
  refreshMemory,
  reloadSavedMemory,
  importMemoryFile,
  originalMemoryUrl,
} from "./memory-store";
import {
  exportMarkdown,
  folders,
  searchMemory,
  type MemoryDocument,
  type MemoryScope,
} from "./memory-model";
import "./memory.css";

type Panel =
  | "sources"
  | "source"
  | "history"
  | "details"
  | "access"
  | "review"
  | "upload"
  | "new"
  | "share"
  | "share-confirm"
  | "discard"
  | "source-code"
  | null;
type Intake = {
  file: File;
  body?: string;
  frontmatter?: string;
  protectedTail?: string;
  error?: string;
  importId?: string;
};
const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const memoryUrl = (scope: MemoryScope, id: string) =>
  `#/${scope === "personal" ? "personal-memory" : "memory"}?document=${encodeURIComponent(id)}`;
function download(name: string, content: string | File) {
  const url = URL.createObjectURL(
    typeof content === "string"
      ? new Blob([content], { type: "text/markdown;charset=utf-8" })
      : content,
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Action({
  children,
  onClick,
  primary = false,
  disabled = false,
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={`memory-button ${primary ? "primary" : ""} ${className}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function MemoryWorkspace({
  scope,
  requestedId,
  reviewRequested = false,
}: {
  scope: MemoryScope;
  requestedId?: string;
  reviewRequested?: boolean;
}) {
  const state = useMemory(companyId, scope);
  const available = state.documents.filter((d) => d.scope === scope);
  const doc = requestedId
    ? available.find((d) => d.id === requestedId)
    : available.find((d) => !d.archived && !d.unpublished);
  const [selectedFolder, setFolder] = useState<string | null>(null);
  const folder =
    selectedFolder ??
    doc?.folder ??
    (scope === "personal" ? "Personal" : "Knowledge");
  const [expandedFolders, setExpandedFolders] = useState<
    Record<string, boolean>
  >({});
  const folderPaths =
    scope === "personal"
      ? ["Personal"]
      : memoryFolderPaths(available.map((d) => d.folder));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [mobileFolders, setMobileFolders] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState(!!doc?.unpublished);
  const [panel, setPanel] = useState<Panel>(reviewRequested ? "review" : null);
  const [sourceId, setSourceId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [markdownError, setMarkdownError] = useState("");
  const [title, setTitle] = useState("");
  const [targetFolder, setTargetFolder] = useState("Unfiled");
  const [tags, setTags] = useState("");
  const [contribution, setContribution] = useState("");
  const [proposalText, setProposalText] = useState("");
  const [editProposal, setEditProposal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [intake, setIntake] = useState<Intake[]>([]);
  const [fileIndex, setFileIndex] = useState(0);
  const [reading, setReading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const draft = doc && state.drafts[doc.id];
  const proposal =
    doc &&
    state.proposals.find(
      (p) => p.documentId === doc.id && p.status === "pending",
    );
  // Pending proposals in this scope, oldest document first, for the
  // "changes to review" link at the top of the folder panel.
  const pendingReviews = state.proposals.filter(
    (p) =>
      p.status === "pending" &&
      state.documents.some((d) => d.id === p.documentId && d.scope === scope),
  );
  const selectedSource = state.documents.find(
    (d) => d.id === sourceId && d.scope === scope,
  );
  const pendingSource = state.documents.find(
    (d) => d.id === proposal?.sourceId && d.scope === scope,
  );
  const results = searchMemory(state, scope, query, filter);
  const isSearch = !!query.trim() || !!filter;

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === "k" && !panel) {
        event.preventDefault();
        setMobileFolders(true);
        inputRef.current?.focus();
      }
      if (event.key === "Escape") {
        setAddOpen(false);
        setMobileFolders(false);
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [panel]);

  const openDoc = (id: string, nextScope = scope) => {
    const destination = available.find((d) => d.id === id);
    if (destination) {
      setFolder(destination.folder);
      setExpandedFolders((previous) => ({
        ...previous,
        ...Object.fromEntries(
          folderPaths
            .filter((path) => folderContains(path, destination.folder))
            .map((path) => [path, true]),
        ),
      }));
    }
    window.location.assign(memoryUrl(nextScope, id));
  };
  function openPanel(next: Panel) {
    openerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setError("");
    setNotice("");
    setAddOpen(false);
    if (next === "new") {
      setTitle("");
      setTargetFolder(
        scope === "personal"
          ? "Personal"
          : validMemoryFolder(folder)
            ? folder
            : "Unfiled",
      );
    }
    if (next === "details" && doc) {
      setTags(doc.tags.join(", "));
      setSourceIds(doc.sources);
      setTargetFolder(doc.folder);
    }
    if (next === "share" && doc) {
      setTitle(`Notes for ${doc.title}`);
      setContribution(
        (draft?.body ?? doc.body)
          .split(/\n\s*\n/)
          .find((p) => p.trim() && !p.startsWith("#")) ?? "",
      );
    }
    if (next === "review" && proposal) {
      setProposalText(proposal.after);
      setEditProposal(false);
    }
    setPanel(next);
  }
  async function mutate(
    operation: string,
    input: Record<string, unknown>,
    message?: string,
  ) {
    setBusy(true);
    try {
      const result = await commitMemory(companyId, scope, operation, input);
      setError("");
      if (message) setNotice(message);
      return result;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not save. Your draft is retained.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }
  function startEditing() {
    if (!doc) return;
    editMemoryDraft(companyId, scope, doc.id, {});
    setEditing(true);
    setMarkdownError("");
  }
  async function save() {
    if (!doc || markdownError) return;
    if (await mutate("save", { id: doc.id }, "Saved to Markdown."))
      setEditing(false);
  }
  async function create(
    titleValue: string,
    body = "",
    extra: {
      frontmatter?: string;
      protectedTail?: string;
      importId?: string;
    } = {},
  ) {
    const result = await mutate("create", {
      title: titleValue,
      folder: targetFolder,
      body,
      ...extra,
    });
    if (result) {
      setPanel(null);
      openDoc(result.id);
    }
  }
  async function readFiles(files: FileList | null) {
    if (!files) return;
    setReading(true);
    setFileIndex(0);
    setError("");
    const loaded = await Promise.all(
      Array.from(files).map(async (file) => {
        try {
          return { file, ...(await importMemoryFile(companyId, scope, file)) };
        } catch (e) {
          return {
            file,
            error: e instanceof Error ? e.message : "Could not read file.",
          };
        }
      }),
    );
    setIntake(loaded);
    setReading(false);
    setTargetFolder(scope === "personal" ? "Personal" : "Knowledge/Research");
  }
  function handleLinks(event: React.MouseEvent) {
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    const memoryDocumentId = memoryDocumentIdFromHref(href);
    // Lexical renders bare UUID.md paths with an https:// prefix. Only
    // resolve known documents in this scope; the stored Markdown stays portable.
    if (memoryDocumentId && available.some((d) => d.id === memoryDocumentId)) {
      event.preventDefault();
      openDoc(memoryDocumentId);
    } else if (href.startsWith("#source-")) {
      event.preventDefault();
      setSourceId(href.slice(8));
      openPanel("source");
    } else if (/^(javascript|data|vbscript):/i.test(href.trim()))
      event.preventDefault();
    else if (/^https?:/i.test(href)) {
      event.preventDefault();
      window.open(href, "_blank", "noopener,noreferrer");
    }
  }
  function row(d: MemoryDocument) {
    return (
      <a
        key={d.id}
        href={memoryUrl(scope, d.id)}
        onClick={(event) => {
          if (
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            event.preventDefault();
            openDoc(d.id);
          }
        }}
        className={`memory-doc-link ${doc?.id === d.id ? "selected" : ""}`}
        aria-current={doc?.id === d.id ? "page" : undefined}
      >
        <FileText size={14} />
        <span>{d.title}</span>
        {d.unpublished ? (
          <small>Draft</small>
        ) : state.proposals.some(
            (p) => p.documentId === d.id && p.status === "pending",
          ) ? (
          <span className="memory-dot" aria-label="Proposed change" />
        ) : null}
      </a>
    );
  }
  const currentBody =
    editing || doc?.unpublished
      ? (draft?.body ?? doc?.body ?? "")
      : (doc?.body ?? "");
  const sheetTitles: Record<Exclude<Panel, null>, string> = {
    sources: "Sources",
    source: selectedSource?.title ?? "Source unavailable",
    history: "Document history",
    details: "Document details",
    access: "Document access",
    review: "Review proposed change",
    upload: "Upload files",
    new: "New document",
    share: "Share a contribution",
    "share-confirm": "Review contribution",
    discard: "Discard this draft?",
    "source-code": "Markdown source",
  };

  function renderFolder(path: string, depth = 0): ReactNode {
    const items = available.filter(
      (d) => !d.archived && folderContains(path, d.folder),
    );
    const children = folderPaths.filter(
      (p) =>
        p.startsWith(path + "/") &&
        p.split("/").length === path.split("/").length + 1,
    );
    const expanded = expandedFolders[path] ?? folderContains(path, folder);
    return (
      <div key={path} className="memory-folder-branch">
        <button
          className={`memory-folder ${folder === path ? "selected" : ""}`}
          style={{ paddingLeft: 10 + depth * 14 }}
          aria-expanded={expanded}
          title={path.replaceAll("/", " › ")}
          onClick={() => {
            setExpandedFolders((previous) => ({
              ...previous,
              [path]: !expanded,
            }));
            setFolder(path);
          }}
        >
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <Folder size={15} />
          <span>{path.split("/").at(-1)}</span>
          <small>{items.length}</small>
        </button>
        {expanded && (
          <>
            {children.map((child) => renderFolder(child, depth + 1))}
            <div style={{ paddingLeft: depth * 14 }}>
              {items.filter((d) => d.folder === path).map(row)}
            </div>
            {!items.length && (
              <p className="memory-tree-empty">No documents yet.</p>
            )}
          </>
        )}
      </div>
    );
  }

  function panelBody(): ReactNode {
    switch (panel) {
      case "new":
        return (
          <>
            <label className="memory-field">
              Document title
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Give this document a clear name"
              />
            </label>
            <MemoryFolderPicker
              value={targetFolder}
              options={folderPaths}
              onChange={setTargetFolder}
              personal={scope === "personal"}
            />
            <div className="memory-callout">
              <Pencil size={17} />
              Start in a private draft. Save changes updates the current version
              in its Markdown file.
            </div>
          </>
        );
      case "sources":
        return doc?.sources.length ? (
          <>
            <div className="memory-callout">
              <History size={17} />
              Source notes keep their original dates, even when current
              understanding changes.
            </div>
            {doc.sources.map((id, i) => {
              const source = available.find((d) => d.id === id);
              return (
                <div className="memory-source-card" key={id}>
                  <span className="memory-eyebrow">
                    Source {i + 1} · {source?.kind ?? "Unavailable"}
                  </span>
                  <h3>
                    {source?.title ?? "Source is not available in this scope"}
                  </h3>
                  <p>{source?.summary}</p>
                  {source && (
                    <Action
                      onClick={() => {
                        setSourceId(id);
                        setPanel("source");
                      }}
                    >
                      Read source <ArrowRight size={14} />
                    </Action>
                  )}
                </div>
              );
            })}
          </>
        ) : (
          <div className="memory-empty">
            <BookOpen />
            <h3>No sources attached</h3>
            <p>This document does not have linked evidence yet.</p>
          </div>
        );
      case "source":
        return selectedSource ? (
          <>
            <p>{selectedSource.summary}</p>
            <div className="memory-source-text">{selectedSource.body}</div>
            <Action onClick={() => openDoc(selectedSource.id)}>
              Open document <ArrowRight size={14} />
            </Action>
          </>
        ) : (
          <p>This source is not available in the current scope.</p>
        );
      case "history":
        return doc?.history.length ? (
          <div className="memory-timeline">
            {doc.history.map((version, i) => (
              <div key={`${version.at}-${i}`}>
                <strong>{version.reason}</strong>
                <p>{version.actor}</p>
                <small>{date(version.at)}</small>
                <details>
                  <summary>View recorded content</summary>
                  <pre>{version.body}</pre>
                </details>
              </div>
            ))}
          </div>
        ) : (
          <p>This draft has no accepted versions yet.</p>
        );
      case "details":
        return (
          <>
            <label className="memory-field">
              Type
              <input value={doc?.kind ?? "Document"} readOnly />
            </label>
            <MemoryFolderPicker
              value={targetFolder}
              options={folderPaths}
              onChange={setTargetFolder}
              personal={scope === "personal"}
            />
            <label className="memory-field">
              Tags
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Separate tags with commas"
              />
            </label>
            <label className="memory-field">
              Reviewer
              <input
                value={doc?.reviewer ?? state.owner ?? "Local operator"}
                readOnly
              />
            </label>
            <div className="memory-callout">
              <Info size={17} />
              Staff remain in People. The local operator can edit and review.
              Company MCP connections can only read or propose.
            </div>
            <label className="memory-field">
              Source documents
              <select
                multiple
                value={sourceIds}
                onChange={(e) =>
                  setSourceIds(
                    Array.from(e.target.selectedOptions, (o) => o.value),
                  )
                }
              >
                {available
                  .filter((d) => d.id !== doc?.id && !d.unpublished)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
              </select>
              <small>Select the documents supporting this knowledge.</small>
            </label>
            {doc && !doc.unpublished && (
              <Action
                disabled={busy}
                onClick={async () => {
                  if (
                    await mutate(
                      "archive",
                      {
                        id: doc.id,
                        revision: doc.revision,
                        archived: !doc.archived,
                      },
                      doc.archived
                        ? "Document restored."
                        : "Document archived.",
                    )
                  ) {
                    setPanel(null);
                    setFolder(doc.archived ? doc.folder : "Archived");
                  }
                }}
              >
                {doc.archived ? "Restore document" : "Archive document"}
              </Action>
            )}
            {doc?.original && (
              <Action
                onClick={() =>
                  window.location.assign(
                    originalMemoryUrl(companyId, scope, doc.id),
                  )
                }
              >
                <Download size={14} />
                Original file
              </Action>
            )}
          </>
        );
      case "access":
        return (
          <>
            <div className="memory-scope-stamp">
              <LockKeyhole size={16} />
              {scope === "personal"
                ? "Personal memory"
                : `${companyName} · company memory`}
            </div>
            <p>
              {scope === "personal"
                ? "Stored outside the company workspace for this operating-system user. Company assistant connections cannot search or read it."
                : "The local operator can read, edit and review. Each assistant connection has separate read or propose permission."}
            </p>
            <div className="memory-callout">
              <ShieldCheck size={17} />
              This is a local, single-user service. Other applications running
              as the same OS user can access local files. Named-user access and
              hosted permissions are not enabled.
            </div>
          </>
        );
      case "review":
        return proposal ? (
          <>
            <div className="memory-review-by">
              <span className="memory-avatar">C</span>
              <div>
                <strong>Proposed by {proposal.actor ?? "Assistant"}</strong>
                <small>For {doc?.reviewer ?? state.owner} to review</small>
              </div>
            </div>
            <p>{proposal.reason}</p>
            <h3>The change</h3>
            <span className="memory-diff-label">Current</span>
            <div className="memory-diff before">
              {proposal.before.replaceAll("**", "")}
            </div>
            <span className="memory-diff-label">Proposed</span>
            {editProposal ? (
              <label className="memory-field">
                Edit proposed text
                <textarea
                  value={proposalText}
                  onChange={(e) => setProposalText(e.target.value)}
                />
              </label>
            ) : (
              <div className="memory-diff after">
                {proposal.after.replaceAll("**", "")}
              </div>
            )}
            <h3>Where this came from</h3>
            <div className="memory-source-card">
              <h4>{pendingSource?.title ?? "Source unavailable"}</h4>
              <small>{pendingSource?.kind ?? "Source"}</small>

              <details>
                <summary>Read the full source</summary>
                <div className="memory-source-text">{pendingSource?.body}</div>
              </details>
            </div>
            <div className="memory-callout">
              <ShieldCheck size={17} />
              Accepting updates the Markdown document and records your review
              with this source. The earlier version stays in history.
            </div>
          </>
        ) : (
          <div className="memory-empty">
            <Check />
            <h3>No changes waiting</h3>
            <p>This document has no pending proposal.</p>
          </div>
        );
      case "upload":
        return (
          <>
            <div className="memory-upload">
              <Upload size={25} />
              <h3>Bring your documents into memory</h3>
              <p>Review the content before creating a draft.</p>
              <label className="memory-field">
                Choose files
                <input
                  type="file"
                  accept=".md,.txt,.pdf,.docx"
                  multiple
                  onChange={(e) => {
                    void readFiles(e.target.files);
                  }}
                />
              </label>
              <small>
                Markdown and text · up to 2 MB each
                <br />
                PDF and DOCX · up to 10 MB each. Scanned PDFs may need OCR.
              </small>
            </div>
            {reading && <p role="status">Reading files…</p>}
            {intake.length > 0 && (
              <>
                <label className="memory-field">
                  Selected file
                  <select
                    value={fileIndex}
                    onChange={(e) => setFileIndex(Number(e.target.value))}
                  >
                    {intake.map((item, index) => (
                      <option key={`${item.file.name}-${index}`} value={index}>
                        {item.file.name}
                      </option>
                    ))}
                  </select>
                </label>
                {intake[fileIndex]?.error ? (
                  <p className="memory-error">{intake[fileIndex].error}</p>
                ) : (
                  <>
                    <h3>Content preview</h3>
                    <pre className="memory-import-text">
                      {intake[fileIndex]?.body}
                    </pre>
                    <p>
                      Original file saved separately on this computer. Metadata
                      and protected history stay outside the visual editor.
                    </p>
                  </>
                )}
              </>
            )}
            <div className="memory-callout">
              <Info size={17} />
              Files are processed by your local Control Station service. Review
              the extracted text before saving.
            </div>
          </>
        );
      case "share":
        return (
          <>
            <div className="memory-scope-stamp">
              <LockKeyhole size={15} />
              From personal memory
            </div>
            <label className="memory-field">
              Contribution title
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="memory-field">
              Exact content to share
              <textarea
                className="memory-share-content"
                value={contribution}
                onChange={(e) => setContribution(e.target.value)}
              />
            </label>
            <div className="memory-callout">
              <Users size={17} />
              Destination: {companyName} → Knowledge. Company members are the
              intended audience. Only the text above is included.
            </div>
          </>
        );
      case "share-confirm":
        return (
          <>
            <div className="memory-scope-stamp">
              <Users size={16} />
              {companyName} members · Knowledge
            </div>
            <h3>{title}</h3>
            <div className="memory-source-text">{contribution}</div>
            <div className="memory-callout">
              <LockKeyhole size={17} />
              Your original note, private sources and personal history remain
              separate. This creates a company Markdown document containing only
              the reviewed text.
            </div>
          </>
        );
      case "discard":
        return (
          <p>
            Your current draft will be removed.{" "}
            {doc?.unpublished
              ? "This document has not been saved yet."
              : "The accepted version will stay unchanged."}
          </p>
        );
      case "source-code":
        return (
          <>
            <p>
              Read-only Markdown. Metadata and protected history are kept
              separately and included in downloads.
            </p>
            <pre className="memory-import-text">
              {doc ? exportMarkdown(doc, draft?.body ?? doc.body) : ""}
            </pre>
          </>
        );
      default:
        return null;
    }
  }
  function panelActions(): ReactNode {
    if (!panel) return null;
    if (panel === "new")
      return (
        <Action primary disabled={busy} onClick={() => void create(title)}>
          Create draft
        </Action>
      );
    if (panel === "review" && proposal)
      return (
        <>
          <Action
            disabled={busy}
            onClick={async () => {
              if (
                await mutate(
                  "review",
                  {
                    id: doc!.id,
                    proposalId: proposal.id,
                    decision: "dismissed",
                  },
                  "Proposal dismissed.",
                )
              )
                setPanel(null);
            }}
          >
            Dismiss
          </Action>
          <Action
            onClick={() => {
              setProposalText(proposal.after);
              setEditProposal(true);
            }}
          >
            Edit before accepting
          </Action>
          <Action
            primary
            disabled={busy}
            onClick={async () => {
              if (
                await mutate(
                  "review",
                  {
                    id: doc!.id,
                    proposalId: proposal.id,
                    decision: "accepted",
                    ...(editProposal ? { after: proposalText } : {}),
                  },
                  "Change accepted and recorded.",
                )
              )
                setPanel(null);
            }}
          >
            Accept change
          </Action>
        </>
      );
    if (panel === "details" && doc)
      return (
        <Action
          primary
          disabled={busy}
          onClick={async () => {
            if (
              await mutate(
                "details",
                {
                  id: doc.id,
                  revision: doc.revision,
                  folder: targetFolder,
                  tags: tags
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                  sources: sourceIds,
                },
                "Details saved.",
              )
            ) {
              setFolder(targetFolder);
              setPanel(null);
            }
          }}
        >
          Save details
        </Action>
      );
    if (panel === "upload")
      return (
        <Action
          primary
          disabled={
            busy || reading || !intake[fileIndex] || !!intake[fileIndex]?.error
          }
          onClick={() => {
            const f = intake[fileIndex];
            void create(f.file.name.replace(/\.[^.]+$/, ""), f.body ?? "", {
              importId: f.importId,
              frontmatter: f.frontmatter,
              protectedTail: f.protectedTail,
            });
          }}
        >
          Create draft from this file
        </Action>
      );
    if (panel === "share")
      return (
        <Action
          primary
          onClick={() => {
            if (!title.trim() || !contribution.trim())
              setError("Add a title and the exact contribution to share.");
            else {
              setError("");
              setPanel("share-confirm");
            }
          }}
        >
          Review contribution <ArrowRight size={14} />
        </Action>
      );
    if (panel === "share-confirm" && doc)
      return (
        <>
          <Action onClick={() => setPanel("share")}>Back</Action>
          <Action
            primary
            disabled={busy}
            onClick={async () => {
              const result = await mutate("share", {
                id: doc.id,
                title,
                body: contribution,
                confirmed: true,
              });
              if (result) {
                setPanel(null);
                openDoc(result.id, "company");
              }
            }}
          >
            Share contribution
          </Action>
        </>
      );
    if (panel === "discard" && doc)
      return (
        <Action
          disabled={busy}
          onClick={async () => {
            if (await mutate("discard", { id: doc.id })) {
              setPanel(null);
              setEditing(false);
              setMarkdownError("");
              if (doc.unpublished)
                window.location.assign(
                  scope === "personal" ? "#/personal-memory" : "#/memory",
                );
            }
          }}
        >
          Discard draft
        </Action>
      );
    return <Action onClick={() => setPanel(null)}>Done</Action>;
  }

  return (
    <section
      className="memory-workspace"
      aria-label={scope === "personal" ? "Personal memory" : "Company memory"}
    >
      {state.loading && <Loader label="Loading saved memory" />}
      {state.error && (
        <div className="memory-feedback error" role="alert">
          {state.error}{" "}
          <button
            onClick={() => void refreshMemory(companyId, scope).catch(() => {})}
          >
            Retry
          </button>
          <button
            onClick={() => {
              if (
                window.confirm(
                  "Reload the saved draft from disk? Unsynced text in this tab will be replaced. Download your draft first if you need to keep it.",
                )
              )
                void reloadSavedMemory(companyId, scope)
                  .then(() => {
                    setEditing(false);
                    setError("");
                  })
                  .catch(() => {});
            }}
          >
            Reload saved draft
          </button>
        </div>
      )}
      {scope === "personal" && (
        <div className="memory-private-bar">
          <LockKeyhole size={14} />
          <span>Personal memory · separate from {companyName}</span>
          {doc && (
            <Action
              disabled={!!doc.unpublished}
              onClick={() => openPanel("share")}
            >
              Share contribution <ArrowRight size={14} />
            </Action>
          )}
        </div>
      )}
      <div className="memory-layout">
        <aside
          className={`memory-tree ${mobileFolders ? "mobile-open" : ""}`}
          aria-label="Memory folders"
        >
          <div className="memory-tree-head">
            <div className="memory-tree-title">
              <h1>{scope === "personal" ? "Personal memory" : "Memory"}</h1>
              <div className="memory-add">
                <button
                  className="memory-button"
                  aria-expanded={addOpen}
                  aria-label="Add document or files"
                  onClick={() => setAddOpen(!addOpen)}
                >
                  <Plus size={14} />
                  Add
                </button>
                {addOpen && (
                  <div className="memory-add-menu">
                    <button onClick={() => openPanel("new")}>
                      <FileText size={15} />
                      New Document
                    </button>
                    <button onClick={() => openPanel("upload")}>
                      <Upload size={15} />
                      Upload Files
                    </button>
                  </div>
                )}
              </div>
              <button
                className="memory-icon memory-mobile"
                aria-label="Close folders"
                onClick={() => setMobileFolders(false)}
              >
                <X size={18} />
              </button>
            </div>
            <label className="memory-search">
              <Search size={15} />
              <input
                ref={inputRef}
                type="search"
                aria-label="Search memory"
                placeholder="Search memory"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>⌘ K</kbd>
            </label>
            <label className="memory-filter">
              <span className="sr-only">Filter memory</span>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All documents</option>
                <option value="Organisation">Organisations</option>
                <option value="Meeting note">Meeting notes</option>
                <option value="Client">Tag: Client</option>
              </select>
            </label>
            {pendingReviews.length > 0 && (
              <a
                className="memory-review-link"
                href={`${memoryUrl(scope, pendingReviews[0].documentId)}&review=1`}
                onClick={(event) => {
                  if (pendingReviews[0].documentId === doc?.id) {
                    event.preventDefault();
                    openPanel("review");
                  }
                }}
              >
                <span className="memory-review-dot" aria-hidden="true" />
                <span>
                  <strong>
                    {pendingReviews.length}{" "}
                    {pendingReviews.length === 1 ? "change" : "changes"} to
                    review
                  </strong>
                  <small>Proposed from recent work</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </a>
            )}
          </div>
          <div className="memory-tree-scroll">
            {isSearch ? (
              <>
                <div className="memory-tree-label">
                  {results.length} results · {scope}
                </div>
                {results.length ? (
                  results.map((d) => (
                    <a
                      className="memory-search-result"
                      key={d.id}
                      href={memoryUrl(scope, d.id)}
                      onClick={(event) => {
                        if (
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.shiftKey &&
                          !event.altKey
                        ) {
                          event.preventDefault();
                          openDoc(d.id);
                        }
                      }}
                    >
                      <strong>{d.title}</strong>
                      <small>{d.folder}</small>
                      <p>
                        {d.body
                          .slice(
                            Math.max(
                              0,
                              d.body
                                .toLowerCase()
                                .indexOf(query.toLowerCase()) - 25,
                            ),
                            Math.max(
                              0,
                              d.body
                                .toLowerCase()
                                .indexOf(query.toLowerCase()) - 25,
                            ) + 125,
                          )
                          .replace(/[#*]/g, "")}
                        …
                      </p>
                    </a>
                  ))
                ) : (
                  <div className="memory-empty">
                    <h3>No matching documents</h3>
                    <p>Try another term or clear your filters.</p>
                    <Action
                      onClick={() => {
                        setQuery("");
                        setFilter("");
                      }}
                    >
                      Clear search
                    </Action>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="memory-tree-label">
                  {scope === "company" ? "Folders" : "Your documents"}
                </div>
                {(scope === "company"
                  ? [
                      ...new Set([
                        ...folders,
                        ...available
                          .map((d) => d.folder.split("/")[0])
                          .filter((root) => root !== "Unfiled"),
                      ]),
                    ]
                  : ["Personal"]
                ).map((path) => renderFolder(path))}
                {scope === "company" && (
                  <>
                    <div className="memory-tree-label views">Views</div>
                    {["Unfiled", "Archived"].map((view) => {
                      const items = available.filter((d) =>
                        view === "Archived"
                          ? d.archived
                          : d.folder === "Unfiled" && !d.archived,
                      );
                      return (
                        <div key={view}>
                          <button
                            className="memory-folder"
                            aria-expanded={folder === view}
                            onClick={() => setFolder(view)}
                          >
                            {view === "Archived" ? (
                              <Archive size={15} />
                            ) : (
                              <Inbox size={15} />
                            )}
                            <span>{view}</span>
                            <small>{items.length}</small>
                          </button>
                          {folder === view &&
                            (items.length ? (
                              items.map(row)
                            ) : (
                              <p className="memory-tree-empty">
                                {view === "Archived"
                                  ? "No archived documents."
                                  : "Everything has a folder."}
                              </p>
                            ))}
                        </div>
                      );
                    })}
                  </>
                )}
              </>
            )}
          </div>
          <div className="memory-tree-foot">
            <LockKeyhole size={14} aria-hidden="true" />
            <span>
              {scope === "company"
                ? "Saved on this computer. Personal notes are kept separately."
                : `Private to you. Kept separately from ${companyName}.`}
            </span>
          </div>
        </aside>
        <main className="memory-document-area" aria-label="Memory document">
          <div className="memory-document-toolbar">
            <Action
              className="memory-mobile"
              onClick={() => setMobileFolders(true)}
            >
              <Folder size={15} />
              Folders
            </Action>
            <nav className="memory-location" aria-label="Document location">
              {doc ? (
                <>
                  {doc.folder.split("/").map((part, index) => (
                    <span key={`${part}-${index}`}>
                      {part}
                      <ChevronRight size={14} aria-hidden="true" />
                    </span>
                  ))}
                  <strong aria-current="page">{doc.title}</strong>
                </>
              ) : (
                <strong>
                  {scope === "personal" ? "Personal memory" : "Memory"}
                </strong>
              )}
            </nav>
            {doc && (
              <>
                <Action className="quiet" onClick={() => openPanel("access")}>
                  <LockKeyhole size={14} />
                  {scope === "personal" ? "Only you" : "Access"}
                </Action>
                <Action
                  className="quiet memory-wide"
                  onClick={() => openPanel("history")}
                >
                  <History size={15} />
                  History
                </Action>
                <Action
                  primary={editing}
                  disabled={
                    busy || !!state.loading || (editing && !!markdownError)
                  }
                  onClick={editing ? save : startEditing}
                >
                  {editing ? <Check size={14} /> : <Pencil size={14} />}
                  {editing ? "Save changes" : draft ? "Resume draft" : "Edit"}
                </Action>
              </>
            )}
          </div>
          {error && !panel && (
            <div className="memory-feedback error" role="alert">
              {error}
            </div>
          )}
          {notice && !panel && (
            <div className="memory-feedback" role="status">
              {notice}
            </div>
          )}
          {!doc ? (
            <div className="memory-empty large">
              <BookOpen />
              <h2>
                {requestedId
                  ? "Document unavailable"
                  : "A home for what you know"}
              </h2>
              <p>
                {requestedId
                  ? "This document is not available in the selected memory scope."
                  : "Create a document or bring in notes from a Markdown file."}
              </p>
              <Action primary onClick={() => openPanel("new")}>
                New Document
              </Action>
            </div>
          ) : (
            <article className="memory-document" ref={articleRef}>
              {editing ? (
                <label className="memory-title-field">
                  <span className="sr-only">Document title</span>
                  <input
                    value={draft?.title ?? doc.title}
                    onChange={(e) =>
                      editMemoryDraft(companyId, scope, doc.id, {
                        title: e.target.value,
                      })
                    }
                  />
                </label>
              ) : (
                <>
                  <h2>{doc.title}</h2>
                  {doc.summary && (
                    <p className="memory-subtitle">{doc.summary}</p>
                  )}
                </>
              )}
              <div className="memory-chips">
                {(editing || doc.unpublished) && (
                  <span className="memory-chip draft">Private draft</span>
                )}
                {doc.tags.map((tag) => (
                  <button
                    key={tag}
                    className="memory-chip"
                    onClick={() => openPanel("details")}
                  >
                    {tag}
                  </button>
                ))}
                {scope === "company" && (
                  <button
                    className="memory-reviewer"
                    onClick={() => openPanel("details")}
                  >
                    <span className="memory-avatar" aria-hidden="true">
                      {doc.reviewer.slice(0, 2).toUpperCase()}
                    </span>
                    Reviewer: {doc.reviewer}
                  </button>
                )}
              </div>
              {proposal && !editing && (
                <div className="memory-proposal">
                  <span className="memory-review-dot" aria-hidden="true" />
                  <div>
                    <strong>A change is waiting for your review</strong>
                    <small>
                      {proposal.reason ?? "Review an evidence-backed update"}
                    </small>
                  </div>
                  <Action primary onClick={() => openPanel("review")}>
                    Review change
                  </Action>
                </div>
              )}
              {editing ? (
                <div className="memory-edit-status">
                  <span>
                    <Check size={13} />
                    {state.saving
                      ? "Saving draft…"
                      : state.error
                        ? "Draft not synced — retained in this tab"
                        : "Draft saved privately"}
                  </span>
                  <button onClick={() => openPanel("source-code")}>
                    View source
                  </button>
                </div>
              ) : (
                <div className="memory-document-tabs">
                  <span>Document</span>
                  <button onClick={() => openPanel("sources")}>
                    Sources <small>{doc.sources.length}</small>
                  </button>
                  <button onClick={() => openPanel("details")}>
                    <Info size={13} />
                    Details
                  </button>
                </div>
              )}
              {markdownError ? (
                <div className="memory-error" role="alert">
                  <h3>This document needs a source review</h3>
                  <p>
                    The visual editor could not read some of its Markdown. The
                    original is retained and saving is disabled.
                  </p>
                  <details>
                    <summary>Technical detail</summary>
                    {markdownError}
                  </details>
                  <pre>{currentBody}</pre>
                  <Action
                    onClick={() =>
                      download(
                        `${doc.title}.md`,
                        exportMarkdown(doc, currentBody),
                      )
                    }
                  >
                    Download original Markdown
                  </Action>
                </div>
              ) : (
                <div
                  className={`memory-body ${editing ? "editing" : ""}`}
                  onClickCapture={handleLinks}
                >
                  <MemoryMarkdown
                    key={`${doc.id}-${editing ? "editing" : doc.revision}`}
                    body={currentBody}
                    editable={editing}
                    onChange={(body) =>
                      editMemoryDraft(companyId, scope, doc.id, { body })
                    }
                    onError={setMarkdownError}
                  />
                </div>
              )}
              {editing ? (
                <div className="memory-edit-footer">
                  <Action
                    onClick={() => {
                      setEditing(false);
                      setMarkdownError("");
                    }}
                  >
                    Finish later
                  </Action>
                  <Action onClick={() => openPanel("discard")}>
                    Discard draft
                  </Action>
                  <Action
                    onClick={() =>
                      download(
                        `${draft?.title ?? doc.title}.md`,
                        exportMarkdown(doc, draft?.body ?? doc.body),
                      )
                    }
                  >
                    <Download size={14} />
                    Download draft
                  </Action>
                </div>
              ) : (
                <>
                  <div className="memory-document-foot">
                    <span className="memory-avatar">
                      {doc.reviewer.slice(0, 2).toUpperCase()}
                    </span>
                    <span>
                      {doc.history[0]
                        ? `Updated ${date(doc.history[0].at)}`
                        : "Not saved yet"}
                    </span>
                    <button onClick={() => openPanel("history")}>
                      View history
                    </button>
                    <button
                      onClick={() =>
                        download(`${doc.title}.md`, exportMarkdown(doc))
                      }
                    >
                      <Download size={13} />
                      Markdown
                    </button>
                  </div>
                </>
              )}
            </article>
          )}
        </main>
      </div>
      <Sheet
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPanel(null);
            setError("");
          }
        }}
      >
        <SheetContent
          className={`memory-sheet ${panel === "review" || panel?.startsWith("share") ? "wide" : ""}`}
          finalFocus={openerRef}
        >
          <SheetHeader>
            <SheetTitle>{panel ? sheetTitles[panel] : "Memory"}</SheetTitle>
            <SheetDescription>
              {panel === "new" || panel === "upload"
                ? `${scope === "company" ? companyName : "Personal memory"} · local Markdown`
                : (doc?.title ?? "Memory")}
            </SheetDescription>
          </SheetHeader>
          <div className="memory-sheet-body">
            {error && (
              <div className="memory-error" role="alert">
                {error}
              </div>
            )}
            {panelBody()}
          </div>
          <div className="memory-sheet-footer">{panelActions()}</div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
