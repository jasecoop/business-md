import { openObjectContext } from "../objects/object-context";
import { Box, Braces } from "lucide-react";
import type { CSSProperties } from "react";
import { capitalise, referenceParts } from "../../lib/entity-references.mjs";
import { referenceCatalogue, type ReferenceOption } from "./catalogue";
import "./references.css";
export function ReferenceTag({
  item,
  label,
  link = true,
}: {
  item: ReferenceOption;
  label?: string;
  link?: boolean;
}) {
  const Icon = item.property ? Braces : Box;
  const content = (
    <>
      <Icon size={12} aria-hidden="true" />
      <span>{capitalise(label ?? item.label)}</span>
    </>
  );
  const style = { "--reference-color": item.color } as CSSProperties;
  return link ? (
    <a
      className="entity-reference"
      style={style}
      title={item.property ? `${item.objectName} property` : "Object"}
      href={`#/business-map/objects/${item.object}/${item.property ? `properties?property=${encodeURIComponent(item.property)}` : "overview"}`}
      onClick={(e) => {
        e.stopPropagation();
        if (
          e.button === 0 &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.shiftKey &&
          !e.altKey &&
          openObjectContext(e.currentTarget.getAttribute("href")!)
        )
          e.preventDefault();
      }}
    >
      {content}
    </a>
  ) : (
    <span className="entity-reference" style={style}>
      {content}
    </span>
  );
}
export function ReferenceText({
  text,
  links = true,
}: {
  text: string;
  links?: boolean;
}) {
  const catalogue = referenceCatalogue();
  return (
    <>
      {referenceParts(text).map((part, i) => {
        const item =
          part.object &&
          catalogue.find(
            (o) => o.object === part.object && o.property === part.property,
          );
        return item ? (
          <ReferenceTag key={i} item={item} label={part.text} link={links} />
        ) : (
          <span key={i}>{part.text}</span>
        );
      })}
    </>
  );
}
