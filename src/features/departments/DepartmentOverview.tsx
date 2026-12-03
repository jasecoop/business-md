import { useEffect, useRef, type CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import { useReactFlow, useStore } from "@xyflow/react";
import brain from "../../lib/brain";
import "./departments.css";

export function DepartmentOverview({
  placements,
}: {
  placements: { id: string; department?: string | null }[];
}) {
  const visible = useStore((state) => state.transform[2] < 0.35);
  const { fitView, getZoom, zoomTo } = useReactFlow();
  const overview = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = overview.current;
    if (!visible || !element) return;
    function onWheel(event: WheelEvent) {
      // Let an overflowing mobile overview scroll; pinching still zooms the map.
      if (!event.ctrlKey && element!.scrollHeight > element!.clientHeight)
        return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      void zoomTo(getZoom() * 2 ** (-delta * (event.ctrlKey ? 0.01 : 0.002)));
    }
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [visible, getZoom, zoomTo]);
  if (!visible) return null;
  const processes = brain.processes.filter(
    (p) => p.process_role !== "company-root",
  );
  function explore(department: string | null) {
    const nodes = placements
      .filter((p) => (p.department ?? null) === department)
      .map((p) => ({ id: p.id }));
    if (nodes.length)
      void fitView({
        nodes,
        minZoom: 0.65,
        maxZoom: 0.9,
        padding: 0.35,
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 300,
      });
    else window.location.assign("#/business-map/departments");
  }
  const unassigned = processes.filter((p) => !p.group).length;
  return (
    <section
      ref={overview}
      className="department-overview nodrag nopan"
      aria-label="Company departments"
    >
      <div className="department-overview-heading">
        <strong>Departments</strong>
        <span>Zoom in to explore processes</span>
      </div>
      <div className="department-overview-grid">
        {brain.groups.map((department) => {
          const count = processes.filter(
            (p) => p.group === department.id,
          ).length;
          return (
            <button
              type="button"
              className="department-overview-card nodrag nopan"
              key={department.id}
              style={
                { "--department-color": department.color } as CSSProperties
              }
              onClick={() => explore(department.id)}
              aria-label={`Explore ${department.name}`}
            >
              <span className="department-overview-kind">
                Department <ArrowUpRight size={15} />
              </span>
              <strong>{department.name}</strong>
              <span>
                {count} {count === 1 ? "process" : "processes"}
              </span>
            </button>
          );
        })}
        {!!unassigned && (
          <button
            type="button"
            className="department-overview-card department-overview-unassigned nodrag nopan"
            onClick={() => explore(null)}
          >
            <span className="department-overview-kind">
              Not assigned <ArrowUpRight size={15} />
            </span>
            <strong>No department</strong>
            <span>{unassigned} processes</span>
          </button>
        )}
      </div>
    </section>
  );
}
