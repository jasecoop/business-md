import { Loader } from "@/components/ui/loader";
import "./features/workspace/workspace.css";
import { lazy, Suspense, useSyncExternalStore } from "react";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { StationSidebar } from "@/features/workspace/StationSidebar";
import { HostedTools } from "@/features/company-tools/HostedTools";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ObjectsCanvas } from "@/features/objects/ObjectsCanvas";
import { Departments } from "@/features/departments/Departments";
import { CompanyProcesses } from "@/features/processes/CompanyProcesses";
import { ObjectsList } from "@/features/objects/ObjectsList";
import { Catalogue } from "@/features/catalogue/Catalogue";
import { ObjectDetail } from "@/features/objects/ObjectDetail";
import { objects } from "@/features/objects/map-model";
import { DefinitionEditor } from "@/features/editor/DefinitionEditor";

import { Processes, ProcessWorkspace } from "@/features/processes/Processes";
import { Agents } from "@/features/processes/ProcessDirectories";

import { ObjectContext } from "@/features/objects/ObjectContext";
import { objectContextBackground } from "@/features/objects/object-context";
import { Connections } from "@/features/connections/Connections";
import { Directory } from "@/features/directory/Directory";
import { Dashboard } from "@/features/overview/Dashboard";
import { Activity } from "@/features/overview/Activity";

import brain, { companyId, companyName, hosted, toolsOnly } from "@/lib/brain";
import { referenceText } from "@/lib/entity-references.mjs";

import { FeatureGate } from "@/features/plan/FeatureGate";
import { SetupCard } from "@/features/onboarding/SetupCard";
const PlanSettings = lazy(() => import("@/features/plan/PlanSettings"));
const MemoryWorkspace = lazy(() => import("@/features/memory/MemoryWorkspace"));
const Sources = lazy(() =>
  import("@/features/intelligence/Sources").then((m) => ({
    default: m.Sources,
  })),
);
// The optional Business Mapper wizard, opened from onboarding's Done screen.
const BusinessMapper = lazy(() =>
  import("@/features/business-mapper/BusinessMapper").then((m) => ({
    default: m.BusinessMapper,
  })),
);
const Onboarding = lazy(() =>
  import("@/features/onboarding/Onboarding").then((m) => ({
    default: m.Onboarding,
  })),
);
const MemoryConnections = lazy(
  () => import("@/features/memory/MemoryConnections"),
);

const businessMapItems = [
  { label: "Departments", path: "/business-map/departments" },
  { label: "Objects", path: "/business-map/objects" },
  { label: "Properties", path: "/business-map/properties" },
  { label: "Links", path: "/business-map/link-types" },
  { label: "Actions", path: "/business-map/actions" },
];

const mainItems = [
  { label: "Tools", path: "/tools" },
  { label: "Skills", path: "/skills" },
  { label: "Assets", path: "/assets" },
  { label: "People", path: "/people" },
];
const overviewItems = [{ label: "Dashboard", path: "/dashboard" }];
const processItems = [
  { label: "Workflows", path: "/processes/workflows" },
  { label: "Agents", path: "/processes/agents" },
];

const validPaths = new Set([
  "/activity",
  "/onboarding",
  "/memory",
  "/personal-memory",
  "/intelligence/sources",
  "/settings/connections",
  "/settings/plan",
  "/business-map",
  "/business-map/map",
  "/business-map/object-map",
  "/business-map/mapper",
  ...businessMapItems.map((item) => item.path),
  ...mainItems.map((item) => item.path),
  ...processItems.map((item) => item.path),
  ...overviewItems.map((item) => item.path),
]);

function subscribeToNavigation(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function currentPath() {
  const [path, query] = window.location.hash.slice(1).split("?");
  if (
    path === "/tools/connections/company" ||
    path === "/tools/connections/personal"
  )
    return hosted ? path : "/tools";
  if (
    path === "/processes" ||
    path === "/business-map/map" ||
    path === "/processes/automations" ||
    path === "/business-map" ||
    !path
  )
    return "/processes";
  if (
    /^\/business-map\/objects\/[a-z][a-z0-9.-]*(?:\/(overview|properties|links|actions))?$/.test(
      path,
    )
  )
    return query ? `${path}?${query}` : path;
  if (
    /^\/processes\/[a-z][a-z0-9.-]*(?:\/(lifecycle|sipoc|flow|procedure))?$/.test(
      path,
    )
  )
    return query ? `${path}?${query}` : path;
  if (
    /^\/processes\/[a-z][a-z0-9.-]*\/automation\/[a-z][a-z0-9.-]*$/.test(path)
  )
    return path;
  if (/^\/(tools|skills|assets|people)\/[a-z][a-z0-9.-]*$/.test(path))
    return path;
  if (["/activity", "/memory", "/personal-memory"].includes(path))
    return query ? `${path}?${query}` : path;
  if (path === "/business-map/action-groups") return "/business-map/actions";
  if (path === "/business-map/groups") return "/business-map/departments";
  if (path === "/business-map/object-types") return "/business-map/objects";
  if (path === "/business-map") return "/business-map/map";
  return validPaths.has(path) ? path : "/processes";
}

export function App() {
  const location = useSyncExternalStore(subscribeToNavigation, currentPath);
  const background = useSyncExternalStore(
    subscribeToNavigation,
    objectContextBackground,
  );
  const pageLocation = background || location;
  const requestedPath = pageLocation.split("?")[0];
  const path =
    toolsOnly && !/^\/(tools|skills|assets)(?:\/[^/]+)?$/.test(requestedPath)
      ? "/tools"
      : requestedPath;
  const connectionTab =
    hosted && path.match(/^\/tools\/connections\/(company|personal)$/)?.[1];
  const directoryRoute = path.match(
    /^\/(tools|skills|assets|people)(?:\/([^/]+))?$/,
  );
  const processRoute = path.match(
    /^\/processes\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/,
  );
  // A single workflow page shows "Workflows / <name>" in the breadcrumb.
  const workflowTitle =
    processRoute && !["workflows", "agents"].includes(processRoute[1])
      ? referenceText(
          brain.processes.find((p) => p.id === processRoute[1])?.title ??
            "Workflow",
        )
      : null;
  const isMemory = path === "/memory" || path === "/personal-memory";
  const memoryQuery = new URLSearchParams(pageLocation.split("?")[1]);
  const isMap = path === "/processes" || path === "/business-map/object-map";
  const isObjects = path === "/business-map/objects";
  const objectRoute = path.match(
    /^\/business-map\/objects\/([^/]+)(?:\/([^/]+))?$/,
  );
  const objectName = objects.find(
    (object) => object.id === objectRoute?.[1],
  )?.name;
  const catalogue =
    path === "/business-map/properties"
      ? "properties"
      : path === "/business-map/link-types"
        ? "link-types"
        : path === "/business-map/actions"
          ? "actions"
          : null;
  const pageLabel = objectRoute
    ? "Objects"
    : path === "/processes"
      ? "Map"
      : path === "/business-map/mapper"
        ? "Business Mapper"
        : path === "/processes/agents"
          ? "Agents"
          : path === "/processes/workflows"
            ? "Workflows"
            : processRoute
              ? "Processes"
              : businessMapItems.find((item) => item.path === path)?.label;
  const isSources = path === "/intelligence/sources";
  const section = isSources
    ? "Intelligence"
    : isMemory
    ? path === "/personal-memory"
      ? "Your space"
      : companyName
    : path === "/settings/connections" || path === "/settings/plan"
      ? "Settings"
      : path === "/processes/agents" ||
          /^\/(tools|skills|assets)(?:\/|$)/.test(path)
        ? "Resources"
        : path.startsWith("/business-map") ||
            (path.startsWith("/processes") && path !== "/processes/agents")
          ? "Processes"
          : "Workspace";
  const breadcrumb = isSources
    ? "Sources"
    : isMemory
    ? path === "/personal-memory"
      ? "Personal memory"
      : "Memory"
    : path === "/settings/connections"
      ? "Connections"
      : path === "/settings/plan"
        ? "Plan & keys"
        : (pageLabel ??
          (directoryRoute
            ? directoryRoute[1]
            : (path.split("/").filter(Boolean).at(-1) ?? "Dashboard")));
  // Onboarding is full screen, outside the workspace shell.
  if (path === "/onboarding")
    return (
      <Suspense fallback={<Loader screen label="Getting set up" />}>
        <Onboarding />
      </Suspense>
    );
  return (
    <TooltipProvider>
      <SidebarProvider className="station-shell">
        <StationSidebar location={path} />
        {!background && <DefinitionEditor />}
        <SidebarInset
          aria-label="Workspace"
          className="station-workspace"
          data-map={isMap}
          data-memory={
            isMemory ||
            path === "/settings/connections" ||
            path === "/settings/plan"
          }
        >
          <header className="station-breadcrumb">
            <SidebarTrigger />
            <nav aria-label="Breadcrumb">
              {workflowTitle ? (
                <>
                  <a href="#/processes/workflows">Workflows</a>
                  <span aria-hidden="true">/</span>
                  <span>{workflowTitle}</span>
                </>
              ) : (
                <>
                  <span>{section}</span>
                  <span aria-hidden="true">/</span>
                  {objectRoute ? (
                    <>
                      <a href="#/business-map/objects">Objects</a>
                      <span aria-hidden="true">/</span>
                      <span>{objectName ?? "Object"}</span>
                    </>
                  ) : (
                    <span>{breadcrumb}</span>
                  )}
                </>
              )}
            </nav>
          </header>
          {path === "/memory" ? (
            <FeatureGate feature="memory">
              <Suspense fallback={<Loader label="Loading memory" />}>
                <MemoryWorkspace
                  key={`${companyId}-${path}-${memoryQuery.get("document") ?? ""}`}
                  scope="company"
                  requestedId={memoryQuery.get("document") ?? undefined}
                  reviewRequested={memoryQuery.get("review") === "1"}
                />
              </Suspense>
            </FeatureGate>
          ) : isMemory ? (
            <Suspense fallback={<Loader label="Loading memory" />}>
              <MemoryWorkspace
                key={`${companyId}-${path}-${memoryQuery.get("document") ?? ""}`}
                scope={path === "/personal-memory" ? "personal" : "company"}
                requestedId={memoryQuery.get("document") ?? undefined}
                reviewRequested={memoryQuery.get("review") === "1"}
              />
            </Suspense>
          ) : isSources ? (
            <Suspense fallback={<Loader label="Loading sources" />}>
              <Sources />
            </Suspense>
          ) : path === "/settings/connections" ? (
            <Suspense fallback={<Loader label="Loading connections" />}>
              <MemoryConnections />
            </Suspense>
          ) : path === "/dashboard" ? (
            <Dashboard />
          ) : path === "/business-map/mapper" ? (
            <Suspense fallback={<Loader label="Loading the Business Mapper" />}>
              <BusinessMapper />
            </Suspense>
          ) : path === "/settings/plan" ? (
            <Suspense fallback={<Loader label="Loading your plan" />}>
              <PlanSettings />
            </Suspense>
          ) : path === "/activity" ? (
            <>
              {/* Shown above the plan gate, so a new company can always find
                  onboarding. */}
              <SetupCard />
              <FeatureGate feature="activity">
                <Activity
                  workId={new URLSearchParams(pageLocation.split("?")[1]).get(
                    "work",
                  )}
                />
              </FeatureGate>
            </>
          ) : connectionTab ? (
            <Connections
              key={connectionTab}
              station={companyId}
              tab={connectionTab === "company" ? "company" : "personal"}
            />
          ) : directoryRoute &&
            ["tools", "skills", "assets"].includes(directoryRoute[1]) ? (
            <HostedTools
              key={directoryRoute[1] + (directoryRoute[2] ?? "")}
              resourceType={
                directoryRoute[1] === "skills"
                  ? "skill"
                  : directoryRoute[1] === "assets"
                    ? "asset"
                    : "tool"
              }
              id={directoryRoute[2]}
            />
          ) : directoryRoute ? (
            <Directory
              key={directoryRoute[1]}
              kind={directoryRoute[1] as "tools" | "people"}
              id={directoryRoute[2]}
            />
          ) : path === "/business-map/departments" ? (
            <Departments />
          ) : path === "/processes" ? (
            <CompanyProcesses />
          ) : path === "/processes/workflows" ? (
            <Processes />
          ) : path === "/processes/agents" ? (
            <Agents
              agentId={new URLSearchParams(pageLocation.split("?")[1]).get(
                "agent",
              )}
            />
          ) : processRoute ? (
            <ProcessWorkspace
              key={pageLocation}
              id={processRoute[1]}
              view={processRoute[2]}
              automationId={processRoute[3]}
            />
          ) : objectRoute ? (
            <ObjectDetail
              key={`${objectRoute[1]}/${objectRoute[2] ?? "overview"}`}
              id={objectRoute[1]}
              tab={objectRoute[2]}
            />
          ) : path === "/business-map/object-map" ? (
            <ObjectsCanvas />
          ) : isObjects ? (
            <ObjectsList />
          ) : catalogue ? (
            <Catalogue key={catalogue} kind={catalogue} />
          ) : (
            <div className="flex-1" />
          )}
        </SidebarInset>
        {background && <ObjectContext location={location} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
