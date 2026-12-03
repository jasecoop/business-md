import brain from "../../lib/brain.ts";
import { useEffect, useRef, useState } from "react";
import { ReactFlowProvider, useStore } from "@xyflow/react";
import {
  ArrowRight,
  Check,
  Expand,
  Link2,
  RotateCcw,
  WandSparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Map2D } from "./Map2D";
import {
  defaultLayout,
  primaryGroups as groups,
  primaryObjects as objects,
  primaryRelationships as relationships,
  restoreLayout,
  STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  OVERVIEW_ZOOM,
  PROPERTIES_ZOOM,
  type Layout,
  type Point,
} from "./map-model";
import "./objects.css";
import { WorkspaceNote } from "../workspace/WorkspaceNote";
import { snapPoint } from "../diagram/geometry.mjs";

function snapLayout(layout: Layout): Layout {
  return Object.fromEntries(
    Object.entries(layout).map(([id, point]) => [id, snapPoint(point)]),
  );
}

const gridStorageKey = `${STORAGE_KEY}.veroni.v1`;
function gridLayout(layout: Layout): Layout {
  return snapLayout(
    Object.fromEntries(
      Object.entries(layout).map(([id, point]) => [
        id,
        { x: point.x * 1.5, y: point.y * 1.5 },
      ]),
    ),
  );
}
function readSavedLayout() {
  try {
    const grid = localStorage.getItem(gridStorageKey);
    if (grid) return snapLayout(restoreLayout(grid));
    // Preserve the arrangement and add breathing room for connection modules once.
    return gridLayout(
      restoreLayout(
        localStorage.getItem(STORAGE_KEY) ??
          localStorage.getItem(LEGACY_STORAGE_KEY),
      ),
    );
  } catch {
    return gridLayout(defaultLayout());
  }
}

export function ObjectsCanvas() {
  return (
    <ReactFlowProvider>
      <ObjectsCanvasContent />
    </ReactFlowProvider>
  );
}

function ObjectsCanvasContent() {
  const [layout, setLayout] = useState<Layout>(readSavedLayout);
  const overview = useStore((state) => state.transform[2] < OVERVIEW_ZOOM);
  const showProperties = useStore(
    (state) => state.transform[2] >= PROPERTIES_ZOOM,
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(true);
  const [saved, setSaved] = useState("Saved on this device");
  const [previousLayout, setPreviousLayout] = useState<Layout | null>(null);
  const flow = useRef<{
    fitView: (options?: {
      padding?: number;
      duration?: number;
      nodes?: { id: string }[];
      minZoom?: number;
      maxZoom?: number;
      includeHiddenNodes?: boolean;
    }) => Promise<boolean>;
  } | null>(null);
  const selectedObject = objects.find((item) => item.id === selected);
  const selectedGroup = groups.find(
    (item) => item.id === selectedObject?.group,
  );
  const previousOverview = useRef(overview);

  useEffect(() => {
    // A diagram can now extend far beyond the overview. Bring the buckets
    // back into view when crossing into layer 1, wherever the user was working.
    if (overview && !previousOverview.current)
      void flow.current?.fitView({
        nodes: groups.map((group) => ({ id: group.id })),
        includeHiddenNodes: true,
        padding: 0.12,
        maxZoom: 0.32,
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 250,
      });
    previousOverview.current = overview;
  }, [overview]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          gridStorageKey,
          JSON.stringify({ version: 2, positions: layout }),
        );
        setSaved("Saved on this device");
      } catch {
        setSaved("Layout not saved — browser storage is unavailable");
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [layout]);

  function move(changes: { id: string; position: Point }[]) {
    if (!changes.length) return;
    setLayout((current) => {
      const next = { ...current };
      for (const change of changes)
        next[change.id] = snapPoint(change.position);
      return next;
    });
    setSaved("Saving layout…");
    setPreviousLayout(null);
  }

  function fit() {
    void flow.current?.fitView({
      padding: 0.12,
      ...(overview ? { maxZoom: 0.32 } : { minZoom: 0.4 }),
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 350,
    });
  }

  function tidy() {
    setPreviousLayout(layout);
    const defaults = gridLayout(defaultLayout());
    setLayout({
      ...layout,
      ...Object.fromEntries(
        (overview ? groups : objects).map((item) => [
          item.id,
          defaults[item.id],
        ]),
      ),
    });
    setSaved("Saving layout…");
    // Fit after React Flow receives the new positions.
    requestAnimationFrame(() => requestAnimationFrame(fit));
  }

  function selectObject(id: string | null) {
    setSelected(id);
    const object = objects.find((item) => item.id === id);
    if (overview && object)
      void flow.current?.fitView({
        nodes: [{ id: object.id }],
        includeHiddenNodes: true,
        padding: 0.2,
        minZoom: 0.85,
        maxZoom: 1.1,
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 350,
      });
  }

  return (
    <section className="objects-page" aria-label="Map">
      <header className="objects-heading veroni-page-heading">
        <div className="veroni-page-title">
          <h1>Map</h1>
          <span>{objects.length} objects</span>
        </div>
        <div className="objects-toolbar">
          <select
            className="object-finder"
            aria-label="Find an object"
            value={selected ?? ""}
            onChange={(event) => selectObject(event.target.value || null)}
          >
            <option value="">Find an object…</option>
            {objects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <div className="objects-toolbar-actions">
            <Button
              size="icon"
              variant={showAll ? "secondary" : "ghost"}
              aria-pressed={showAll}
              disabled={overview}
              title={
                overview
                  ? "Zoom in to see object connections"
                  : "Show all object connections"
              }
              onClick={() => setShowAll((value) => !value)}
            >
              <Link2 />
              <span className="sr-only">Connections</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={tidy}
              title={
                overview
                  ? "Arrange department summaries neatly"
                  : "Arrange object cards neatly"
              }
            >
              <WandSparkles />
              <span className="sr-only">Tidy layout</span>
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Fit map to screen"
              title="Fit map to screen"
              onClick={fit}
            >
              <Expand />
            </Button>
            <WorkspaceNote
              text={
                brain.presentation?.notice ||
                "Drag objects or connections to arrange the map. Zoom in to explore properties. Layout changes save on this device."
              }
            />
          </div>
        </div>
      </header>
      <div
        className="objects-stage veroni-surface"
        role="region"
        aria-label="Business Map"
      >
        <Map2D
          overview={overview}
          showProperties={showProperties}
          layout={layout}
          selected={selected}
          showAll={showAll}
          onSelect={selectObject}
          onMove={move}
          onReady={(instance) => {
            flow.current = instance;
          }}
        />
        <div className="map-caption">
          <span className="map-layer-label">
            {overview ? "Departments" : showProperties ? "Properties" : "Objects"}
          </span>
          <span className="map-caption-dot" />
          {groups.length} departments <span>·</span> {objects.length} objects
        </div>
        {previousLayout && (
          <div className="layout-undo" role="status">
            Layout tidied
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setLayout(previousLayout);
                setPreviousLayout(null);
                requestAnimationFrame(() => requestAnimationFrame(fit));
              }}
            >
              <RotateCcw />
              Undo
            </Button>
          </div>
        )}
        {!overview && selectedObject && selectedGroup && (
          <aside
            className="object-inspector"
            aria-label={`${selectedObject.name} details`}
          >
            <div className="flex items-center justify-between">
              <span className="inspector-eyebrow">OBJECT</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close object details"
                onClick={() => setSelected(null)}
              >
                <X />
              </Button>
            </div>
            <h2>{selectedObject.name}</h2>
            <span
              className="inspector-group"
              style={{ color: selectedGroup.color }}
            >
              <span style={{ background: selectedGroup.color }} />
              {selectedGroup.name}
            </span>
            <p>{selectedObject.description}</p>
            <a
              className="object-inspector-open"
              href={`#/business-map/objects/${selectedObject.id}/overview`}
            >
              Open object <ArrowRight size={13} />
            </a>
            <div className="inspector-divider" />
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Properties</span>
              <span>{selectedObject.properties.length}</span>
            </div>
            <h3>Connections</h3>
            <div className="inspector-links">
              {relationships
                .filter(
                  (link) => link.from === selected || link.to === selected,
                )
                .map((link) => {
                  const other = objects.find(
                    (item) =>
                      item.id ===
                      (link.from === selected ? link.to : link.from),
                  )!;
                  return (
                    <button
                      key={link.id}
                      onClick={() => selectObject(other.id)}
                    >
                      <span>
                        <small>
                          {link.from === selected
                            ? link.label
                            : `${other.name} ${link.label}`}
                        </small>
                        {other.name}
                      </span>
                      <ArrowRight size={14} />
                    </button>
                  );
                })}
            </div>
          </aside>
        )}
      </div>
      <footer className="objects-footer">
        <span>
          {overview
            ? "Zoom in to reveal objects · Drag departments to arrange"
            : showProperties
              ? "Property names and types · Key icon marks the primary key · Drag objects anywhere"
              : "Drag objects or connections · 32px grid · Click a title to open · Zoom in for properties"}
        </span>
        <span role="status">
          <Check size={12} aria-hidden="true" />
          {saved}
        </span>
      </footer>
    </section>
  );
}
