import { useId } from "react";
import { useViewport } from "@xyflow/react";
import "./veroni.css";
import "./modules.css";

/** Shares the canvas transform so cells stay aligned while panning and zooming. */
export function VeroniGrid() {
  const id = useId().replaceAll(":", "");
  const { x, y, zoom } = useViewport();
  return (
    <svg className="veroni-grid" aria-hidden="true">
      <defs>
        <pattern
          id={id}
          width={32}
          height={32}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${x} ${y}) scale(${zoom})`}
        >
          <rect x="0.5" y="0.5" width="31" height="31" rx="0" fill="#f0f0f0" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
