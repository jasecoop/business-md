import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DefinitionText } from "../catalogue/DefinitionContent";
import type { WorkItem } from "./activity-types";
import { workTitle } from "./activity-model";

export function QuickWorkActions({
  work,
  mapping,
  readOnly,
  save,
  continuation,
}: {
  work: WorkItem;
  mapping?: WorkItem;
  readOnly: boolean;
  save: (payload: Record<string, unknown>) => Promise<unknown>;
  continuation: ReactNode;
}) {
  const [response, setResponse] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const proposal =
    work.draft?.status === "draft" &&
    work.draft.summary.trim() &&
    work.draft.body.trim()
      ? work.draft
      : null;
  const mappingPending = !!mapping && !mapping.clarification?.confirmed;
  async function submit(action: string, payload: Record<string, unknown>) {
    if (pending) return;
    setPending(action);
    setError("");
    try {
      await save({ ...payload, id: work.id });
      setResponse("");
      setPending(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save the decision. Please try again.",
      );
      setPending(null);
    }
  }
  return (
    <section
      className="activity-quick-work"
      aria-label={workTitle(work)}
      aria-busy={!!pending}
    >
      {work.parentId && <h4>{workTitle(work)}</h4>}
      {readOnly && (
        <p>Decisions can be saved from the local company workspace.</p>
      )}
      {work.attention && (
        <div className="activity-quick-question">
          <h4>Response needed</h4>
          <p>{work.attention}</p>
          {!readOnly && !work.mappingSource && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit("response", {
                  action: "resolve-input",
                  summary: response.trim(),
                });
              }}
            >
              <label htmlFor={`quick-response-${work.id}`}>Your response</label>
              <textarea
                id={`quick-response-${work.id}`}
                required
                maxLength={8000}
                value={response}
                disabled={!!pending}
                onChange={(event) => setResponse(event.target.value)}
                placeholder="Add the information or decision needed…"
              />
              <Button type="submit" disabled={!!pending || !response.trim()}>
                {pending === "response" ? "Saving…" : "Send response"}
              </Button>
            </form>
          )}
        </div>
      )}
      {proposal && (
        <div className="activity-quick-proposal">
          <h4>{proposal.title}</h4>
          <p>{proposal.summary}</p>
          <details className="activity-quick-details">
            <summary>Read proposal</summary>
            <DefinitionText body={proposal.body} />
          </details>
          <p>
            Approve adds this process to your library as a draft. Reject
            dismisses the proposal and keeps the work history.
          </p>
          {mappingPending && (
            <p>
              Process clarification needs to be confirmed before approval. You
              can still reject the proposal.
            </p>
          )}
          {!readOnly && (
            <div className="activity-quick-buttons">
              <Button
                disabled={!!pending || mappingPending}
                onClick={() =>
                  void submit("adopt", {
                    action: "proposal",
                    decision: "adopt",
                    title: proposal.title,
                    summary: proposal.summary,
                    body: proposal.body,
                  })
                }
              >
                {pending === "adopt" ? "Approving…" : "Approve"}
              </Button>
              <Button
                variant="outline"
                disabled={!!pending}
                onClick={() =>
                  void submit("dismiss", {
                    action: "proposal",
                    decision: "dismiss",
                    title: proposal.title,
                    summary: proposal.summary,
                    body: proposal.body,
                  })
                }
              >
                {pending === "dismiss" ? "Rejecting…" : "Reject"}
              </Button>
            </div>
          )}
        </div>
      )}
      {((!proposal && (!work.attention || work.mappingSource)) ||
        mappingPending) && (
        <div className="activity-quick-continuation">
          <p>
            {work.mappingSource || mappingPending
              ? "Continue with AI to answer the process questions and record the clarification."
              : "This work needs a follow-up or a recorded check. Continue from the saved context."}
          </p>
          {continuation}
        </div>
      )}
      {error && (
        <p role="alert" className="work-error">
          {error}
        </p>
      )}
    </section>
  );
}
