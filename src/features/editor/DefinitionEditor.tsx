import { ReferenceInput } from "../references/ReferenceInput";
import { ReferenceContext } from "../references/reference-context";
import { referenceText } from "../../lib/entity-references.mjs";
import { companyId, scopedKey, snapshotUrl } from "../../lib/brain.ts";
import { useContext, useEffect, useRef, useState } from "react";
import { Plus, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import snapshot from "../../lib/brain.ts";
import "./editor.css";

type Kind =
  | "tool"
  | "person"
  | "process"
  | "process-step"
  | "object"
  | "property"
  | "local-property"
  | "binding"
  | "relationship"
  | "action";
type Config = { kind: Kind; id?: string; object?: string };
type Fields = Record<string, unknown>;
type Doc = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  body: string;
  [key: string]: unknown;
};
type Data = {
  revision: string;
  documents: Doc[];
  objects: {
    id: string;
    name: string;
    properties: {
      id: string;
      name: string;
      type: string;
      options: string[];
      primaryKey: boolean;
    }[];
  }[];
  groups: { id: string; name: string }[];
};
type Draft = {
  config: Config;
  mode: "edit" | "create";
  kind: Kind;
  id: string;
  object: string;
  revision: string;
  fields: Fields;
  attachObject: string;
  attachId: string;
  attachRequired: boolean;
  ref: string;
  required: boolean;
};
const storeKey = scopedKey("control-station.definition-draft.v1");
const types = [
  "text",
  "number",
  "integer",
  "decimal",
  "boolean",
  "date",
  "datetime",
  "enum",
];
const names: Record<Kind, string> = {
  tool: "tool",
  person: "person",
  process: "process",
  "process-step": "process step",
  object: "object",
  property: "shared property",
  "local-property": "property",
  binding: "property binding",
  relationship: "link type",
  action: "action",
};
const rows = (value: unknown): Fields[] =>
  Array.isArray(value) ? (value as Fields[]) : [];
const str = (value: unknown) =>
  value === undefined || value === null ? "" : String(value);
const slug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
function fresh(config: Config, data: Data): Draft {
  const doc = data.documents.find(
    (d) => d.id === config.id && d.kind === config.kind,
  );
  const binding =
    config.kind === "local-property"
      ? rows(
          data.documents.find((d) => d.id === config.object)?.properties,
        ).find((p) => p.id === config.id)
      : undefined;
  let fields: Fields = doc
    ? { ...doc }
    : binding
      ? { ...binding }
      : { title: "", summary: "", body: "" };
  if (config.kind === "tool")
    fields._processes = data.documents
      .filter(
        (d) =>
          d.kind === "process" &&
          Array.isArray(d.tools) &&
          d.tools.includes(config.id),
      )
      .map((d) => d.id);
  if (!doc && !binding) {
    if (config.kind === "process")
      fields = {
        ...fields,
        definition_stage: "discovery",
        group: null,
        owner: null,
        purpose: "",
        trigger: { kind: "manual", description: "" },
        prerequisites: "",
        exceptions: "",
        controls: "",
        clarification: "",
        tools: [],
        steps: [],
        transitions: [],
      };
    if (config.kind === "tool") fields = { ...fields, url: "" };
    if (config.kind === "person")
      fields = {
        ...fields,
        group: data.groups[0]?.id ?? "",
        role: "",
        email: "",
      };
    if (config.kind === "object")
      fields = {
        ...fields,
        group: data.groups[0]?.id ?? "",
        properties: [
          {
            id: "id",
            title: "ID",
            type: "text",
            required: true,
            primary_key: true,
          },
        ],
      };
    if (config.kind === "property")
      fields = { ...fields, data_type: "text", options: [] };
    if (config.kind === "local-property")
      fields = {
        title: "",
        description: "",
        type: "text",
        required: false,
        primary_key: false,
      };
    if (config.kind === "relationship")
      fields = {
        ...fields,
        from: "",
        to: "",
        cardinality: "one-to-many",
        backing: {
          object: "",
          property: "",
          target_object: "",
          target_property: "",
        },
      };
    if (config.kind === "action")
      fields = {
        ...fields,
        object: config.object ?? "",
        review: "human",
        parameters: [],
        preconditions: [{ property: "", equals: "" }],
        effects: [{ property: "", set: "" }],
        checks: [],
      };
  }
  return {
    config,
    mode: config.id ? "edit" : "create",
    kind: config.kind,
    id: config.id ?? "",
    object: config.object ?? "",
    revision: data.revision,
    fields,
    attachObject: "",
    attachId: "",
    attachRequired: false,
    ref: "",
    required: false,
  };
}
function getStored(): Draft | null {
  try {
    let raw = sessionStorage.getItem(storeKey);
    if (!raw && companyId === "footwear-example") {
      raw = sessionStorage.getItem("control-station.definition-draft.v1");
      if (raw) {
        sessionStorage.setItem(storeKey, raw);
        sessionStorage.removeItem("control-station.definition-draft.v1");
      }
    }
    return JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
}
export function openDefinitionEditor(config: Config) {
  window.dispatchEvent(new CustomEvent("edit-definition", { detail: config }));
}
export function EditorButton({
  kind,
  id,
  object,
  label,
  small = false,
}: {
  kind: Kind;
  id?: string;
  object?: string;
  label?: string;
  small?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={id ? "outline" : "default"}
      size={small ? "sm" : "default"}
      onClick={() => openDefinitionEditor({ kind, id, object })}
    >
      {id ? <Pencil size={14} /> : <Plus size={14} />}
      <span>{label ?? `${id ? "Edit" : "New"} ${names[kind]}`}</span>
    </Button>
  );
}
function Field({
  label,
  value,
  onChange,
  required = false,
  readOnly = false,
  multiline = false,
  options,
  hint,
  type = "text",
}: {
  label: string;
  value: unknown;
  onChange: (value: string) => void;
  required?: boolean;
  readOnly?: boolean;
  multiline?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  type?: string;
}) {
  const references = useContext(ReferenceContext);
  return (
    <label className="editor-field">
      <span>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </span>
      {options ? (
        <select
          disabled={readOnly}
          value={str(value)}
          onChange={(e) => onChange(e.target.value)}
          required={required}
        >
          {!options.some((option) => option.value === "") && (
            <option value="">Choose…</option>
          )}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : references.enabled &&
        !readOnly &&
        type === "text" &&
        !["Stable ID", "Field ID"].includes(label) ? (
        <ReferenceInput
          label={label}
          value={str(value)}
          onChange={onChange}
          required={required}
          multiline={multiline}
        />
      ) : multiline ? (
        <textarea
          value={str(value)}
          onChange={(e) => onChange(e.target.value)}
          rows={4}
          required={required}
        />
      ) : (
        <input
          type={type}
          value={str(value)}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          readOnly={readOnly}
        />
      )}{" "}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function Check({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="editor-check">
      <input
        type="checkbox"
        checked={!!value}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

export function DefinitionEditor() {
  const errorRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Data>(snapshot as unknown as Data);
  const [draft, setDraft] = useState<Draft | null>(getStored);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const [notice, setNotice] = useState(
    () => sessionStorage.getItem(scopedKey("control-station.saved")) ?? "",
  );
  const change = (next: Draft | null) => {
    setDraft(next);
    if (next) sessionStorage.setItem(storeKey, JSON.stringify(next));
    else sessionStorage.removeItem(storeKey);
  };
  useEffect(() => {
    const open = async (event: Event) => {
      const config = (event as CustomEvent<Config>).detail;
      setError("");
      setConflict(false);
      try {
        const response = await fetch(snapshotUrl());
        if (!response.ok)
          throw new Error(
            "Editing is available on the local development server.",
          );
        const latest = (await response.json()) as Data;
        setData(latest);
        change(fresh(config, latest));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        change(fresh(config, snapshot as unknown as Data));
      }
    };
    window.addEventListener("edit-definition", open);
    return () => window.removeEventListener("edit-definition", open);
  }, []);
  const dismiss = () => {
    if (saving) return;
    change(null);
    setError("");
  };
  if (!draft)
    return notice ? (
      <div className="editor-saved" role="status">
        {notice}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss saved message"
          onClick={() => {
            setNotice("");
            sessionStorage.removeItem(scopedKey("control-station.saved"));
          }}
        >
          <X size={14} />
        </Button>
      </div>
    ) : null;
  const set = (key: string, value: unknown) =>
    change({ ...draft, fields: { ...draft.fields, [key]: value } });
  const top = (key: keyof Draft, value: unknown) =>
    change({ ...draft, [key]: value });
  const f = draft.fields;
  const objectOptions = data.objects.map((o) => ({
    value: o.id,
    label: o.name,
  }));
  const shared = data.documents
    .filter((d) => d.kind === "property")
    .map((d) => ({ value: d.id, label: d.title }));
  const typeOptions = types.map((t) => ({
    value: t,
    label: t.charAt(0).toUpperCase() + t.slice(1),
  }));
  const currentProperties = (id: string) =>
    data.objects.find((o) => o.id === id)?.properties ?? [];
  const updateRow = (key: string, index: number, patch: Fields) =>
    set(
      key,
      rows(f[key]).map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const typeFields = (
    value: Fields,
    onChange: (patch: Fields) => void,
    key = "type",
  ) => (
    <>
      <Field
        label="Type"
        required
        value={value[key]}
        onChange={(type) =>
          onChange({
            [key]: type,
            ...(type !== "text" && "min_length" in value
              ? { min_length: undefined }
              : {}),
          })
        }
        options={typeOptions}
      />
      {value[key] === "enum" && (
        <Field
          label="Allowed values (one per line)"
          required
          multiline
          value={Array.isArray(value.options) ? value.options.join("\n") : ""}
          onChange={(text) =>
            onChange({ options: text.split("\n").filter(Boolean) })
          }
        />
      )}
    </>
  );
  const setTitle = (title: string) =>
    change({
      ...draft,
      id:
        draft.mode === "create" &&
        (!draft.id || draft.id === slug(referenceText(f.title)))
          ? slug(referenceText(title))
          : draft.id,
      fields: { ...f, title },
    });
  const backing = (f.backing ?? {}) as Fields;
  function setEndpoints(patch: Fields) {
    if (!draft) return;
    const next = { ...f, ...patch };
    const forward = next.cardinality !== "many-to-one";
    const source = str(forward ? next.to : next.from),
      target = str(forward ? next.from : next.to);
    change({
      ...draft,
      fields: {
        ...next,
        backing: {
          object: source,
          property: "",
          target_object: target,
          target_property:
            currentProperties(target).find((p) => p.primaryKey)?.id ?? "",
        },
      },
    });
  }
  function convertValue(object: string, property: string, value: unknown) {
    const type = currentProperties(object).find((p) => p.id === property)?.type;
    if (["number", "integer", "decimal"].includes(type ?? "")) {
      if (str(value).trim() === "" || !Number.isFinite(Number(value)))
        throw new Error(`Enter a number for ${property}.`);
      return Number(value);
    }
    if (type === "boolean") {
      if (!["true", "false"].includes(str(value)))
        throw new Error(`Choose true or false for ${property}.`);
      return str(value) === "true";
    }
    return str(value);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError("");
    setConflict(false);
    try {
      const fields = { ...draft.fields };
      if (draft.kind === "action")
        for (const [key, valueKey] of [
          ["preconditions", "equals"],
          ["effects", "set"],
        ])
          fields[key] = rows(fields[key]).map((row) => ({
            ...row,
            [valueKey]: convertValue(
              str(fields.object),
              str(row.property),
              row[valueKey],
            ),
          }));
      const payload = {
        company: companyId,
        revision: draft.revision,
        mode: draft.mode,
        kind: draft.kind,
        id: draft.id,
        object: draft.object,
        fields,
        ...(draft.kind === "tool"
          ? { processes: fields._processes ?? [] }
          : {}),
        ref: draft.ref,
        required: draft.required,
        ...(draft.attachObject
          ? {
              attach: {
                object: draft.attachObject,
                id: draft.attachId,
                required: draft.attachRequired,
              },
            }
          : {}),
      };
      const response = await fetch("/api/brain/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        throw new Error(result.error ?? "Could not save.");
      }
      change(null);
      sessionStorage.setItem(scopedKey("control-station.saved"), "Saved");
      if (draft.kind === "process" && draft.mode === "create")
        window.location.hash = `/processes/${draft.id}`;
      if (draft.kind === "object")
        window.location.hash = `/business-map/objects/${draft.id}/overview`;
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }
  return (
    <ReferenceContext.Provider
      value={{
        enabled: ["process", "process-step"].includes(draft.kind),
        source: str(f.source) || `processes/${draft.id}/process.md`,
      }}
    >
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
      >
        <SheetContent className="definition-editor" showCloseButton={false}>
          <SheetHeader>
            <div className="editor-heading">
              <SheetTitle>
                {draft.kind === "process" && draft.mode === "edit"
                  ? "Edit process and department"
                  : `${draft.mode === "edit" ? "Edit" : "New"} ${names[draft.kind]}`}
              </SheetTitle>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close editor"
                disabled={saving}
                onClick={dismiss}
              >
                <X />
              </Button>
            </div>
            <SheetDescription>
              Update the details, then save your changes.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={save} className="editor-form">
            <div className="editor-fields">
              {draft.mode === "create" &&
                ["local-property", "property", "binding"].includes(
                  draft.kind,
                ) && (
                  <Field
                    label="Property definition"
                    value={draft.kind}
                    options={[
                      {
                        value: "local-property",
                        label: "Specific to one object",
                      },
                      { value: "property", label: "New shared property" },
                      {
                        value: "binding",
                        label: "Use an existing shared property",
                      },
                    ]}
                    onChange={(kind) =>
                      change(
                        fresh(
                          { kind: kind as Kind, object: draft.object },
                          data,
                        ),
                      )
                    }
                  />
                )}
              {["local-property", "binding"].includes(draft.kind) && (
                <Field
                  label="Object"
                  required
                  readOnly={draft.mode === "edit"}
                  value={draft.object}
                  options={objectOptions}
                  onChange={(object) => top("object", object)}
                />
              )}
              {draft.kind === "binding" ? (
                <Field
                  label="Shared property"
                  required
                  value={draft.ref}
                  onChange={(ref) => top("ref", ref)}
                  options={shared}
                />
              ) : (
                <Field
                  label="Name"
                  required
                  value={f.title}
                  onChange={setTitle}
                />
              )}
              {draft.kind !== "process" && (
                <Field
                  label={
                    ["local-property", "binding"].includes(draft.kind)
                      ? "Field ID"
                      : "Stable ID"
                  }
                  required
                  value={draft.id}
                  readOnly={draft.mode === "edit"}
                  onChange={(id) => top("id", id)}
                  hint={
                    draft.mode === "edit"
                      ? "The ID stays fixed so references keep working."
                      : "Lowercase letters, numbers and hyphens."
                  }
                />
              )}
              {!["local-property", "binding"].includes(draft.kind) && (
                <Field
                  label="Summary"
                  required
                  multiline
                  value={f.summary}
                  onChange={(value) => set("summary", value)}
                />
              )}
              {draft.kind === "person" && (
                <>
                  <Field
                    label="Department"
                    required
                    value={f.group}
                    options={data.groups.map((g) => ({
                      value: g.id,
                      label: g.name,
                    }))}
                    onChange={(value) => set("group", value)}
                  />
                  <Field
                    label="Role"
                    value={f.role}
                    onChange={(value) => set("role", value)}
                    hint="Optional — use their role in the business."
                  />
                  <Field
                    label="Email"
                    type="email"
                    value={f.email}
                    onChange={(value) => set("email", value)}
                  />
                </>
              )}
              {draft.kind === "tool" && (
                <>
                  <Field
                    label="Tool URL"
                    type="url"
                    value={f.url}
                    onChange={(value) => set("url", value)}
                    hint="Optional — a link to the tool, without credentials."
                  />
                  <fieldset className="editor-row">
                    <legend>Used in processes</legend>
                    {data.documents
                      .filter((d) => d.kind === "process")
                      .map((p) => (
                        <Check
                          key={p.id}
                          label={p.title}
                          value={
                            Array.isArray(f._processes) &&
                            f._processes.includes(p.id)
                          }
                          onChange={(checked) =>
                            set(
                              "_processes",
                              checked
                                ? [
                                    ...(Array.isArray(f._processes)
                                      ? f._processes
                                      : []),
                                    p.id,
                                  ]
                                : (Array.isArray(f._processes)
                                    ? f._processes
                                    : []
                                  ).filter((id) => id !== p.id),
                            )
                          }
                        />
                      ))}
                    <p className="editor-info">
                      Choose the processes that use this tool. This tool has one
                      definition, wherever it is used.
                    </p>
                  </fieldset>
                </>
              )}
              {draft.kind === "process-step" && (
                <>
                  <Field
                    label="Responsible role"
                    required
                    value={f.responsible}
                    onChange={(responsible) => set("responsible", responsible)}
                  />
                  <p className="editor-info">
                    These instructions support the process. State changes and
                    action bindings are defined in Edit process.
                  </p>
                  {(["inputs", "outputs"] as const).map((key) => {
                    const parent = data.documents.find(
                      (doc) =>
                        doc.kind === "process" &&
                        Array.isArray(doc.steps) &&
                        doc.steps.includes(draft.id),
                    );
                    const sipoc = (parent?.sipoc ?? {}) as Fields;
                    return (
                      <fieldset className="editor-row" key={key}>
                        <legend>
                          {key === "inputs"
                            ? "Inputs used"
                            : "Outputs produced"}
                        </legend>
                        {rows(sipoc[key]).map((card) => (
                          <Check
                            key={str(card.id)}
                            label={str(card.title)}
                            value={
                              Array.isArray(f[key]) && f[key].includes(card.id)
                            }
                            onChange={(checked) =>
                              set(
                                key,
                                checked
                                  ? [
                                      ...(Array.isArray(f[key]) ? f[key] : []),
                                      card.id,
                                    ]
                                  : (Array.isArray(f[key])
                                      ? f[key]
                                      : []
                                    ).filter((id) => id !== card.id),
                              )
                            }
                          />
                        ))}
                      </fieldset>
                    );
                  })}
                </>
              )}
              {draft.kind === "process" && (
                <>
                  <Field
                    label="Responsible department"
                    value={f.group}
                    options={[
                      { value: "", label: "Not assigned" },
                      ...data.groups.map((g) => ({
                        value: g.id,
                        label: g.name,
                      })),
                    ]}
                    onChange={(group) => set("group", group || null)}
                  />
                  <p className="editor-info">
                    The responsible department sets this process’s colour
                    wherever it appears. Other departments can still
                    participate.
                  </p>
                  <Field
                    label="Accountable owner"
                    value={f.owner}
                    onChange={(owner) => set("owner", owner || null)}
                  />
                  <p className="editor-info">
                    Define when this process starts using a Start / trigger
                    element on its map.
                  </p>
                  <details className="editor-guidance">
                    <summary>
                      Additional guidance <span>Optional</span>
                    </summary>
                    <div className="editor-fields">
                      {[
                        ["purpose", "Purpose or outcome notes"],
                        ["prerequisites", "Before you begin"],
                        ["exceptions", "Exceptions and escalation"],
                        ["controls", "Controls and evidence"],
                        ["clarification", "Open questions"],
                        ["body", "Supporting notes"],
                      ].map(([key, label]) => (
                        <Field
                          key={key}
                          label={label}
                          multiline
                          value={f[key]}
                          onChange={(value) => set(key, value)}
                        />
                      ))}
                      {!!str((f.trigger as Fields)?.description) && (
                        <p className="editor-info">
                          Previous start notes:{" "}
                          {str((f.trigger as Fields)?.description)}
                        </p>
                      )}
                    </div>
                  </details>
                  <fieldset className="editor-row">
                    <legend>Tools used</legend>
                    <p className="editor-field">
                      <small>Select from your company’s Tools list.</small>
                    </p>
                    {data.documents
                      .filter((d) => d.kind === "tool")
                      .map((tool) => (
                        <Check
                          key={tool.id}
                          label={tool.title}
                          value={
                            Array.isArray(f.tools) && f.tools.includes(tool.id)
                          }
                          onChange={(checked) =>
                            set(
                              "tools",
                              checked
                                ? [
                                    ...(Array.isArray(f.tools) ? f.tools : []),
                                    tool.id,
                                  ]
                                : (Array.isArray(f.tools)
                                    ? f.tools
                                    : []
                                  ).filter((id) => id !== tool.id),
                            )
                          }
                        />
                      ))}
                    {!data.documents.some((d) => d.kind === "tool") && (
                      <p className="editor-info">
                        Add a tool from Tools, then link it to this process.
                      </p>
                    )}
                  </fieldset>
                </>
              )}
              {draft.kind === "object" && (
                <>
                  <Field
                    label="Department"
                    required
                    value={f.group}
                    options={data.groups.map((g) => ({
                      value: g.id,
                      label: g.name,
                    }))}
                    onChange={(value) => set("group", value)}
                  />
                  <h3>Properties</h3>
                  {rows(f.properties).map((property, index) => (
                    <fieldset className="editor-row" key={index}>
                      <legend>Property {index + 1}</legend>
                      <Field
                        label="Field ID"
                        required
                        value={property.id}
                        onChange={(id) =>
                          updateRow("properties", index, { id })
                        }
                      />
                      <Field
                        label="Definition"
                        value={property.ref ? "shared" : "inline"}
                        options={[
                          { value: "inline", label: "Object-specific" },
                          { value: "shared", label: "Shared property" },
                        ]}
                        onChange={(value) =>
                          updateRow(
                            "properties",
                            index,
                            value === "shared"
                              ? { ref: shared[0]?.value ?? "" }
                              : { ref: "", title: "", type: "text" },
                          )
                        }
                      />
                      {property.ref ? (
                        <Field
                          label="Shared property"
                          required
                          value={property.ref}
                          options={shared}
                          onChange={(ref) =>
                            updateRow("properties", index, { ref })
                          }
                        />
                      ) : (
                        <>
                          <Field
                            label="Property name"
                            required
                            value={property.title}
                            onChange={(title) =>
                              updateRow("properties", index, { title })
                            }
                          />
                          {typeFields(property, (patch) =>
                            updateRow("properties", index, patch),
                          )}
                        </>
                      )}
                      <div className="editor-inline">
                        <Check
                          label="Required"
                          value={property.required}
                          onChange={(required) =>
                            updateRow("properties", index, { required })
                          }
                        />
                        <Check
                          label="Primary key"
                          value={property.primary_key}
                          onChange={(primary_key) =>
                            set(
                              "properties",
                              rows(f.properties).map((p, i) => ({
                                ...p,
                                primary_key: i === index ? primary_key : false,
                                ...(i === index && primary_key
                                  ? { required: true }
                                  : {}),
                              })),
                            )
                          }
                        />
                      </div>
                    </fieldset>
                  ))}
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() =>
                      set("properties", [
                        ...rows(f.properties),
                        {
                          id: "",
                          title: "",
                          type: "text",
                          required: false,
                          primary_key: false,
                        },
                      ])
                    }
                  >
                    <Plus />
                    Add property
                  </Button>
                </>
              )}
              {draft.kind === "local-property" && (
                <>
                  {typeFields(f, (patch) =>
                    change({ ...draft, fields: { ...f, ...patch } }),
                  )}
                  <Field
                    label="Description"
                    multiline
                    value={f.description}
                    onChange={(description) => set("description", description)}
                  />
                  <Field
                    label="Unit"
                    value={f.unit}
                    onChange={(unit) => set("unit", unit)}
                  />
                  <Check
                    label="Required"
                    value={f.required}
                    onChange={(required) => set("required", required)}
                  />
                </>
              )}
              {draft.kind === "binding" && (
                <Check
                  label="Required on this object"
                  value={draft.required}
                  onChange={(required) => top("required", required)}
                />
              )}
              {draft.kind === "property" && (
                <>
                  {draft.mode === "edit" && (
                    <p className="editor-info">
                      This definition is shared. Changes apply to every object
                      that references it.
                    </p>
                  )}
                  {typeFields(
                    f,
                    (patch) => change({ ...draft, fields: { ...f, ...patch } }),
                    "data_type",
                  )}
                  <Field
                    label="Unit"
                    value={f.unit}
                    onChange={(unit) => set("unit", unit)}
                  />
                  {draft.mode === "create" && (
                    <>
                      <Field
                        label="Attach to an object (optional)"
                        value={draft.attachObject}
                        options={objectOptions}
                        onChange={(object) => top("attachObject", object)}
                      />
                      {draft.attachObject && (
                        <>
                          <Field
                            label="Field ID on this object"
                            required
                            value={draft.attachId}
                            onChange={(id) => top("attachId", id)}
                          />
                          <Check
                            label="Required on this object"
                            value={draft.attachRequired}
                            onChange={(required) =>
                              top("attachRequired", required)
                            }
                          />
                        </>
                      )}
                    </>
                  )}
                </>
              )}
              {draft.kind === "relationship" && (
                <>
                  <div className="editor-grid">
                    <Field
                      label="From object"
                      required
                      value={f.from}
                      options={objectOptions}
                      onChange={(from) => setEndpoints({ from })}
                    />
                    <Field
                      label="To object"
                      required
                      value={f.to}
                      options={objectOptions}
                      onChange={(to) => setEndpoints({ to })}
                    />
                  </div>
                  <Field
                    label="Cardinality"
                    required
                    value={f.cardinality}
                    options={["one-to-many", "many-to-one", "one-to-one"].map(
                      (value) => ({ value, label: value.replaceAll("-", " ") }),
                    )}
                    onChange={(cardinality) => setEndpoints({ cardinality })}
                  />
                  <h3>Backing field</h3>
                  <Field
                    label="Field on"
                    required
                    value={backing.object}
                    options={[str(f.from), str(f.to)]
                      .filter((id, i, a) => id && a.indexOf(id) === i)
                      .map((id) => ({
                        value: id,
                        label:
                          data.objects.find((o) => o.id === id)?.name ?? id,
                      }))}
                    onChange={(object) => {
                      const target =
                        object === f.from ? str(f.to) : str(f.from);
                      set("backing", {
                        object,
                        property: "",
                        target_object: target,
                        target_property:
                          currentProperties(target).find((p) => p.primaryKey)
                            ?.id ?? "",
                      });
                    }}
                  />
                  <Field
                    label="Backing property"
                    required
                    value={backing.property}
                    options={currentProperties(str(backing.object)).map(
                      (p) => ({ value: p.id, label: `${p.name} (${p.id})` }),
                    )}
                    onChange={(property) =>
                      set("backing", { ...backing, property })
                    }
                  />
                  <p className="editor-info">
                    References {str(backing.target_object)}.
                    {str(backing.target_property)}
                  </p>
                </>
              )}
              {draft.kind === "action" && (
                <>
                  <Field
                    label="Affected object"
                    required
                    value={f.object}
                    options={objectOptions}
                    onChange={(object) =>
                      change({
                        ...draft,
                        fields: {
                          ...f,
                          object,
                          preconditions: [{ property: "", equals: "" }],
                          effects: [{ property: "", set: "" }],
                        },
                      })
                    }
                  />
                  <p className="editor-info">
                    Human review required. Saving defines the action; it does
                    not run it.
                  </p>
                  <h3>Inputs</h3>
                  {rows(f.parameters).map((parameter, index) => (
                    <fieldset className="editor-row" key={index}>
                      <legend>Input {index + 1}</legend>
                      <Field
                        label="Input ID"
                        required
                        value={parameter.id}
                        onChange={(id) =>
                          updateRow("parameters", index, { id })
                        }
                      />
                      <Field
                        label="Input name"
                        required
                        value={parameter.title}
                        onChange={(title) =>
                          updateRow("parameters", index, { title })
                        }
                      />
                      {typeFields(parameter, (patch) =>
                        updateRow("parameters", index, patch),
                      )}
                      <Check
                        label="Required"
                        value={parameter.required}
                        onChange={(required) =>
                          updateRow("parameters", index, { required })
                        }
                      />
                      {parameter.type === "text" && (
                        <Field
                          label="Minimum length (optional)"
                          type="number"
                          value={parameter.min_length}
                          onChange={(value) =>
                            updateRow("parameters", index, {
                              min_length:
                                value === "" ? undefined : Number(value),
                            })
                          }
                        />
                      )}
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() =>
                          set(
                            "parameters",
                            rows(f.parameters).filter((_, i) => i !== index),
                          )
                        }
                      >
                        Remove input
                      </Button>
                    </fieldset>
                  ))}
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() =>
                      set("parameters", [
                        ...rows(f.parameters),
                        { id: "", title: "", type: "text", required: false },
                      ])
                    }
                  >
                    <Plus />
                    Add input
                  </Button>
                  {[
                    ["preconditions", "equals", "Required state"],
                    ["effects", "set", "Changes"],
                  ].map(([key, valueKey, label]) => (
                    <div className="editor-fields" key={key}>
                      <h3>{label}</h3>
                      {rows(f[key]).map((row, index) => {
                        const property = currentProperties(str(f.object)).find(
                          (p) => p.id === row.property,
                        );
                        return (
                          <fieldset className="editor-row" key={index}>
                            <Field
                              label="Property"
                              required
                              value={row.property}
                              options={currentProperties(str(f.object)).map(
                                (p) => ({ value: p.id, label: p.name }),
                              )}
                              onChange={(property) =>
                                updateRow(key, index, {
                                  property,
                                  [valueKey]: "",
                                })
                              }
                            />
                            <Field
                              label={
                                valueKey === "equals" ? "Must equal" : "Set to"
                              }
                              required
                              value={row[valueKey]}
                              options={
                                property?.type === "boolean"
                                  ? [
                                      { value: "true", label: "True" },
                                      { value: "false", label: "False" },
                                    ]
                                  : property?.type === "enum"
                                    ? property.options.map((value) => ({
                                        value,
                                        label: value,
                                      }))
                                    : undefined
                              }
                              onChange={(value) =>
                                updateRow(key, index, { [valueKey]: value })
                              }
                            />
                            {rows(f[key]).length > 1 && (
                              <Button
                                variant="ghost"
                                type="button"
                                onClick={() =>
                                  set(
                                    key,
                                    rows(f[key]).filter((_, i) => i !== index),
                                  )
                                }
                              >
                                Remove
                              </Button>
                            )}
                          </fieldset>
                        );
                      })}
                      <Button
                        variant="outline"
                        type="button"
                        onClick={() =>
                          set(key, [
                            ...rows(f[key]),
                            { property: "", [valueKey]: "" },
                          ])
                        }
                      >
                        <Plus />
                        Add {key === "effects" ? "change" : "condition"}
                      </Button>
                    </div>
                  ))}
                  <Field
                    label="Checks (one per line)"
                    multiline
                    value={Array.isArray(f.checks) ? f.checks.join("\n") : ""}
                    onChange={(value) =>
                      set("checks", value.split("\n").filter(Boolean))
                    }
                  />
                </>
              )}
              {!["local-property", "binding", "process"].includes(
                draft.kind,
              ) && (
                <Field
                  label={
                    draft.kind === "process-step" ? "Instructions" : "Details"
                  }
                  multiline
                  value={f.body}
                  onChange={(body) => set("body", body)}
                  hint="Supporting explanation, rules and exceptions."
                />
              )}
              {error && (
                <div className="editor-error" role="alert" ref={errorRef}>
                  {error}
                  {conflict && (
                    <Button
                      variant="outline"
                      type="button"
                      onClick={async () => {
                        try {
                          const response = await fetch(snapshotUrl());
                          if (!response.ok)
                            throw new Error(
                              "Could not load the latest details.",
                            );
                          const latest = (await response.json()) as Data;
                          setData(latest);
                          change(fresh(draft.config, latest));
                          setError("");
                          setConflict(false);
                        } catch (e) {
                          setError(String(e));
                        }
                      }}
                    >
                      Reload latest (discard draft)
                    </Button>
                  )}
                </div>
              )}
            </div>
            <footer className="editor-footer">
              <Button
                variant="outline"
                type="button"
                disabled={saving}
                onClick={dismiss}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </footer>
          </form>
        </SheetContent>
      </Sheet>
    </ReferenceContext.Provider>
  );
}
