import {
  Box,
  Boxes,
  Factory,
  Package,
  RotateCcw,
  ShoppingBag,
  Truck,
  UserRound,
  Warehouse,
  KeyRound,
} from "lucide-react";
import { groups, type MapObject } from "./map-model";
import type { CSSProperties } from "react";

const icons = {
  product: Box,
  sku: Boxes,
  supplier: Factory,
  inventory: Warehouse,
  order: ShoppingBag,
  "order-line": Package,
  shipment: Truck,
  customer: UserRound,
  return: RotateCcw,
};

export function ObjectCard({
  object,
  selected = false,
  showProperties = false,
  onShowProperties,
  linkedTitle = false,
}: {
  object: MapObject;
  selected?: boolean;
  showProperties?: boolean;
  onShowProperties?: () => void;
  linkedTitle?: boolean;
}) {
  const group = groups.find((item) => item.id === object.group)!;
  const Icon = icons[object.id as keyof typeof icons] ?? Box;
  return (
    <div
      className={`object-card ${selected ? "is-selected" : ""} ${showProperties ? "shows-properties" : ""}`}
      style={
        {
          "--object-color": group.color,
          "--object-tint": group.tint,
        } as CSSProperties
      }
    >
      <div className="object-card-heading">
        <span
          className="object-icon"
          style={{ color: group.color, background: group.tint }}
        >
          <Icon size={16} aria-hidden="true" />
        </span>
        {linkedTitle ? (
          <a
            className="object-title-link nodrag nopan"
            href={`#/business-map/objects/${object.id}/overview`}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {object.name}
          </a>
        ) : (
          <span>{object.name}</span>
        )}
      </div>
      {showProperties ? (
        <dl
          className="object-properties"
          aria-label={`${object.name} properties`}
        >
          {object.properties.map((property) => (
            <div
              className="object-property"
              key={property.id}
              title={`${property.id}${property.primaryKey ? " · Primary key" : ""}`}
            >
              <dt>
                {property.primaryKey && (
                  <KeyRound size={9} aria-label="Primary key" />
                )}
                <span>{property.name}</span>
              </dt>
              <dd>
                {property.type.charAt(0).toUpperCase() + property.type.slice(1)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>{object.description}</p>
      )}
      <div className="object-card-footer">
        {!showProperties && onShowProperties ? (
          <button
            type="button"
            className="object-properties-trigger nodrag nopan"
            aria-label={`Show ${object.name} properties`}
            onKeyDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onShowProperties();
            }}
          >
            {object.properties.length} properties
          </button>
        ) : (
          <span>{object.properties.length} properties</span>
        )}
        <span className="object-group-tag">{group.name}</span>
      </div>
    </div>
  );
}
