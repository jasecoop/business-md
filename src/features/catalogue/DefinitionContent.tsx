import { ReferenceText } from "../references/ReferenceText";
import brain, { companyId, hosted } from "../../lib/brain.ts";

export function Source({ path }: { path: string }) {
  const doc = brain.documents.find((d) => d.source === path);
  return (
    <details className="definition-source">
      <summary>Markdown source</summary>
      <p>
        {hosted ? (
          <a
            href={`/documents.html?${new URLSearchParams({ company: companyId, path })}`}
          >
            {path}
          </a>
        ) : (
          path
        )}
      </p>
      <pre>{doc?.raw}</pre>
    </details>
  );
}
export function DefinitionText({ body }: { body: string }) {
  return (
    <div className="definition-body">
      {body
        .split(/\n\s*\n/)
        .filter((block) => !block.startsWith("# "))
        .map((block, i) => (
          <p key={i}>
            <ReferenceText text={block} />
          </p>
        ))}
    </div>
  );
}
