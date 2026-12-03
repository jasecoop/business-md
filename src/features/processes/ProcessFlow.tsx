import { scopedKey } from "../../lib/brain.ts";
import { useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  type Node,
  type NodeProps,
  type NodeChange,
} from "@xyflow/react";
import {
  ArrowRight,
  GitBranch,
  UserRound,
  Zap,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { kindLabel, type Process, type Step } from "./process-data";
import { tools } from "../directory/directory-data";
import "@xyflow/react/dist/style.css";

type StepNode = Node<{ step: Step; open: (id: string) => void }, "step">;
function StepCard({ data }: NodeProps<StepNode>) {
  const step = data.step,
    Icon = step.approval_required
      ? ShieldCheck
      : step.step_type === "decision"
        ? GitBranch
        : step.step_type === "action" ||
            step.step_type === "automation-proposal" ||
            step.step_type === "automation"
          ? Zap
          : UserRound;
  return (
    <div
      className={`process-flow-card ${step.step_type === "automation-proposal" ? "is-proposal" : ""} ${step.step_type === "automation" ? "is-automated" : ""} ${step.approval_required ? "is-approval" : ""}`}
    >
      <Handle id="forward-target" type="target" position={Position.Left} />
      <Handle
        id="branch-target"
        type="target"
        position={Position.Top}
        style={{ left: "35%", opacity: 0 }}
      />
      <Handle
        id="branch-source"
        type="source"
        position={Position.Top}
        style={{ left: "65%", opacity: 0 }}
      />
      <span className="process-flow-kind">
        <Icon size={12} />
        {step.approval_required
          ? "Human approval required"
          : kindLabel(step.step_type)}
      </span>
      <button className="nodrag nopan" onClick={() => data.open(step.id)}>
        {step.title}
        <ArrowRight size={13} />
      </button>
      <span className="process-flow-role">{step.responsible}</span>
      {!!step.tools?.length && (
        <div className="process-node-tools">
          {step.tools.map((id) => (
            <a key={id} href={`#/tools/${id}`} className="nodrag nopan">
              <Wrench size={10} />
              {tools.find((t) => t.id === id)?.title ?? id}
            </a>
          ))}
        </div>
      )}
      {step.automation && (
        <span className="process-node-hint">
          Click to view{" "}
          {step.step_type === "automation" ? "automation" : "opportunity"}
        </span>
      )}
      {!step.outcomes.length && <span className="process-end">End</span>}
      <Handle id="forward-source" type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { step: StepCard };
const fitOptions = { padding: 0.15 };
const initialViewport = { x: 40, y: 160, zoom: 1 };
const layoutKey = (id: string) =>
  scopedKey(`control-station.process.${id}.layout.v2`);
function initialNodes(
  process: Process,
  open: (id: string) => void,
): StepNode[] {
  let saved: Record<string, { x: number; y: number }> = {};
  try {
    saved = JSON.parse(localStorage.getItem(layoutKey(process.id)) ?? "{}");
  } catch {
    /* Defaults remain available. */
  }
  return process.steps.map((step, index) => {
    const point = saved?.[step.id];
    return {
      id: step.id,
      type: "step",
      position:
        point && Number.isFinite(point.x) && Number.isFinite(point.y)
          ? point
          : { x: index * 340, y: 0 },
      data: { step, open },
      ariaLabel: step.title,
    };
  });
}
export function ProcessFlow({
  process,
  onOpen,
}: {
  process: Process;
  onOpen: (id: string) => void;
}) {
  const [nodes, setNodes] = useState(() => initialNodes(process, onOpen));
  function change(changes: NodeChange<StepNode>[]) {
    setNodes((current) => applyNodeChanges(changes, current));
  }
  return (
    <div className="process-flow">
      <ReactFlow
        nodes={nodes}
        edges={process.transitions.map((edge, index) => {
          const from = process.steps.findIndex((step) => step.id === edge.from);
          const to = process.steps.findIndex((step) => step.id === edge.to);
          const branch = to !== from + 1;
          return {
            id: `${edge.from}/${edge.outcome}`,
            source: edge.from,
            target: edge.to,
            sourceHandle: branch ? "branch-source" : "forward-source",
            targetHandle: branch ? "branch-target" : "forward-target",
            label: edge.outcome.replaceAll("-", " "),
            type: "smoothstep",
            pathOptions: { offset: branch ? 40 + index * 16 : 20 },
            markerEnd: { type: MarkerType.ArrowClosed, color: "#8b9892" },
            style: { stroke: "#9caaa3" },
            labelStyle: { fontSize: 11, fill: "#65736d" },
          };
        })}
        nodeTypes={nodeTypes}
        onNodesChange={change}
        onNodeDoubleClick={(_, node) => onOpen(node.id)}
        onNodeDragStop={() => {
          try {
            localStorage.setItem(
              layoutKey(process.id),
              JSON.stringify(
                Object.fromEntries(nodes.map((n) => [n.id, n.position])),
              ),
            );
          } catch {
            /* Presentation storage is optional. */
          }
        }}
        nodesConnectable={false}
        edgesReconnectable={false}
        defaultViewport={initialViewport}
        minZoom={0.2}
        maxZoom={1.8}
        fitViewOptions={fitOptions}
      >
        <Background gap={24} color="#dde4df" />
        <Controls showInteractive={false} />
      </ReactFlow>
      <p className="process-flow-caption">
        Pan across to follow the flow · Click a step to open it · Fit view to
        see all steps
      </p>
    </div>
  );
}
