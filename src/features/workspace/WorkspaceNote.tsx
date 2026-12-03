import { Info } from "lucide-react";

export function WorkspaceNote({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <details className="workspace-note">
      <summary aria-label="About this view" title="About this view">
        <Info size={16} />
      </summary>
      <p>{text}</p>
    </details>
  );
}
