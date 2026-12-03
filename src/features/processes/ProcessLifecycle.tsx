import { ReferenceContext } from "../references/reference-context";
import { ReferenceInput } from "../references/ReferenceInput";
import { ReferenceText } from "../references/ReferenceText";
import { referenceText } from "../../lib/entity-references.mjs";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ReactFlow,
  useStore,
  ConnectionMode,
  Controls,
  Handle,
  Position,
  MarkerType,
  type NodeProps,
  type Node,
  type Edge,
  type NodeChange,
  type Connection,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";
import {
  MoreHorizontal,
  Play,
  Plus,
  ArrowRight,
  ChevronRight,
  Square,
  Zap,
  Workflow,
  Settings2,
  Trash2,
  Save,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import brain, { companyId, scopedKey } from "../../lib/brain";
import { EditorButton, openDefinitionEditor } from "../editor/DefinitionEditor";
import { DepartmentOverview } from "../departments/DepartmentOverview";
import { VeroniGrid } from "../diagram/VeroniGrid";
import { veroniEdgeTypes, type DiagramEdge } from "../diagram/VeroniEdge";
import { snapPoint } from "../diagram/geometry.mjs";
import type { Process } from "./process-data";
import {
  emptyLifecycle,
  type Lifecycle,
  type ProcessContainer,
  type LifecycleState,
  type LifecycleTransition,
  type CanvasPosition,
  type ObjectMention,
  type ProcessReference,
  type ProcessHandoff,
  type ProcessStart,
} from "./lifecycle-types";
import "@xyflow/react/dist/style.css";
import "./lifecycle.css";
import { StartEditor } from "./StartEditor";
import { startLabel, newStartEvent } from "./process-starts";
import { EntityName, EntityNameInput } from "./EntityName";
import { toolTint } from "../onboarding/onboarding-tools";
import {
  processHref,
  processTrail,
  referenceWouldCycle,
} from "./process-navigation";
import { useCardMotion } from "../diagram/use-card-motion";
import {
  graphLayout,
  miniature,
  transitionPorts,
  automaticPorts,
  zoomTarget,
  parentCamera,
  type PortSide,
} from "./process-map-geometry";

type ElementKind =
  "start" | "state" | "action" | "automation" | "subprocess" | "reference";
type GraphData = {
  kind: ElementKind;
  group?: { name: string; color: string };
  title: string;
  subtitle: string;
  open: () => void;
  placement?: () => void;
  enter?: () => void;
  terminal?: boolean;
  preview?: ReturnType<typeof miniature>;
  mentions?: ObjectMention[];
  object?: string | null;
  // Tools a step uses, shown on its card.
  tools?: { id: string; title: string }[];
};
type GraphNode = Node<GraphData, "element">;
type Selection =
  | { kind: "start"; original?: string; value: ProcessStart }
  | { kind: "state"; original?: string; value: LifecycleState }
  | { kind: "transition"; original?: string; value: LifecycleTransition }
  | { kind: "container"; original?: string; value: ProcessContainer }
  | { kind: "reference"; original?: string; value: ProcessReference }
  | { kind: "handoff"; original?: string; value: ProcessHandoff };
const icons = {
  start: Play,
  state: Square,
  action: ArrowRight,
  automation: Zap,
  subprocess: Workflow,
  reference: Workflow,
};
const labels = {
  start: "Start / trigger",
  state: "State",
  action: "Action",
  automation: "Automation",
  subprocess: "Subprocess",
  reference: "Existing process",
};
const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const startId = (id: string) => `start:${id}`;
const resolveName = (id: string) =>
  brain.objects.find((o) => o.id === id)?.name ??
  brain.processes.find((p) => p.id === id)?.title ??
  id;
const sid = (value: string) => `state:${value}`;
const tid = (id: string) => `transition:${id}`;
const cid = (id: string) => `container:${id}`;
const rid = (id: string) => `reference:${id}`;
const clean = (model: Lifecycle): Lifecycle => ({
  ...model,
  containers: model.containers.map((c) => {
    const next = { ...c };
    delete next.issues;
    return next;
  }),
});
const blankContainer = (
  title: string,
  parent: string | null = null,
): ProcessContainer => ({
  id: uid("process"),
  title,
  parent,
  object: null,
  state_property: null,
  notes: "",
  states: [],
  transitions: [],
});
const storedModel = (process: Process) => {
  const model = clean(process.lifecycle ?? emptyLifecycle());
  if (!model.containers.length)
    model.containers.push(blankContainer(process.title));
  return model;
};
// Tool records available to steps, and how a step's tool reads.
const stepTools = brain.tools.filter(
  (t) => !t.resourceType || t.resourceType === "tool",
);
const toolTitle = (id: string) =>
  brain.tools.find((t) => t.id === id)?.title ?? id;
// A small tinted letter mark, stable for the same tool name.
function ToolMark({ title }: { title: string }) {
  const tint = toolTint(title);
  return (
    <span
      className="process-step-tool-mark"
      aria-hidden="true"
      style={{ background: tint.background, color: tint.color }}
    >
      {title.trim().charAt(0).toUpperCase()}
    </span>
  );
}
function ElementNode({ data, selected }: NodeProps<GraphNode>) {
  const Icon = icons[data.kind];
  const showPreview = useStore((state) => state.transform[2] >= 0.6);
  return (
    <div
      className={`process-map-element element-${data.kind} ${selected ? "is-selected" : ""} ${data.preview && !showPreview ? "is-overview" : ""} ${data.tools?.length ? "has-tools" : ""}`}
      style={
        data.group
          ? ({ "--process-group-color": data.group.color } as CSSProperties)
          : undefined
      }
      data-group-assigned={data.group ? "true" : undefined}
    >
      {[Position.Top, Position.Right, Position.Bottom, Position.Left].map(
        (side) => (
          <Handle
            key={side}
            type="source"
            position={side}
            id={side}
            isConnectableEnd={data.kind !== "start"}
            isConnectableStart={!data.terminal}
          />
        ),
      )}
      <div className="diagram-card-surface process-card-surface">
        {data.kind === "reference" || data.kind === "subprocess" ? (
          <div className="process-card-heading">
            <span className="process-department-tag">
              {data.group?.name ?? "Unassigned"}
            </span>
            <span className="process-map-kind">
              <Icon size={13} />
              Process
            </span>
          </div>
        ) : (
          <span className="process-map-kind">
            <Icon size={14} />
            {labels[data.kind]}
          </span>
        )}
        <div className="process-map-title nodrag nopan">
          <EntityName
            title={data.title}
            mentions={data.mentions}
            onEdit={
              data.kind === "reference" ? (data.enter ?? data.open) : data.open
            }
          />
        </div>
        {data.preview && showPreview && (
          <svg
            className="subprocess-preview"
            viewBox="0 0 288 100"
            role="img"
            aria-label={`Preview of ${data.title}: ${data.subtitle}`}
          >
            {data.preview.edges.map((edge, i) => {
              const a = data.preview!.nodes.find((n) => n.id === edge.source),
                b = data.preview!.nodes.find((n) => n.id === edge.target);
              return a && b ? (
                <path
                  key={i}
                  d={`M ${a.x} ${a.y} H ${(a.x + b.x) / 2} V ${b.y} H ${b.x}`}
                  fill="none"
                  stroke="#776a87"
                  strokeWidth="1"
                />
              ) : null;
            })}
            {data.preview.nodes.map((node) => (
              <rect
                key={node.id}
                className={`mini-${node.kind}`}
                x={node.x - 5}
                y={node.y - 5}
                width={node.kind === "subprocess" ? 14 : 10}
                height="10"
                rx="2"
              />
            ))}
            {!data.preview.nodes.length && (
              <text x="144" y="54" textAnchor="middle">
                Empty process · zoom in to build
              </text>
            )}
          </svg>
        )}
        {!!data.tools?.length && (
          <ul className="process-step-tools" aria-label="Tools used">
            {data.tools.slice(0, 2).map((tool) => (
              <li key={tool.id} title={tool.title}>
                <ToolMark title={tool.title} />
                <span>{tool.title}</span>
              </li>
            ))}
            {data.tools.length > 2 && (
              <li
                className="process-step-tools-more"
                title={data.tools
                  .slice(2)
                  .map((t) => t.title)
                  .join(", ")}
              >
                +{data.tools.length - 2}
              </li>
            )}
          </ul>
        )}
        <div className="process-card-footer">
          <small>{data.subtitle}</small>
          {data.kind === "reference" && (
            <button
              type="button"
              className="process-map-enter nodrag nopan"
              aria-label={`Edit process and department: ${referenceText(data.title)}`}
              onClick={(e) => {
                e.stopPropagation();
                data.open();
              }}
            >
              <Settings2 size={12} />
            </button>
          )}
          {data.placement && (
            <button
              type="button"
              className="process-map-enter nodrag nopan"
              aria-label={`Manage placement of ${referenceText(data.title)}`}
              title="Manage placement"
              onClick={(event) => {
                event.stopPropagation();
                data.placement?.();
              }}
            >
              <MoreHorizontal size={12} />
            </button>
          )}
          {data.enter && (
            <button
              className="process-map-enter nodrag nopan"
              onClick={(event) => {
                event.stopPropagation();
                data.enter?.();
              }}
            >
              Open <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
const nodeTypes = { element: ElementNode };
const fitOptions = { padding: 0.2, maxZoom: 1 };

export function ProcessLifecycle({
  process,
  onOpenStep,
  create = false,
}: {
  process: Process;
  onOpenStep: (id: string) => void;
  create?: boolean;
}) {
  const key = scopedKey(`control-station.lifecycle-draft.${process.id}`);
  const [canonical] = useState(() => storedModel(process));
  const [draft, setDraft] = useState<{ model: Lifecycle; revision: string }>(
    () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
        if (
          saved?.model?.version === 1 &&
          Array.isArray(saved.model.containers) &&
          saved.model.containers.length &&
          typeof saved.revision === "string"
        )
          return saved;
      } catch {
        /* Use the source definition if draft storage is unavailable. */
      }
      return { model: canonical, revision: brain.revision };
    },
  );
  const [focus, setFocus] = useState("");
  const [palette, setPalette] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [baseline, setBaseline] = useState(canonical);
  const [history, setHistory] = useState<Lifecycle[]>([]);
  const [measurements, setMeasurements] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const flow = useRef<ReactFlowInstance<GraphNode, Edge> | null>(null);
  const motion = useCardMotion();
  const [cameras, setCameras] = useState<Record<string, Viewport>>({});
  const zoomStart = useRef(1);
  const zoomLock = useRef(false);
  const zoomTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(zoomTimer.current), []);
  function pauseZoom() {
    zoomLock.current = true;
    clearTimeout(zoomTimer.current);
    zoomTimer.current = setTimeout(() => {
      zoomLock.current = false;
    }, 650);
  }
  const explicitZoom = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const dragStart = useRef<Lifecycle | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const model = draft.model;
  const trail = processTrail();
  const openReferenced = (id: string) => {
    window.location.assign(processHref(id, [...trail, process.id]));
  };
  const c =
    model.containers.find((item) => item.id === focus) ??
    model.containers.find((item) => !item.parent) ??
    model.containers[0];
  const children = model.containers.filter((item) => item.parent === c.id);
  const dirty = create || JSON.stringify(model) !== JSON.stringify(baseline);
  const stale = draft.revision !== brain.revision;
  useEffect(() => {
    let failed = false;
    try {
      if (dirty) sessionStorage.setItem(key, JSON.stringify(draft));
      else sessionStorage.removeItem(key);
    } catch {
      failed = true;
    }
    const timer = window.setTimeout(() => setStorageError(failed), 0);
    return () => window.clearTimeout(timer);
  }, [draft, key, dirty]);
  useEffect(() => {
    function leave(event: BeforeUnloadEvent) {
      if (dirty) event.preventDefault();
    }
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  function update(next: Lifecycle, remember = true) {
    if (remember) setHistory((h) => [...h.slice(-29), model]);
    setDraft((d) => ({ ...d, model: clean(next) }));
    setError("");
    setSavedNotice(false);
  }
  function patch(value: Partial<ProcessContainer>) {
    update({
      ...model,
      containers: model.containers.map((item) =>
        item.id === c.id ? { ...item, ...value } : item,
      ),
    });
  }
  function enter(id: string, returning = false) {
    const nextCameras = { ...cameras };
    if (flow.current) nextCameras[c.id] = flow.current.getViewport();
    if (returning && stage.current) {
      delete nextCameras[c.id];
      const parent = model.containers.find((item) => item.id === id);
      const window =
        parent &&
        graphLayout(parent, model.containers).nodes.find(
          (node) => node.id === cid(c.id),
        );
      if (window)
        nextCameras[id] = parentCamera(
          window,
          stage.current.clientWidth,
          stage.current.clientHeight,
          nextCameras[id]?.zoom ?? 1,
        );
    }
    setCameras(nextCameras);
    pauseZoom();
    motion.end();
    setFocus(id);
    setSelection(null);
    setPalette(false);
    setError("");
  }
  const path: ProcessContainer[] = [];
  let ancestor: ProcessContainer | undefined = c;
  while (ancestor && !path.some((item) => item.id === ancestor!.id)) {
    path.unshift(ancestor);
    ancestor = model.containers.find((item) => item.id === ancestor!.parent);
  }
  function center(): CanvasPosition {
    const rect = stage.current?.getBoundingClientRect();
    const point =
      rect && flow.current
        ? snapPoint(
            flow.current.screenToFlowPosition({
              x: rect.left + rect.width / 2 - 110,
              y: rect.top + rect.height / 2 - 64,
            }),
          )
        : { x: 0, y: 0 };
    while (
      nodes.some(
        (node) =>
          point.x < node.position.x + (node.width ?? 224) + 32 &&
          point.x + 352 > node.position.x &&
          point.y < node.position.y + (node.height ?? 128) + 32 &&
          point.y + 224 > node.position.y,
      )
    )
      point.y += 192;
    return point;
  }
  function add(
    kind: ElementKind,
    position = kind === "start" && nodes.length
      ? snapPoint({
          x: Math.min(...nodes.map((n) => n.position.x)) - 320,
          y: Math.min(...nodes.map((n) => n.position.y)),
        })
      : center(),
    from: string | null = null,
    to: string | null = null,
    handles?: LifecycleTransition["handles"],
  ) {
    setPalette(false);
    setError("");
    if (kind === "start") {
      setSelection({
        kind: "start",
        value: {
          id: uid("start"),
          event: newStartEvent("manual"),
          target: null,
          position,
        },
      });
    } else if (kind === "state") {
      const property = brain.objects
        .find((o) => o.id === c.object)
        ?.properties.find((p) => p.id === c.state_property);
      const available = property?.options?.find(
        (value) => !c.states.some((s) => s.value === value),
      );
      if (property?.type === "enum" && !available) {
        setError(
          "All values of this state property are already on the map. Add another value in the object's Properties first.",
        );
        return;
      }
      setSelection({
        kind: "state",
        value: {
          value: available ?? "",
          label: available ?? "",
          initial: !c.states.length,
          terminal: false,
          position,
        },
      });
    } else if (kind === "reference")
      setSelection({
        kind: "reference",
        value: { id: uid("reference"), process: "", position },
      });
    else if (kind === "subprocess")
      setSelection({
        kind: "container",
        value: { ...blankContainer("", c.id), position },
      });
    else
      setSelection({
        kind: "transition",
        value: {
          id: uid("transition"),
          title: "",
          ...(handles ? { handles } : {}),
          from,
          to,
          trigger: kind === "automation" ? "automatic" : "manual",
          action: null,
          step: null,
          notes: "",
          position,
        },
      });
  }
  const layout = graphLayout(c, model.containers);
  const nodes: GraphNode[] = [
    ...(c.starts ?? []).map((start): GraphNode => ({
      id: startId(start.id),
      type: "element",
      position: start.position ?? { x: -320, y: 0 },
      data: {
        kind: "start",
        title: startLabel(start, resolveName),
        subtitle:
          start.event.kind === "schedule"
            ? start.event.timezone
            : "Entry point",
        open: () =>
          setSelection({
            kind: "start",
            original: start.id,
            value: { ...start },
          }),
      },
    })),
    ...c.states.map((s, i): GraphNode => ({
      id: sid(s.value),
      type: "element",
      position: s.position ?? { x: i * 576, y: 0 },
      data: {
        kind: "state",
        title: s.label,
        subtitle: s.initial
          ? "Initial state"
          : s.terminal
            ? "Completion state"
            : s.value,
        terminal: s.terminal,
        object: c.object,
        open: () =>
          setSelection({ kind: "state", original: s.value, value: { ...s } }),
      },
    })),
    ...c.transitions.map((t, i): GraphNode => {
      const a = c.states.findIndex((s) => s.value === t.from),
        b = c.states.findIndex((s) => s.value === t.to);
      const from = c.states[a]?.position ?? { x: Math.max(0, a) * 576, y: 0 },
        to = c.states[b]?.position ?? { x: Math.max(1, b) * 576, y: 0 };
      return {
        id: tid(t.id),
        type: "element",
        position: t.position ?? {
          x: (from.x + to.x) / 2,
          y: a >= 0 && b >= 0 ? (from.y + to.y) / 2 : 224 + i * 160,
        },
        data: {
          kind: t.trigger === "automatic" ? "automation" : "action",
          mentions: t.mentions,
          tools: (t.tools ?? []).map((id) => ({
            id,
            title: toolTitle(id),
          })),
          object:
            brain.actions.find((a) => a.id === t.action)?.object ?? c.object,
          title: t.title,
          subtitle:
            t.trigger === "automatic"
              ? "Automatic · proposed"
              : t.trigger === "external"
                ? "External change"
                : "Manual action",
          open: () =>
            setSelection({
              kind: "transition",
              original: t.id,
              value: { ...t },
            }),
        },
      };
    }),
    ...(c.references ?? []).map((ref, i): GraphNode => {
      const target = brain.processes.find((p) => p.id === ref.process)!;
      const root = target?.lifecycle?.containers.find((item) => !item.parent);
      return {
        id: rid(ref.id),
        type: "element",
        position: ref.position ?? { x: i * 480, y: 0 },
        data: {
          kind: "reference",
          group: brain.groups.find((g) => g.id === target?.group),
          title: target?.title ?? ref.process,
          subtitle:
            target?.cadence ||
            (root?.references?.length
              ? `${root.references.length} processes`
              : `${root?.states.length ?? 0} states · ${root?.transitions.length ?? 0} actions`),
          open: () =>
            openDefinitionEditor({ kind: "process", id: ref.process }),
          placement: () =>
            setSelection({
              kind: "reference",
              original: ref.id,
              value: { ...ref },
            }),
          enter: () => openReferenced(ref.process),
          preview: root
            ? miniature(root, target.lifecycle!.containers)
            : { nodes: [], edges: [] },
        },
      };
    }),
    ...children.map((child, i): GraphNode => ({
      id: cid(child.id),
      type: "element",
      position: child.position ?? { x: i * 320, y: 320 },
      data: {
        kind: "subprocess",
        group: brain.groups.find((g) => g.id === process.group),
        title: child.title,
        subtitle: `${child.states.length} states · ${child.transitions.length} actions`,
        open: () =>
          setSelection({
            kind: "container",
            original: child.id,
            value: { ...child },
          }),
        enter: () => enter(child.id),
        preview: miniature(child, model.containers),
      },
    })),
  ].map((node) => ({
    ...node,
    ...motion.appearance(node.id),
    position: (() => {
      const p = layout.nodes.find((item) => item.id === node.id)!;
      return { x: p.x, y: p.y };
    })(),
    measured: measurements[node.id],
    selected: selection
      ? node.id ===
        (selection.kind === "start"
          ? startId(selection.original ?? "")
          : selection.kind === "state"
            ? sid(selection.original ?? "")
            : selection.kind === "transition"
              ? tid(selection.original ?? "")
              : selection.kind === "reference"
                ? rid(selection.original ?? "")
                : cid(selection.original ?? ""))
      : false,
    width: ["subprocess", "reference"].includes(node.data.kind)
      ? 320
      : node.data.kind === "state"
        ? 128
        : 224,
    height: ["subprocess", "reference"].includes(node.data.kind) ? 192 : 128,
    ariaLabel: `${referenceText(node.data.title)}, ${labels[node.data.kind]}. Drag to move; Enter to edit.`,
  }));
  const edges: Edge[] = c.transitions.flatMap((t) =>
    [
      ...(t.from === null
        ? []
        : [{ id: `${t.id}:in`, source: sid(t.from), target: tid(t.id) }]),
      ...(t.to === null
        ? []
        : [{ id: `${t.id}:out`, source: tid(t.id), target: sid(t.to) }]),
    ].map((edge) => {
      const a = nodes.find((node) => node.id === edge.source)!,
        b = nodes.find((node) => node.id === edge.target)!;
      const ports = transitionPorts(
        t,
        edge.id.endsWith(":in") ? "input" : "output",
        a.position,
        b.position,
      );
      return {
        ...edge,
        sourceHandle: ports[0],
        targetHandle: ports[1],
        type: "smoothstep",
        pathOptions: { borderRadius: 12 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: "#202020",
          width: 14,
          height: 14,
        },
        style: { stroke: "#202020", strokeWidth: 1.5 },
      };
    }),
  );
  edges.push(
    ...(c.starts ?? []).flatMap((start): Edge[] => {
      const from = nodes.find((n) => n.id === startId(start.id)),
        to = nodes.find((n) => n.id === start.target);
      if (!from || !to) return [];
      const ports = start.handles ?? automaticPorts(from.position, to.position);
      return [
        {
          id: `entry:${start.id}`,
          source: from.id,
          target: to.id,
          sourceHandle: ports[0],
          targetHandle: ports[1],
          type: "smoothstep",
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: "#202020",
            width: 14,
            height: 14,
          },
          style: { stroke: "#202020", strokeWidth: 1.5 },
        },
      ];
    }),
  );
  edges.push(
    ...(c.handoffs ?? []).map((h): DiagramEdge => {
      const from = nodes.find((n) => n.id === h.from)!,
        to = nodes.find((n) => n.id === h.to)!;
      const ports = automaticPorts(from.position, to.position);
      return {
        id: `handoff:${h.id}`,
        source: h.from,
        target: h.to,
        sourceHandle: ports[0],
        targetHandle: ports[1],
        type: "veroni",
        label: <ReferenceText text={h.title} links={false} />,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: "#181818",
          width: 12,
          height: 12,
        },
        style: { strokeDasharray: h.kind === "feedback" ? "5 4" : undefined },
        data: {
          plainLabel: referenceText(h.title),
          open: () => {
            setError("");
            setSelection({ kind: "handoff", original: h.id, value: { ...h } });
          },
        },
      };
    }),
  );
  function changeNodes(changes: NodeChange<GraphNode>[]) {
    const dims = changes.filter((ch) => ch.type === "dimensions");
    if (dims.length)
      setMeasurements((prev) => ({
        ...prev,
        ...Object.fromEntries(
          dims.flatMap((ch) => (ch.dimensions ? [[ch.id, ch.dimensions]] : [])),
        ),
      }));
    const moves = changes.flatMap((ch) =>
      ch.type === "position" && ch.position
        ? [[ch.id, snapPoint(ch.position)] as const]
        : [],
    );
    if (!moves.length || saving) return;
    // A crowded map is shown spread out (see spreadNodes); moving anything
    // saves the whole spread layout, so the rest stays where it's shown.
    const positions = new Map<string, { x: number; y: number }>([
      ...(layout.spread
        ? layout.nodes.map((n) => [n.id, { x: n.x, y: n.y }] as const)
        : []),
      ...moves,
    ]);
    update(
      {
        ...model,
        containers: model.containers.map((item) => ({
          ...item,
          ...(positions.has(cid(item.id))
            ? { position: positions.get(cid(item.id)) }
            : {}),
          ...(item.id === c.id
            ? {
                starts: (item.starts ?? []).map((start) =>
                  positions.has(startId(start.id))
                    ? { ...start, position: positions.get(startId(start.id)) }
                    : start,
                ),
                references: (item.references ?? []).map((r) =>
                  positions.has(rid(r.id))
                    ? { ...r, position: positions.get(rid(r.id)) }
                    : r,
                ),
                states: item.states.map((s) =>
                  positions.has(sid(s.value))
                    ? { ...s, position: positions.get(sid(s.value)) }
                    : s,
                ),
                transitions: item.transitions.map((t) =>
                  positions.has(tid(t.id))
                    ? { ...t, position: positions.get(tid(t.id)) }
                    : t,
                ),
              }
            : {}),
        })),
      },
      false,
    );
  }
  function connect(connection: Connection) {
    const start = (c.starts ?? []).find(
      (s) => startId(s.id) === connection.source,
    );
    if (connection.target.startsWith("start:")) {
      setError(
        "Start is an entry point. Connect from it to a state, action or process.",
      );
      return;
    }
    if (
      start &&
      nodes.some((n) => n.id === connection.target && n.data.kind !== "start")
    ) {
      patch({
        starts: (c.starts ?? []).map((s) =>
          s.id === start.id
            ? {
                ...s,
                target: connection.target,
                handles: [
                  (connection.sourceHandle ?? "right") as PortSide,
                  (connection.targetHandle ?? "left") as PortSide,
                ],
              }
            : s,
        ),
      });
      return;
    }
    const processNodes = new Set([
      ...children.map((item) => cid(item.id)),
      ...(c.references ?? []).map((r) => rid(r.id)),
    ]);
    if (
      processNodes.has(connection.source) &&
      processNodes.has(connection.target) &&
      connection.source !== connection.target
    ) {
      setSelection({
        kind: "handoff",
        value: {
          id: uid("handoff"),
          title: "",
          from: connection.source,
          to: connection.target,
          kind: "handoff",
          object: null,
          notes: "",
        },
      });
      return;
    }
    const sourceState = c.states.find(
        (s) => sid(s.value) === connection.source,
      ),
      targetState = c.states.find((s) => sid(s.value) === connection.target);
    const sourceAction = c.transitions.find(
        (t) => tid(t.id) === connection.source,
      ),
      targetAction = c.transitions.find((t) => tid(t.id) === connection.target);
    if (
      sourceState &&
      targetState &&
      sourceState !== targetState &&
      !sourceState.terminal
    ) {
      add("action", center(), sourceState.value, targetState.value, {
        input: [(connection.sourceHandle ?? "right") as PortSide, "left"],
        output: ["right", (connection.targetHandle ?? "left") as PortSide],
      });
      return;
    }
    if (
      sourceState &&
      targetAction &&
      !sourceState.terminal &&
      sourceState.value !== targetAction.to
    ) {
      setSelection({
        kind: "transition",
        original: targetAction.id,
        value: {
          ...targetAction,
          from: sourceState.value,
          handles: {
            ...targetAction.handles,
            input: [
              (connection.sourceHandle ?? "right") as PortSide,
              (connection.targetHandle ?? "left") as PortSide,
            ],
          },
        },
      });
      return;
    }
    if (
      sourceAction &&
      targetState &&
      sourceAction.from !== targetState.value
    ) {
      setSelection({
        kind: "transition",
        original: sourceAction.id,
        value: {
          ...sourceAction,
          to: targetState.value,
          handles: {
            ...sourceAction.handles,
            output: [
              (connection.sourceHandle ?? "right") as PortSide,
              (connection.targetHandle ?? "left") as PortSide,
            ],
          },
        },
      });
      return;
    }
    setError(
      "Connect a state to an action, or an action to a different state. Subprocesses have their own map.",
    );
  }
  function apply(event: React.FormEvent) {
    event.preventDefault();
    if (!selection) return;
    if (selection.kind === "start") {
      patch({
        starts: selection.original
          ? (c.starts ?? []).map((s) =>
              s.id === selection.original ? selection.value : s,
            )
          : [...(c.starts ?? []), selection.value],
      });
    } else if (selection.kind === "state") {
      const s = {
        ...selection.value,
        value: selection.value.value.trim(),
        label: selection.value.label.trim(),
      };
      if (!s.value || !s.label) {
        setError("Give the state a name and value.");
        return;
      }
      if (
        c.states.some(
          (item) => item.value === s.value && item.value !== selection.original,
        )
      ) {
        setError("This state value is already on the map.");
        return;
      }
      if (
        s.terminal &&
        c.transitions.some((t) => t.from === selection.original)
      ) {
        setError(
          "Remove outgoing connections before marking this a completion state.",
        );
        return;
      }
      patch({
        states:
          selection.original === undefined
            ? [...c.states, s]
            : c.states.map((item) =>
                item.value === selection.original ? s : item,
              ),
        starts: (c.starts ?? []).map((start) =>
          start.target === sid(selection.original ?? "")
            ? { ...start, target: sid(s.value) }
            : start,
        ),
        transitions: c.transitions.map((t) => ({
          ...t,
          from: t.from === selection.original ? s.value : t.from,
          to: t.to === selection.original ? s.value : t.to,
        })),
      });
    } else if (selection.kind === "transition") {
      const t = { ...selection.value, title: selection.value.title.trim() };
      if (t.from && t.from === t.to) {
        setError("Choose different input and output states.");
        return;
      }
      const action = brain.actions.find((a) => a.id === t.action);
      if (
        action &&
        (action.object !== c.object ||
          (t.to &&
            !action.effects.some(
              (e) => e.property === c.state_property && e.set === t.to,
            )) ||
          (t.from &&
            action.preconditions.some(
              (p) => p.property === c.state_property && p.equals !== t.from,
            )))
      ) {
        setError(
          "The linked action does not match these states. Choose a compatible action or leave it unlinked while drafting.",
        );
        return;
      }
      patch({
        transitions: selection.original
          ? c.transitions.map((item) =>
              item.id === selection.original ? t : item,
            )
          : [...c.transitions, t],
      });
    } else if (selection.kind === "reference") {
      if (
        !selection.value.process ||
        referenceWouldCycle(selection.value.process, process.id)
      ) {
        setError("Choose a process that does not create a circular hierarchy.");
        return;
      }
      patch({
        references: selection.original
          ? (c.references ?? []).map((r) =>
              r.id === selection.original ? selection.value : r,
            )
          : [...(c.references ?? []), selection.value],
      });
    } else if (selection.kind === "handoff") {
      patch({
        handoffs: selection.original
          ? (c.handoffs ?? []).map((h) =>
              h.id === selection.original ? selection.value : h,
            )
          : [...(c.handoffs ?? []), selection.value],
      });
    } else {
      const value = { ...selection.value, title: selection.value.title.trim() };
      const property = brain.objects
        .find((o) => o.id === value.object)
        ?.properties.find((p) => p.id === value.state_property);
      if (
        property?.type === "enum" &&
        value.states.some(
          (s) => !property.options?.some((value) => value === s.value),
        )
      ) {
        setError(
          "Existing states do not match this property's values. Update the states or choose a compatible property.",
        );
        return;
      }
      if (
        (value.object !==
          model.containers.find((item) => item.id === value.id)?.object ||
          value.state_property !==
            model.containers.find((item) => item.id === value.id)
              ?.state_property) &&
        value.transitions.some((t) => t.action)
      ) {
        setError(
          "Unlink existing ontology actions before changing the object binding.",
        );
        return;
      }
      update({
        ...model,
        containers: selection.original
          ? model.containers.map((item) =>
              item.id === selection.original ? value : item,
            )
          : [...model.containers, value],
      });
    }
    const isNew = selection.original === undefined;
    setSelection(null);
    if (isNew)
      window.setTimeout(() => void flow.current?.fitView(fitOptions), 60);
  }
  function remove() {
    if (!selection?.original) return;
    if (selection.kind === "start")
      patch({
        starts: (c.starts ?? []).filter((s) => s.id !== selection.original),
      });
    const disconnectStarts = (target: string) =>
      (c.starts ?? []).map((s) =>
        s.target === target ? { ...s, target: null, handles: undefined } : s,
      );
    if (selection.kind === "reference")
      patch({
        starts: disconnectStarts(rid(selection.original)),
        references: (c.references ?? []).filter(
          (r) => r.id !== selection.original,
        ),
        handoffs: (c.handoffs ?? []).filter(
          (h) =>
            h.from !== rid(selection.original!) &&
            h.to !== rid(selection.original!),
        ),
      });
    if (selection.kind === "handoff")
      patch({
        handoffs: (c.handoffs ?? []).filter((h) => h.id !== selection.original),
      });
    if (selection.kind === "state")
      patch({
        starts: disconnectStarts(sid(selection.original)),
        states: c.states.filter((s) => s.value !== selection.original),
        transitions: c.transitions.map((t) => ({
          ...t,
          from: t.from === selection.original ? null : t.from,
          to: t.to === selection.original ? null : t.to,
        })),
      });
    if (selection.kind === "transition")
      patch({
        starts: disconnectStarts(tid(selection.original)),
        transitions: c.transitions.filter((t) => t.id !== selection.original),
      });
    if (selection.kind === "container" && selection.original !== c.id) {
      const ids = new Set([selection.original]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const item of model.containers)
          if (item.parent && ids.has(item.parent) && !ids.has(item.id)) {
            ids.add(item.id);
            changed = true;
          }
      }
      update({
        ...model,
        containers: model.containers
          .filter((item) => !ids.has(item.id))
          .map((item) => ({
            ...item,
            starts: (item.starts ?? []).map((s) =>
              [...ids].some((id) => s.target === cid(id))
                ? { ...s, target: null, handles: undefined }
                : s,
            ),
            handoffs: (item.handoffs ?? []).filter(
              (h) =>
                ![...ids].some((id) => h.from === cid(id) || h.to === cid(id)),
            ),
          })),
      });
    }
    setSelection(null);
  }
  async function save() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/brain/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: companyId,
          revision: draft.revision,
          kind: "process",
          mode: create ? "create" : "edit",
          id: process.id,
          fields: {
            ...(create
              ? {
                  title: process.title,
                  summary: process.summary,
                  purpose: process.purpose,
                  trigger: process.trigger,
                  process_role: "company-root",
                  body: "Company process map. References existing process definitions; no execution is implied.",
                }
              : {}),
            lifecycle: clean(model),
          },
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not save the process.");
      // Reload the compiled snapshot so ontology references and revision checks stay authoritative.
      try {
        sessionStorage.removeItem(key);
      } catch {
        /* The canonical save succeeded independently of draft storage. */
      }
      setBaseline(model);
      setSavedNotice(true);
      window.setTimeout(() => window.location.reload(), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }
  return (
    <ReferenceContext.Provider
      value={{ source: process.source, enabled: true }}
    >
      <div className="process-map-workspace">
        <div className="process-map-toolbar">
          <div className="process-map-tools">
            <Button
              variant="ghost"
              size="sm"
              title="Undo last change"
              aria-label="Undo last change"
              disabled={!history.length || saving}
              onClick={() => {
                const previous = history.at(-1)!;
                setHistory((h) => h.slice(0, -1));
                update(previous, false);
                setSelection(null);
              }}
            >
              <Undo2 size={15} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => {
                setError("");
                setSelection({
                  kind: "container",
                  original: c.id,
                  value: { ...c },
                });
              }}
            >
              <Settings2 size={14} />
              Process settings
            </Button>
            <div className="process-palette-anchor">
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                aria-expanded={palette}
                onClick={() => setPalette(!palette)}
              >
                <Plus size={15} />
                Add element
              </Button>
              {palette && (
                <div className="process-palette" aria-label="Add an element">
                  {(Object.keys(labels) as ElementKind[]).map((kind) => {
                    const Icon = icons[kind];
                    return (
                      <button
                        key={kind}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            "application/control-station-element",
                            kind,
                          );
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() => add(kind)}
                      >
                        <Icon size={16} />
                        <span>
                          {labels[kind]}
                          <small>
                            {kind === "start"
                              ? "Choose what starts this process"
                              : kind === "state"
                                ? "A stage the object can be in"
                                : kind === "action"
                                  ? "Move between states"
                                  : kind === "automation"
                                    ? "An automatically triggered action"
                                    : kind === "reference"
                                      ? "Use an existing process definition"
                                      : "A process inside this process"}
                          </small>
                        </span>
                      </button>
                    );
                  })}
                  <p>Click to add, or drag onto the map.</p>
                </div>
              )}
            </div>
            <Button
              size="sm"
              disabled={saving || !dirty || stale}
              onClick={() => void save()}
            >
              <Save size={14} />
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
        {(error || stale || storageError) && (
          <div className="process-map-alert" role="alert">
            {error ||
              (stale
                ? "The source has changed. Discard this draft to load the current process before saving."
                : "Draft storage is unavailable. Save before leaving this page.")}
          </div>
        )}
        <div
          className="process-map-stage"
          ref={stage}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(e) => {
            e.preventDefault();
            const kind = e.dataTransfer.getData(
              "application/control-station-element",
            ) as ElementKind;
            if (kind in labels && flow.current)
              add(
                kind,
                snapPoint(
                  flow.current.screenToFlowPosition({
                    x: e.clientX,
                    y: e.clientY,
                  }),
                ),
              );
          }}
        >
          <ReactFlow<GraphNode, Edge>
            key={c.id}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={veroniEdgeTypes}
            onInit={(instance) => {
              flow.current = instance;
            }}
            onNodesChange={changeNodes}
            onNodeDragStart={(_, node) => {
              motion.start(node.id);
              dragStart.current = model;
            }}
            onNodeDragStop={() => {
              const before = dragStart.current;
              if (before) setHistory((h) => [...h.slice(-29), before]);
              dragStart.current = null;
              motion.end();
            }}
            onNodeClick={(_, node) => {
              setError("");
              if (node.data.kind === "reference") node.data.enter?.();
              else node.data.open();
            }}
            onNodeDoubleClick={(_, node) => node.data.enter?.()}
            connectionMode={ConnectionMode.Loose}
            onConnect={connect}
            onMoveStart={(_, viewport) => {
              zoomStart.current = viewport.zoom;
            }}
            onMoveEnd={(event, viewport) => {
              const intentional = !!event || explicitZoom.current;
              explicitZoom.current = false;
              if (
                !intentional ||
                zoomLock.current ||
                selection ||
                palette ||
                dragStart.current
              )
                return;
              if (
                viewport.zoom < zoomStart.current - 0.001 &&
                viewport.zoom < 0.55 &&
                c.parent
              ) {
                enter(c.parent, true);
                return;
              }
              if (
                viewport.zoom < zoomStart.current - 0.001 &&
                viewport.zoom < 0.55 &&
                !c.parent &&
                trail.length
              ) {
                window.location.assign(
                  processHref(trail.at(-1)!, trail.slice(0, -1)),
                );
                return;
              }
              if (viewport.zoom <= zoomStart.current + 0.001 || !stage.current)
                return;
              const rect = stage.current.getBoundingClientRect();
              const pointer =
                event && "clientX" in event
                  ? {
                      x: event.clientX - rect.left,
                      y: event.clientY - rect.top,
                    }
                  : event &&
                      "changedTouches" in event &&
                      event.changedTouches.length
                    ? {
                        x: event.changedTouches[0].clientX - rect.left,
                        y: event.changedTouches[0].clientY - rect.top,
                      }
                    : { x: rect.width / 2, y: rect.height / 2 };
              const target = zoomTarget(layout.nodes, viewport, pointer);
              if (target) {
                const reference = (c.references ?? []).find(
                  (ref) => `reference:${ref.id}` === target,
                );
                if (reference) openReferenced(reference.process);
                else enter(target);
              }
            }}
            onPaneClick={() => {
              setPalette(false);
            }}
            onEdgeClick={(_, edge) => {
              const start = (c.starts ?? []).find(
                (s) => edge.id === `entry:${s.id}`,
              );
              if (start) {
                setSelection({
                  kind: "start",
                  original: start.id,
                  value: { ...start },
                });
                return;
              }
              const handoff = (c.handoffs ?? []).find(
                (h) => edge.id === `handoff:${h.id}`,
              );
              if (handoff) {
                setSelection({
                  kind: "handoff",
                  original: handoff.id,
                  value: { ...handoff },
                });
                return;
              }
              const t = c.transitions.find(
                (item) =>
                  edge.id === `${item.id}:in` || edge.id === `${item.id}:out`,
              );
              if (t)
                setSelection({
                  kind: "transition",
                  original: t.id,
                  value: { ...t },
                });
            }}
            fitView={!cameras[c.id]}
            defaultViewport={cameras[c.id]}
            fitViewOptions={fitOptions}
            minZoom={0.15}
            maxZoom={2.4}
            snapToGrid
            snapGrid={[32, 32]}
            deleteKeyCode={null}
            nodesDraggable={!saving}
            nodesConnectable={!saving}
            edgesReconnectable={false}
            className="veroni-canvas"
            aria-label={`${c.title} process map`}
          >
            <VeroniGrid />
            {process.process_role === "company-root" && !c.parent && (
              <DepartmentOverview
                placements={[
                  ...(c.references ?? []).map((r) => ({
                    id: rid(r.id),
                    department: brain.processes.find((p) => p.id === r.process)
                      ?.group,
                  })),
                  ...children.map((child) => ({
                    id: cid(child.id),
                    department: process.group,
                  })),
                ]}
              />
            )}
            <Controls
              showInteractive={false}
              fitViewOptions={fitOptions}
              onZoomIn={() => {
                explicitZoom.current = true;
              }}
              onZoomOut={() => {
                explicitZoom.current = true;
              }}
              onFitView={() => {
                pauseZoom();
              }}
            />
          </ReactFlow>
          {!nodes.length && (
            <div className="process-map-empty">
              <Workflow size={28} />
              <h2>
                <ReferenceText
                  text={c.parent ? c.title : "Build your process"}
                />
              </h2>
              <p>
                Add a state, action, automation or subprocess.
                <br />
                Drag elements to arrange them. Connect the handles to define the
                flow.
              </p>
              <Button variant="outline" onClick={() => setPalette(true)}>
                <Plus size={14} />
                Add your first element
              </Button>
            </div>
          )}
          {/* Only when it adds something: inside a nested subprocess, after
              arriving from another map, or to switch between root maps. */}
          {(path.length > 1 ||
            trail.some(
              (id) =>
                brain.processes.find((p) => p.id === id)?.process_role !==
                "company-root",
            ) ||
            model.containers.filter((item) => !item.parent).length > 1) && (
            <nav
              aria-label="Process path"
              className="process-map-path process-map-caption nodrag nopan"
            >
              {process.process_role === "company-root" ? (
                <button
                  onClick={() => enter(path[0].id)}
                  aria-current={path.length === 1 ? "location" : undefined}
                >
                  Process Map
                </button>
              ) : (
                <a href="#/processes">Process Map</a>
              )}
              {trail.map((id, i) => {
                const ancestor = brain.processes.find((p) => p.id === id);
                return ancestor?.process_role === "company-root" ? null : (
                  <span key={`process:${id}`}>
                    <ChevronRight size={12} aria-hidden="true" />
                    <a href={processHref(id, trail.slice(0, i))}>
                      <ReferenceText
                        text={ancestor?.title ?? ""}
                        links={false}
                      />
                    </a>
                  </span>
                );
              })}
              {model.containers.filter((item) => !item.parent).length > 1 && (
                <select
                  aria-label="Root process"
                  value={path[0]?.id}
                  onChange={(e) => enter(e.target.value)}
                >
                  {model.containers
                    .filter((item) => !item.parent)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {referenceText(item.title)}
                      </option>
                    ))}
                </select>
              )}
              {path.map((item, i) =>
                process.process_role === "company-root" && i === 0 ? null : (
                  <span key={item.id}>
                    <ChevronRight size={12} aria-hidden="true" />
                    <button
                      onClick={() => enter(item.id)}
                      aria-current={item.id === c.id ? "location" : undefined}
                    >
                      <ReferenceText
                        text={i === 0 ? process.title : item.title}
                        links={false}
                      />
                    </button>
                  </span>
                ),
              )}
            </nav>
          )}
        </div>
        <footer className="process-map-footer">
          <span>
            Drag to arrange · Zoom into subprocesses · Zoom out to return
          </span>
          <span>
            {(c.starts ?? []).length > 0 && `${c.starts!.length} starts · `}
            {c.states.length} states · {c.transitions.length} actions ·{" "}
            {children.length + (c.references?.length ?? 0)} processes
          </span>
          <span>
            {savedNotice
              ? "Saved"
              : dirty
                ? "Unsaved changes"
                : "Definition only"}
          </span>
          {(dirty || stale) && (
            <button
              disabled={saving}
              onClick={() => {
                try {
                  sessionStorage.removeItem(key);
                } catch {
                  /* Canonical reset still works in memory. */
                }
                setDraft({ model: canonical, revision: brain.revision });
                setBaseline(canonical);
                setHistory([]);
                setSelection(null);
                setError("");
              }}
            >
              Discard draft
            </button>
          )}
        </footer>
        {selection && (
          <Sheet
            open
            onOpenChange={(open) => {
              if (!open) {
                setSelection(null);
                setError("");
              }
            }}
          >
            <SheetContent
              className="definition-editor process-element-editor"
              initialFocus={heading}
            >
              <SheetHeader>
                <SheetTitle ref={heading} tabIndex={-1}>
                  {selection.kind === "start"
                    ? `${selection.original ? "Edit" : "Add"} start`
                    : selection.kind === "reference"
                      ? selection.original
                        ? "Process placement"
                        : "Use existing process"
                      : selection.kind === "handoff"
                        ? "Process handoff"
                        : selection.kind === "container"
                          ? selection.original === c.id
                            ? "Process settings"
                            : selection.original
                              ? "Edit subprocess"
                              : "Add subprocess"
                          : `${selection.original ? "Edit" : "Add"} ${selection.kind === "state" ? "state" : selection.value.trigger === "automatic" ? "automation" : "action"}`}
                </SheetTitle>
                <SheetDescription>
                  {selection.kind === "container"
                    ? "A process contains starts, states, actions, automations and other processes."
                    : "Edit this element, then save the process to keep your changes."}
                </SheetDescription>
              </SheetHeader>
              <form onSubmit={apply} className="editor-form">
                <fieldset className="editor-fields" disabled={saving}>
                  {selection.kind === "start" && (
                    <StartEditor
                      value={selection.value}
                      onChange={(value) =>
                        setSelection({ ...selection, value })
                      }
                      processId={process.id}
                      targets={nodes
                        .filter((n) => n.data.kind !== "start")
                        .map((n) => ({ id: n.id, title: n.data.title }))}
                    />
                  )}
                  {selection.kind === "state" && (
                    <>
                      <label className="editor-field">
                        <span>State name</span>
                        <ReferenceInput
                          label="State name"
                          required
                          value={selection.value.label}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                label: e,
                              },
                            })
                          }
                        />
                      </label>
                      <label className="editor-field">
                        <span>Stored value</span>
                        {brain.objects
                          .find((o) => o.id === c.object)
                          ?.properties.find((p) => p.id === c.state_property)
                          ?.type === "enum" ? (
                          <select
                            required
                            value={selection.value.value}
                            onChange={(e) =>
                              setSelection({
                                ...selection,
                                value: {
                                  ...selection.value,
                                  value: e.target.value,
                                },
                              })
                            }
                          >
                            {brain.objects
                              .find((o) => o.id === c.object)
                              ?.properties.find(
                                (p) => p.id === c.state_property,
                              )
                              ?.options?.filter(
                                (v) =>
                                  v === selection.original ||
                                  !c.states.some((s) => s.value === v),
                              )
                              .map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                          </select>
                        ) : (
                          <Input
                            required
                            value={selection.value.value}
                            onChange={(e) =>
                              setSelection({
                                ...selection,
                                value: {
                                  ...selection.value,
                                  value: e.target.value,
                                },
                              })
                            }
                          />
                        )}
                      </label>
                      <p className="editor-info">
                        The stored value belongs to the object's state property.
                        The name is its display label on this map.
                      </p>
                      <div className="process-element-checks">
                        {(["initial", "terminal"] as const).map((flag) => (
                          <label key={flag}>
                            <input
                              type="checkbox"
                              checked={selection.value[flag]}
                              onChange={(e) =>
                                setSelection({
                                  ...selection,
                                  value: {
                                    ...selection.value,
                                    [flag]: e.target.checked,
                                  },
                                })
                              }
                            />
                            {flag === "initial"
                              ? "Initial state"
                              : "Completion state"}
                          </label>
                        ))}
                      </div>
                      {selection.original && (
                        <p className="editor-info">
                          Removing this state disconnects its actions, keeping
                          them on the map.
                        </p>
                      )}
                    </>
                  )}
                  {selection.kind === "transition" && (
                    <>
                      <EntityNameInput
                        value={selection.value.title}
                        mentions={selection.value.mentions}
                        onChange={(title, mentions) =>
                          setSelection({
                            ...selection,
                            value: { ...selection.value, title, mentions },
                          })
                        }
                      />
                      {(["from", "to"] as const).map((field) => (
                        <label className="editor-field" key={field}>
                          <span>
                            {field === "from" ? "Input state" : "Output state"}
                          </span>
                          <select
                            value={selection.value[field] ?? ""}
                            onChange={(e) =>
                              setSelection({
                                ...selection,
                                value: {
                                  ...selection.value,
                                  [field]: e.target.value || null,
                                },
                              })
                            }
                          >
                            <option value="">Not connected yet</option>
                            {c.states
                              .filter((s) => field !== "from" || !s.terminal)
                              .map((s) => (
                                <option value={s.value} key={s.value}>
                                  {referenceText(s.label)}
                                </option>
                              ))}
                          </select>
                        </label>
                      ))}
                      <label className="editor-field">
                        <span>Action runs</span>
                        <select
                          value={selection.value.trigger}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                trigger: e.target
                                  .value as LifecycleTransition["trigger"],
                                ...(e.target.value === "external"
                                  ? { action: null }
                                  : {}),
                              },
                            })
                          }
                        >
                          <option value="manual">Manual action</option>
                          <option value="automatic">
                            Automatic when input state is reached
                          </option>
                          <option value="external">External change</option>
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Ontology action</span>
                        <select
                          disabled={
                            selection.value.trigger === "external" ||
                            !c.state_property
                          }
                          value={selection.value.action ?? ""}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                action: e.target.value || null,
                              },
                            })
                          }
                        >
                          <option value="">Not linked yet</option>
                          {brain.actions
                            .filter(
                              (a) =>
                                a.object === c.object &&
                                a.effects.some(
                                  (e) => e.property === c.state_property,
                                ),
                            )
                            .map((a) => (
                              <option value={a.id} key={a.id}>
                                {a.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <p className="editor-info">
                        Actions change ontology objects. Automations describe an
                        automatic trigger; this editor does not execute them.
                      </p>
                      <fieldset className="editor-field step-tools-field">
                        <legend>Tools used in this step</legend>
                        {stepTools.length ? (
                          <div className="step-tools-options">
                            {stepTools.map((tool) => {
                              const chosen = (
                                selection.value.tools ?? []
                              ).includes(tool.id);
                              return (
                                <button
                                  type="button"
                                  key={tool.id}
                                  aria-pressed={chosen}
                                  className="step-tool-option"
                                  onClick={() => {
                                    const current =
                                      selection.value.tools ?? [];
                                    const tools = chosen
                                      ? current.filter((id) => id !== tool.id)
                                      : [...current, tool.id];
                                    // No tools leaves the field out of
                                    // the Markdown entirely.
                                    const value: LifecycleTransition = {
                                      ...selection.value,
                                      tools,
                                    };
                                    if (!tools.length) delete value.tools;
                                    setSelection({ ...selection, value });
                                  }}
                                >
                                  <ToolMark title={tool.title} />
                                  {tool.title}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="editor-info">
                            No tools yet. Add them in Resources → Tools, then
                            pick the ones this step uses.
                          </p>
                        )}
                      </fieldset>
                      <label className="editor-field">
                        <span>Supporting instructions</span>
                        <select
                          value={selection.value.step ?? ""}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                step: e.target.value || null,
                              },
                            })
                          }
                        >
                          <option value="">No instructions linked</option>
                          {process.steps.map((s) => (
                            <option key={s.id} value={s.id}>
                              {referenceText(s.title)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Conditions and notes</span>
                        <ReferenceInput
                          label="Notes"
                          multiline
                          value={selection.value.notes}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                notes: e,
                              },
                            })
                          }
                        />
                      </label>
                      {selection.value.step && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            const step = selection.value.step!;
                            setSelection(null);
                            onOpenStep(step);
                          }}
                        >
                          Open instructions <ArrowRight size={14} />
                        </Button>
                      )}
                      {selection.value.action && (
                        <EditorButton
                          kind="action"
                          id={selection.value.action}
                          label="Edit ontology action"
                        />
                      )}
                    </>
                  )}
                  {selection.kind === "reference" && (
                    <>
                      <label className="editor-field">
                        <span>Process</span>
                        <select
                          required
                          value={selection.value.process}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                process: e.target.value,
                              },
                            })
                          }
                        >
                          <option value="">Choose a process</option>
                          {brain.processes
                            .filter(
                              (p) => !referenceWouldCycle(p.id, process.id),
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {referenceText(p.title)}
                              </option>
                            ))}
                        </select>
                      </label>
                      {selection.value.process && (
                        <div className="process-responsibility-editor">
                          <p>
                            Responsible department:{" "}
                            {brain.groups.find(
                              (g) =>
                                g.id ===
                                brain.processes.find(
                                  (p) => p.id === selection.value.process,
                                )?.group,
                            )?.name ?? "Not assigned"}
                          </p>
                          <EditorButton
                            kind="process"
                            id={selection.value.process}
                            label="Edit process and department"
                          />
                        </div>
                      )}
                      <p className="editor-info">
                        This uses the original process. Edits are shared
                        everywhere it appears. Removing this window does not
                        delete the process.
                      </p>
                      {selection.value.process && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            openReferenced(selection.value.process)
                          }
                        >
                          Open process <ArrowRight size={14} />
                        </Button>
                      )}
                    </>
                  )}
                  {selection.kind === "handoff" && (
                    <>
                      <label className="editor-field">
                        <span>Handoff name</span>
                        <ReferenceInput
                          label="Handoff name"
                          required
                          value={selection.value.title}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                title: e,
                              },
                            })
                          }
                        />
                      </label>
                      <label className="editor-field">
                        <span>Connection</span>
                        <select
                          value={selection.value.kind}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                kind: e.target.value as ProcessHandoff["kind"],
                              },
                            })
                          }
                        >
                          <option value="handoff">Handoff</option>
                          <option value="feedback">Feedback</option>
                          <option value="information">Information</option>
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Object passed between processes</span>
                        <select
                          value={selection.value.object ?? ""}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                object: e.target.value || null,
                              },
                            })
                          }
                        >
                          <option value="">Not linked</option>
                          {brain.objects.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Notes</span>
                        <ReferenceInput
                          label="Notes"
                          multiline
                          value={selection.value.notes}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                notes: e,
                              },
                            })
                          }
                        />
                      </label>
                      <p className="editor-info">
                        A handoff describes how processes relate. It does not
                        start another process automatically.
                      </p>
                    </>
                  )}
                  {selection.kind === "container" && (
                    <>
                      <label className="editor-field">
                        <span>Process name</span>
                        <ReferenceInput
                          label="Process name"
                          required
                          value={selection.value.title}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                title: e,
                              },
                            })
                          }
                        />
                      </label>
                      <label className="editor-field">
                        <span>Process object</span>
                        <select
                          value={selection.value.object ?? ""}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                object: e.target.value || null,
                                state_property: null,
                              },
                            })
                          }
                        >
                          <option value="">Not linked yet</option>
                          {brain.objects.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>State property</span>
                        <select
                          disabled={!selection.value.object}
                          value={selection.value.state_property ?? ""}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                state_property: e.target.value || null,
                              },
                            })
                          }
                        >
                          <option value="">Not linked yet</option>
                          {brain.objects
                            .find((o) => o.id === selection.value.object)
                            ?.properties.filter((p) =>
                              ["text", "enum"].includes(p.type),
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name ?? p.id}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Notes</span>
                        <ReferenceInput
                          label="Notes"
                          multiline
                          value={selection.value.notes}
                          onChange={(e) =>
                            setSelection({
                              ...selection,
                              value: {
                                ...selection.value,
                                notes: e,
                              },
                            })
                          }
                        />
                      </label>
                      {selection.original && selection.original !== c.id && (
                        <>
                          <Button
                            variant="outline"
                            type="button"
                            onClick={() => enter(selection.original!)}
                          >
                            Open process <ArrowRight size={14} />
                          </Button>
                          <p className="editor-info">
                            Removing this subprocess also removes its nested
                            processes. Use Undo to restore them before saving.
                          </p>
                        </>
                      )}
                    </>
                  )}
                </fieldset>
                {error && (
                  <p className="editor-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="process-element-actions">
                  {selection.original &&
                    !(
                      selection.kind === "container" &&
                      selection.original === c.id
                    ) && (
                      <Button variant="ghost" type="button" onClick={remove}>
                        <Trash2 size={14} />
                        Remove
                      </Button>
                    )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSelection(null);
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit">
                    {selection.original ? "Apply changes" : "Add to map"}
                  </Button>
                </div>
              </form>
            </SheetContent>
          </Sheet>
        )}
      </div>
    </ReferenceContext.Provider>
  );
}
