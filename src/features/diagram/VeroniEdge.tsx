import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  useReactFlow,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import {
  anchoredPoints,
  automaticPoints,
  midpoint,
  moveLineSegment,
  nearestLineSegment,
  roundedLinePath,
  snap,
  type GridPoint,
} from "./geometry.mjs";

export type VeroniEdgeData = {
  plainLabel?: string;
  bends?: GridPoint[];
  offset?: number;
  save?: (id: string, bends?: GridPoint[]) => void;
  open?: () => void;
};
export type DiagramEdge = Edge<VeroniEdgeData, "veroni">;

type Gesture = {
  points: GridPoint[];
  index: number;
  start: { x: number; y: number };
  pointerId: number;
  moved: boolean;
};

export function VeroniEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  label,
  style,
  data,
}: EdgeProps<DiagramEdge>) {
  const { screenToFlowPosition } = useReactFlow();
  const [draft, setDraft] = useState<GridPoint[] | null>(null);
  const [editing, setEditing] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const draftRef = useRef<GridPoint[] | null>(null);
  const saveRef = useRef(data?.save);
  useEffect(() => {
    saveRef.current = data?.save;
  }, [data?.save]);
  const start: GridPoint = [sourceX, sourceY],
    end: GridPoint = [targetX, targetY];
  const points =
    draft ??
    (data?.bends?.length
      ? anchoredPoints(start, end, sourcePosition, targetPosition, data.bends)
      : automaticPoints(
          start,
          end,
          sourcePosition,
          targetPosition,
          data?.offset,
        ));
  const center = midpoint(points);
  const labelSegment = nearestLineSegment(points, center);
  const labelWidth =
    points[labelSegment][1] === points[labelSegment + 1][1]
      ? Math.max(
          56,
          Math.min(
            170,
            Math.abs(points[labelSegment + 1][0] - points[labelSegment][0]) -
              12,
          ),
        )
      : 170;

  useEffect(() => {
    function move(event: PointerEvent) {
      const g = gesture.current;
      if (!g || g.pointerId !== event.pointerId) return;
      const point = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      const horizontal = g.points[g.index][1] === g.points[g.index + 1][1];
      const delta = snap(
        horizontal ? point.y - g.start.y : point.x - g.start.x,
      );
      if (delta) g.moved = true;
      draftRef.current = moveLineSegment(g.points, g.index, delta);
      setDraft(draftRef.current);
    }
    function finish(event: PointerEvent) {
      const g = gesture.current;
      if (!g || g.pointerId !== event.pointerId) return;
      if (!g.moved) setEditing((v) => !v);
      if (g.moved && draftRef.current)
        saveRef.current?.(id, draftRef.current.slice(1, -1));
      gesture.current = null;
      draftRef.current = null;
      setDraft(null);
    }
    function cancel() {
      gesture.current = null;
      draftRef.current = null;
      setDraft(null);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        cancel();
        setEditing(false);
      }
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancel);
    };
  }, [id, screenToFlowPosition]);

  function begin(event: ReactPointerEvent, index: number) {
    if (event.button !== 0 || !data?.save) return;
    event.preventDefault();
    event.stopPropagation();
    const capture = event.currentTarget.closest(".react-flow");
    capture?.setPointerCapture(event.pointerId);
    gesture.current = {
      points,
      index,
      start: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      pointerId: event.pointerId,
      moved: false,
    };
    draftRef.current = null;
  }
  return (
    <>
      <BaseEdge
        id={id}
        path={roundedLinePath(points)}
        markerEnd={markerEnd}
        style={{ stroke: "#181818", strokeWidth: 1.5, ...style }}
        interactionWidth={0}
      />
      {points.slice(0, -1).map((point, i) => (
        <path
          key={i}
          className="veroni-edge-hit nodrag nopan"
          data-edge-id={id}
          data-segment={i}
          d={`M ${point.join(" ")} L ${points[i + 1].join(" ")}`}
          style={{
            cursor: data?.save
              ? point[1] === points[i + 1][1]
                ? "ns-resize"
                : "ew-resize"
              : "pointer",
          }}
          onPointerDown={(event) => begin(event, i)}
          onClick={(event) => {
            event.stopPropagation();
            if (!data?.save) data?.open?.();
            else if (event.detail === 0) setEditing((v) => !v);
          }}
        >
          <title>
            {data?.save ? "Drag to reshape this connection" : "Edit connection"}
          </title>
        </path>
      ))}
      <EdgeLabelRenderer>
        <div
          className="veroni-edge-module nodrag nopan"
          style={{
            transform: `translate(-50%, -50%) translate(${center[0]}px, ${center[1]}px)`,
          }}
        >
          <button
            className="veroni-link-label"
            title={data?.plainLabel ?? String(label ?? "Connection")}
            style={{
              maxWidth: labelWidth,
              cursor: data?.save ? "grab" : "pointer",
            }}
            aria-label={
              data?.save
                ? `${data?.plainLabel ?? label}. Drag to reshape; arrow keys move the path; Enter opens options.`
                : `Edit connection: ${data?.plainLabel ?? label ?? "Connection"}`
            }
            aria-expanded={data?.save ? editing : undefined}
            onPointerDown={(event) =>
              begin(event, nearestLineSegment(points, center))
            }
            onClick={(event) => {
              event.stopPropagation();
              if (!data?.save) data?.open?.();
              else if (event.detail === 0) setEditing((v) => !v);
            }}
            onKeyDown={(event) => {
              if (!data?.save || !event.key.startsWith("Arrow")) return;
              event.preventDefault();
              event.stopPropagation();
              const i = nearestLineSegment(points, center);
              const delta =
                event.key === "ArrowUp" || event.key === "ArrowLeft" ? -32 : 32;
              data?.save?.(id, moveLineSegment(points, i, delta).slice(1, -1));
            }}
          >
            {label || "Connection"}
          </button>
          {editing && (
            <div
              className="veroni-link-options"
              role="group"
              aria-label="Connection options"
            >
              <span>Drag a line or label to reshape.</span>
              <button
                disabled={!data?.bends}
                onClick={() => {
                  data?.save?.(id);
                  setEditing(false);
                }}
              >
                Reset path
              </button>
              {data?.open && (
                <button onClick={data.open}>Open definition</button>
              )}
              <button onClick={() => setEditing(false)}>Close</button>
            </div>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const veroniEdgeTypes = { veroni: VeroniEdge };
