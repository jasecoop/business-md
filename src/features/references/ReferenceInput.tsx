import { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { Box, Braces } from "lucide-react";
import {
  capitalise,
  referenceLink,
  referenceParts,
  referenceText,
} from "../../lib/entity-references.mjs";
import { ReferenceContext } from "./reference-context";
import { referenceCatalogue, type ReferenceOption } from "./catalogue";
import "./references.css";

function serialize(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node instanceof HTMLElement && node.dataset.reference)
    return node.dataset.reference;
  if (node.nodeName === "BR") return "\n";
  return [...node.childNodes].map(serialize).join("");
}
function renderValue(element: HTMLElement, value: string) {
  const catalogue = referenceCatalogue();
  element.replaceChildren();
  for (const part of referenceParts(value)) {
    const item =
      part.object &&
      catalogue.find(
        (o) => o.object === part.object && o.property === part.property,
      );
    if (!item) {
      element.append(document.createTextNode(part.raw ?? part.text));
      continue;
    }
    const chip = document.createElement("span");
    chip.contentEditable = "false";
    chip.className = "entity-reference";
    chip.dataset.reference = part.raw;
    chip.style.setProperty("--reference-color", item.color);
    chip.title = item.property ? `${item.objectName} property` : "Object";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [key, val] of Object.entries({
      width: "12",
      height: "12",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.8",
      "aria-hidden": "true",
    }))
      icon.setAttribute(key, val);
    const path = document.createElementNS(icon.namespaceURI, "path");
    path.setAttribute(
      "d",
      item.property
        ? "M8 3H6v7l-3 2 3 2v7h2M16 3h2v7l3 2-3 2v7h-2"
        : "M12 3 3 8v9l9 5 9-5V8L12 3ZM3 8l9 5 9-5M12 13v9M7 5.8l10 5.5",
    );
    icon.append(path);
    const label = document.createElement("span");
    label.textContent = capitalise(part.text);
    chip.append(icon, label);
    element.append(chip);
  }
  if (!element.lastChild || element.lastChild instanceof HTMLElement)
    element.append(document.createTextNode(""));
}
function caretOffset(element: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !element.contains(selection.anchorNode))
    return serialize(element).length;
  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(element);
  range.setEnd(selection.focusNode!, selection.focusOffset);
  return serialize(range.cloneContents()).length;
}
function placeCaret(element: HTMLElement, offset: number) {
  const range = document.createRange();
  let remaining = offset;
  for (const node of element.childNodes) {
    const length = serialize(node).length;
    if (remaining <= length) {
      if (node.nodeType === Node.TEXT_NODE)
        range.setStart(node, Math.min(remaining, length));
      else if (remaining === 0) range.setStartBefore(node);
      else range.setStartAfter(node);
      range.collapse(true);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      return;
    }
    remaining -= length;
  }
  range.selectNodeContents(element);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}
export function ReferenceInput({
  value,
  onChange,
  label,
  multiline = false,
  required = false,
  placeholder = "Type @ to reference an object or property",
  source: sourceOverride,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  multiline?: boolean;
  required?: boolean;
  placeholder?: string;
  source?: string;
}) {
  const context = useContext(ReferenceContext),
    source = sourceOverride ?? context.source;
  const ref = useRef<HTMLDivElement>(null),
    composing = useRef(false);
  const id = useId();
  const [query, setQuery] = useState<string | null>(null),
    [active, setActive] = useState(0);
  const matchRange = useRef<[number, number]>([0, 0]);
  const past = useRef<string[]>([]),
    future = useRef<string[]>([]),
    latest = useRef(value);
  useLayoutEffect(() => {
    if (ref.current && serialize(ref.current) !== value)
      renderValue(ref.current, value);
    latest.current = value;
  }, [value]);
  const options = referenceCatalogue()
    .filter((item) =>
      `${item.label} ${item.objectName} ${item.department} ${item.property ?? ""}`
        .toLowerCase()
        .includes((query ?? "").toLowerCase()),
    )
    .slice(0, 40);
  function updateQuery() {
    if (composing.current || !ref.current) return;
    const text = serialize(ref.current),
      caret = caretOffset(ref.current);
    const match = text.slice(0, caret).match(/(?:^|[\s(])@([^@\n[\]]{0,70})$/);
    setQuery(match ? match[1] : null);
    setActive(0);
    if (match) matchRange.current = [caret - match[1].length - 1, caret];
  }
  function emit(next: string) {
    if (next !== latest.current) {
      past.current.push(latest.current);
      past.current = past.current.slice(-60);
      future.current = [];
      latest.current = next;
      onChange(next);
    }
  }
  function replace(next: string, caret: number) {
    emit(next);
    renderValue(ref.current!, next);
    ref.current!.focus();
    placeCaret(ref.current!, caret);
  }
  function choose(item: ReferenceOption) {
    const text = serialize(ref.current!),
      [start, end] = matchRange.current;
    const token = referenceLink(item, source);
    replace(
      text.slice(0, start) + token + " " + text.slice(end),
      start + token.length + 1,
    );
    setQuery(null);
  }
  function insertText(text: string) {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !ref.current?.contains(selection.anchorNode))
      return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(
      multiline ? text : text.replace(/\n/g, " "),
    );
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    emit(serialize(ref.current));
    updateQuery();
  }
  return (
    <div
      className="reference-editor"
      onClick={(event) => {
        // A wrapping label otherwise forwards the click to the validation input.
        // The contenteditable has already placed its caret on pointer down.
        if (event.target instanceof Node && ref.current?.contains(event.target))
          event.preventDefault();
      }}
    >
      <div
        ref={ref}
        className={`reference-input ${multiline ? "is-multiline" : ""}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={label}
        aria-multiline={multiline}
        aria-required={required}
        aria-autocomplete="list"
        aria-controls={query === null ? undefined : `${id}-list`}
        aria-expanded={query !== null}
        aria-activedescendant={
          query !== null && options[active] ? `${id}-${active}` : undefined
        }
        data-placeholder={placeholder}
        onInput={() => {
          if (!composing.current) {
            emit(serialize(ref.current!));
            updateQuery();
          }
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          emit(serialize(ref.current!));
          updateQuery();
        }}
        onMouseUp={updateQuery}
        onKeyUp={(event) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
            updateQuery();
        }}
        onBlur={() => setQuery(null)}
        onPaste={(event) => {
          event.preventDefault();
          insertText(event.clipboardData.getData("text/plain"));
        }}
        onDrop={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (
            (event.metaKey || event.ctrlKey) &&
            ["z", "y"].includes(event.key.toLowerCase())
          ) {
            event.preventDefault();
            const redo = event.shiftKey || event.key.toLowerCase() === "y",
              history = redo ? future.current : past.current;
            const next = history.pop();
            if (next !== undefined) {
              (redo ? past.current : future.current).push(latest.current);
              latest.current = next;
              onChange(next);
              renderValue(ref.current!, next);
              placeCaret(ref.current!, next.length);
            }
            setQuery(null);
            return;
          }
          if (query !== null) {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setQuery(null);
              return;
            }
            if (["ArrowDown", "ArrowUp"].includes(event.key)) {
              event.preventDefault();
              setActive(
                (n) =>
                  (n + (event.key === "ArrowDown" ? 1 : -1) + options.length) %
                  Math.max(1, options.length),
              );
              return;
            }
            if (event.key === "Enter" && options[active]) {
              event.preventDefault();
              choose(options[active]);
              return;
            }
          }
          if (event.key === "Enter") {
            event.preventDefault();
            if (multiline) insertText("\n");
            else ref.current?.closest("form")?.requestSubmit();
          }
        }}
      />
      <input
        className="reference-validation"
        tabIndex={-1}
        aria-hidden="true"
        required={required}
        value={referenceText(value)}
        onChange={() => {}}
        onFocus={() => ref.current?.focus()}
        onInvalid={() => {
          ref.current?.focus();
        }}
      />
      {query !== null && (
        <div
          className="reference-picker"
          id={`${id}-list`}
          role="listbox"
          aria-label="Objects and properties"
        >
          {!options.length && <p>No matching objects or properties.</p>}
          {options.map((item, index) => {
            const Icon = item.property ? Braces : Box;
            return (
              <button
                type="button"
                role="option"
                aria-selected={active === index}
                id={`${id}-${index}`}
                key={item.key}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
              >
                <Icon size={16} />
                <span>
                  {item.label}
                  <small>{item.property ? "Property" : "Object"}</small>
                </span>
                <span
                  className="reference-department"
                  style={{
                    background: `color-mix(in srgb, ${item.color} 20%, white)`,
                  }}
                >
                  {item.department}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
