import brain, { scopedKey } from "../../lib/brain.ts";
import { useMemo, useState, type CSSProperties } from "react";
import {
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useReactFlow,
  useStore,
  type Node,
  type NodeChange,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import { Maximize2 } from "lucide-react";
import { ObjectCard } from "./ObjectCard";
import {
  CARD,
  primaryGroups as groups,
  primaryObjects as objects,
  visibleRelationships,
  type Layout,
  type MapGroup,
  type MapObject,
} from "./map-model";
import "@xyflow/react/dist/style.css";
import { VeroniGrid } from "../diagram/VeroniGrid";
import { veroniEdgeTypes, type DiagramEdge } from "../diagram/VeroniEdge";
import { useCardMotion } from "../diagram/use-card-motion";
import { useRoutes } from "../diagram/use-routes";
import { snapPoint } from "../diagram/geometry.mjs";

type ObjectNode = Node<
  { object: MapObject; showProperties: boolean },
  "object"
>;
type GroupNode = Node<{ group: MapGroup }, "businessGroup">;
type MapNode = ObjectNode | GroupNode;

function ObjectNodeView({ data, selected }: NodeProps<ObjectNode>) {
  const { fitView } = useReactFlow();
  return (
    <>
      {[Position.Left, Position.Right, Position.Top, Position.Bottom].map(
        (position) => (
          <Handle
            key={`target-${position}`}
            id={`target-${position}`}
            type="target"
            position={position}
            isConnectable={false}
          />
        ),
      )}
      <div className="diagram-card-surface">
        <ObjectCard
          linkedTitle
          object={data.object}
          selected={selected}
          showProperties={data.showProperties}
          onShowProperties={() =>
            void fitView({
              nodes: [{ id: data.object.id }],
              minZoom: 1.5,
              maxZoom: 1.6,
              padding: 0.2,
              duration: matchMedia("(prefers-reduced-motion: reduce)").matches
                ? 0
                : 350,
            })
          }
        />
      </div>
      {[Position.Left, Position.Right, Position.Top, Position.Bottom].map(
        (position) => (
          <Handle
            key={`source-${position}`}
            id={`source-${position}`}
            type="source"
            position={position}
            isConnectable={false}
          />
        ),
      )}
    </>
  );
}

function GroupNodeView({ data }: NodeProps<GroupNode>) {
  const { group } = data;
  const zoom = useStore((state) => state.transform[2]);
  const { fitView } = useReactFlow();
  const members = objects.filter((item) => item.group === group.id);
  return (
    <div
      className="map-group"
      style={{ "--group-color": group.color } as CSSProperties}
    >
      <div
        className="map-group-summary map-group-title"
        style={{ color: group.color }}
      >
        <div
          className="map-group-summary-content"
          style={{
            transform: `scale(${1 / zoom})`,
            width: Math.max(72, group.width * zoom - 24),
          }}
        >
          <strong>{group.name}</strong>
          <div
            className="map-group-squares"
            role="img"
            aria-label={`${members.length} objects in ${group.name}`}
          >
            {members.map((object) => (
              <span
                key={object.id}
                title={object.name}
                style={{ background: group.color }}
              />
            ))}
          </div>
          <button
            className="map-group-explore nodrag nopan"
            aria-label={`Zoom into ${group.name}`}
            title="Zoom in to reveal objects"
            onClick={() =>
              void fitView({
                nodes: members.map((object) => ({ id: object.id })),
                includeHiddenNodes: true,
                padding: 0.2,
                minZoom: 0.85,
                maxZoom: 1.1,
                duration: matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? 0
                  : 350,
              })
            }
          >
            <Maximize2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

const nodeTypes = { object: ObjectNodeView, businessGroup: GroupNodeView };
// Keep this stable so selecting a card cannot overwrite a queued group zoom.
const initialFitOptions = {
  padding: 0.12,
  ...(brain.presentation?.initialMinZoom
    ? { minZoom: Math.min(brain.presentation.initialMinZoom, 0.4) }
    : {}),
};

export function Map2D({
  overview,
  showProperties,
  layout,
  selected,
  showAll,
  onSelect,
  onMove,
  onReady,
}: {
  overview: boolean;
  showProperties: boolean;
  layout: Layout;
  selected: string | null;
  showAll: boolean;
  onSelect: (id: string | null) => void;
  onMove: (
    changes: { id: string; position: { x: number; y: number } }[],
  ) => void;
  onReady: (instance: ReactFlowInstance<MapNode, DiagramEdge>) => void;
}) {
  const motion = useCardMotion();
  const { routes, save, error } = useRoutes(
    scopedKey(
      `control-station.map.routes.v1.${brain.presentation?.layoutRevision ?? "1"}`,
    ),
  );
  const [measurements, setMeasurements] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const nodes: MapNode[] = useMemo(
    () => [
      ...groups.map((group): GroupNode => ({
        id: group.id,
        type: "businessGroup",
        data: { group },
        position: snapPoint(layout[group.id]),
        style: {
          width: Math.ceil(group.width / 32) * 32,
          height: Math.ceil(group.height / 32) * 32,
        },
        width: Math.ceil(group.width / 32) * 32,
        height: Math.ceil(group.height / 32) * 32,
        measured: measurements[group.id],
        hidden: !overview,
        dragHandle: ".map-group-title",
        selectable: false,
        ariaLabel: `${group.name} summary. Drag to arrange the overview.`,
      })),
      ...objects.map((object): ObjectNode => {
        const group = groups.find((item) => item.id === object.group)!;
        return {
          id: object.id,
          type: "object",
          data: { object, showProperties },
          position: snapPoint(layout[object.id]),
          style: { width: CARD.width, height: CARD.height },
          width: CARD.width,
          height: CARD.height,
          measured: measurements[object.id],
          selected: selected === object.id,
          hidden: overview,
          ariaLabel: `${object.name}. ${group.name}. Use arrow keys to move on the canvas.`,
        };
      }),
    ],
    [layout, selected, overview, showProperties, measurements],
  );

  const edges: DiagramEdge[] = (
    overview ? [] : visibleRelationships(selected, showAll)
  ).map((link) => {
    const from = layout[link.from],
      to = layout[link.to];
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const sourceSide =
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? "right"
          : "left"
        : dy >= 0
          ? "bottom"
          : "top";
    const targetSide = {
      right: "left",
      left: "right",
      top: "bottom",
      bottom: "top",
    }[sourceSide];
    return {
      id: link.id,
      source: link.from,
      target: link.to,
      sourceHandle: `source-${sourceSide}`,
      targetHandle: `target-${targetSide}`,
      label: link.label,
      type: "veroni",
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: "#181818",
        width: 12,
        height: 12,
      },
      data: {
        bends: routes[link.id],
        save,
        open: () => {
          window.location.hash = `/business-map/objects/${link.from}/links`;
        },
      },
    };
  });

  function changeNodes(changes: NodeChange<MapNode>[]) {
    const dimensions = changes.flatMap((change) =>
      change.type === "dimensions" && change.dimensions
        ? [{ id: change.id, size: change.dimensions }]
        : [],
    );
    if (dimensions.length)
      setMeasurements((current) => {
        const next = { ...current };
        for (const { id, size } of dimensions) next[id] = size;
        return next;
      });
    onMove(
      changes.flatMap((change) =>
        change.type === "position" && change.position
          ? [{ id: change.id, position: change.position }]
          : [],
      ),
    );
    for (const change of changes)
      if (
        change.type === "select" &&
        change.selected &&
        objects.some((item) => item.id === change.id)
      )
        onSelect(change.id);
  }

  return (
    <ReactFlow<MapNode, DiagramEdge>
      nodes={nodes.map((node) => ({
        ...node,
        ...motion.appearance(node.id),
        style: { ...node.style, ...motion.appearance(node.id).style },
      }))}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={veroniEdgeTypes}
      onNodesChange={changeNodes}
      onNodeDragStart={(_, node) => motion.start(node.id)}
      onNodeDragStop={motion.end}
      onNodeClick={(_, node) => {
        if (node.type === "object") onSelect(node.id);
      }}
      onPaneClick={() => onSelect(null)}
      onInit={onReady}
      fitView
      fitViewOptions={initialFitOptions}
      minZoom={0.25}
      maxZoom={2.4}
      nodesConnectable={false}
      edgesReconnectable={false}
      elementsSelectable
      deleteKeyCode={null}
      selectionOnDrag={false}
      snapToGrid
      snapGrid={[32, 32]}
      aria-label="Objects canvas"
      className="objects-flow veroni-canvas"
    >
      <VeroniGrid />
      {error && (
        <div className="veroni-storage-warning" role="status">
          Connection layout could not be saved on this device.
        </div>
      )}
      <Controls
        showInteractive={false}
        position="bottom-left"
        fitViewOptions={
          overview
            ? { maxZoom: 0.32, padding: 0.12 }
            : { minZoom: 0.4, padding: 0.12 }
        }
      />
    </ReactFlow>
  );
}
