import { useContext } from "react";
import brain from "../../lib/brain";
import type { ObjectMention } from "./lifecycle-types";
import {
  referenceParts,
  referenceText,
  type ReferencePart,
} from "../../lib/entity-references.mjs";
import { ReferenceInput } from "../references/ReferenceInput";
import { ReferenceTag } from "../references/ReferenceText";
import { referenceCatalogue } from "../references/catalogue";
import { ReferenceContext } from "../references/reference-context";

export function EntityName({
  title,
  mentions = [],
  onEdit,
}: {
  title: string;
  mentions?: ObjectMention[];
  onEdit: () => void;
}) {
  const catalogue = referenceCatalogue();
  const parts = referenceParts(title).flatMap((part): ReferencePart[] => {
    if (part.object || !mentions.length) return [part];
    const output: ReferencePart[] = [];
    let text = part.text;
    while (text) {
      const match = mentions
        .map((m) => ({
          ...m,
          index: text.toLowerCase().indexOf(m.label.toLowerCase()),
        }))
        .filter((m) => m.index >= 0)
        .sort(
          (a, b) => a.index - b.index || b.label.length - a.label.length,
        )[0];
      if (!match || !match.label) {
        output.push({ text });
        break;
      }
      if (match.index) output.push({ text: text.slice(0, match.index) });
      output.push({
        text:
          brain.objects.find((o) => o.id === match.object)?.name ?? match.label,
        object: match.object,
      });
      text = text.slice(match.index + match.label.length);
    }
    return output;
  });
  return (
    <>
      {parts.map((part, i) => {
        const item =
          part.object &&
          catalogue.find(
            (o) => o.object === part.object && o.property === part.property,
          );
        return item ? (
          <ReferenceTag key={i} item={item} label={part.text} />
        ) : (
          <button
            type="button"
            className="process-title-fragment"
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
          >
            {part.text}
          </button>
        );
      })}
    </>
  );
}
export function EntityNameInput({
  value,
  mentions = [],
  onChange,
}: {
  value: string;
  mentions?: ObjectMention[];
  onChange: (value: string, mentions: ObjectMention[]) => void;
}) {
  const context = useContext(ReferenceContext);
  return (
    <div className="entity-name-editor">
      <label className="editor-field">
        <span>Name</span>
        <ReferenceInput
          label="Name"
          required
          source={context.source}
          value={value}
          onChange={(next) =>
            onChange(
              next,
              mentions.filter((m) =>
                referenceText(next)
                  .toLowerCase()
                  .includes(m.label.toLowerCase()),
              ),
            )
          }
        />
      </label>
    </div>
  );
}
