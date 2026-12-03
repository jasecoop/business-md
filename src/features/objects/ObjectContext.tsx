import { useLayoutEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { DefinitionEditor } from "../editor/DefinitionEditor";
import { ObjectDetail } from "./ObjectDetail";
import {
  closeObjectContext,
  openObjectContext,
  openObjectPage,
} from "./object-context";
import "./object-context.css";

function mapBounds() {
  const bounds = document
    .querySelector(".process-map-stage")
    ?.getBoundingClientRect();
  return bounds && bounds.width > 0
    ? {
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height,
      }
    : {
        left: 16,
        top: 16,
        width: window.innerWidth - 32,
        height: window.innerHeight - 32,
      };
}
export function ObjectContext({ location }: { location: string }) {
  const [bounds, setBounds] = useState(mapBounds);
  const [, , , id, tab = "overview"] = location.split("?")[0].split("/");
  useLayoutEffect(() => {
    const update = () => setBounds(mapBounds());
    const observer = new ResizeObserver(update);
    const stage = document.querySelector(".process-map-stage");
    if (stage) observer.observe(stage);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) closeObjectContext();
      }}
    >
      <SheetContent
        className="object-context-modal"
        style={{ ...bounds, right: "auto", bottom: "auto" }}
      >
        <SheetHeader className="object-context-heading">
          <SheetTitle>Object context</SheetTitle>
          <SheetDescription>
            Close to return to your process map.
          </SheetDescription>
          <a
            className="object-context-open"
            href={`#${location}`}
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey &&
                event.button === 0
              ) {
                event.preventDefault();
                openObjectPage();
              }
            }}
          >
            Open full page <ExternalLink size={13} />
          </a>
        </SheetHeader>
        <div
          className="object-context-body"
          onClickCapture={(event) => {
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            const anchor =
              event.target instanceof Element
                ? event.target.closest("a")
                : null;
            if (
              anchor &&
              openObjectContext(anchor.getAttribute("href") ?? "")
            ) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <ObjectDetail id={id} tab={tab} embedded />
        </div>
        <DefinitionEditor />
      </SheetContent>
    </Sheet>
  );
}
