import { ArrowRight, BookOpen } from "lucide-react";
import { companyId } from "@/lib/brain";
import { useMemory } from "./memory-store";
import "./memory.css";
export function MemoryReviewNotice() {
  const state = useMemory(companyId);
  const proposals = state.proposals.filter((p) => p.status === "pending");
  if (!proposals.length) return null;
  return (
    <>
      {proposals.map((p) => (
        <aside className="memory-activity-preview" key={p.id}>
          <BookOpen size={17} />
          <div>
            <strong>Memory change awaiting review</strong>
            <p>
              {state.documents.find((d) => d.id === p.documentId)?.title} ·{" "}
              {p.reason}
            </p>
          </div>
          <a
            href={`#/memory?document=${encodeURIComponent(p.documentId)}&review=1`}
          >
            Review change <ArrowRight size={14} />
          </a>
        </aside>
      ))}
    </>
  );
}
