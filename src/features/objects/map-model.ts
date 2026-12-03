import { companyId, scopedKey } from "../../lib/brain.ts";
import brain from "../../lib/brain.ts";

export type Point = { x: number; y: number };
export type Layout = Record<string, Point>;
export type MapProperty = {
  id: string;
  name: string;
  type: string;
  required: boolean;
  primaryKey: boolean;
  definitionId: string;
  shared: boolean;
  source: string;
  description: string;
  options: string[];
  unit: string;
};
export type MapGroup = {
  id: string;
  name: string;
  color: string;
  tint: string;
  width: number;
  height: number;
  position: Point;
};
export type MapObject = {
  id: string;
  name: string;
  group: string;
  description: string;
  primary?: boolean;
  properties: MapProperty[];
  position: Point;
};

export const CARD = { width: 224, height: 128 };
export const OVERVIEW_ZOOM = 0.35;
export const PROPERTIES_ZOOM = 1.35;
export const STORAGE_KEY =
  companyId === "footwear-example"
    ? "control-station.objects.layout.v2"
    : scopedKey(
        `control-station.objects.layout.v2.${brain.presentation?.layoutRevision ?? "1"}`,
      );
export const LEGACY_STORAGE_KEY =
  companyId === "footwear-example"
    ? "control-station.objects.layout.v1"
    : scopedKey(
        `control-station.objects.layout.v1.${brain.presentation?.layoutRevision ?? "1"}`,
      );

// Generated from validated Markdown; presentation positions come from view settings.
export const groups = (brain.groups as MapGroup[]).filter((group) =>
  brain.objects.some((object) => object.group === group.id),
);
export const objects = brain.objects as MapObject[];
export const relationships = brain.relationships;
export const primaryObjects = objects.filter((o) => o.primary !== false);
export const primaryGroups = groups.filter((g) =>
  primaryObjects.some((o) => o.group === g.id),
);
export const primaryRelationships = relationships.filter(
  (l) =>
    primaryObjects.some((o) => o.id === l.from) &&
    primaryObjects.some((o) => o.id === l.to),
);

export function defaultLayout(): Layout {
  return Object.fromEntries([
    ...groups.map((group) => [group.id, { ...group.position }]),
    ...objects.map((object) => {
      const group = groups.find((item) => item.id === object.group)!;
      return [
        object.id,
        {
          x: group.position.x + object.position.x,
          y: group.position.y + object.position.y,
        },
      ];
    }),
  ]);
}

export function restoreLayout(raw: string | null): Layout {
  const layout = defaultLayout();
  if (!raw) return layout;
  try {
    const saved = JSON.parse(raw);
    if (
      ![1, 2].includes(saved?.version) ||
      !saved.positions ||
      typeof saved.positions !== "object"
    )
      return layout;
    for (const id of Object.keys(layout)) {
      const point = saved.positions[id];
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y))
        layout[id] = { x: point.x, y: point.y };
    }
    // Old card coordinates were relative to a group. Preserve their on-canvas
    // positions once, then keep diagram and summary positions independent.
    if (saved.version === 1)
      for (const object of objects) {
        const point = saved.positions[object.id];
        const relative =
          point && Number.isFinite(point.x) && Number.isFinite(point.y)
            ? point
            : object.position;
        layout[object.id] = {
          x: layout[object.group].x + relative.x,
          y: layout[object.group].y + relative.y,
        };
      }
  } catch {
    /* Invalid browser storage should not prevent opening the map. */
  }
  return layout;
}

export function visibleRelationships(
  selected: string | null,
  showAll: boolean,
) {
  return primaryRelationships.filter(
    (link) => showAll || link.from === selected || link.to === selected,
  );
}
