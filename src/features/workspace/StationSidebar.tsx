import { useState } from "react";
import {
  Activity,
  Brain,
  Building2,
  ChevronDown,
  ChevronsUpDown,
  LayoutDashboard,
  ListChecks,
  LockKeyhole,
  Network,
  Settings2,
  Lock,
  Sparkles,
  Library,
  type LucideIcon,
  CircleUserRound,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  companies,
  companyId,
  hosted,
  switchCompany,
  toolsOnly,
} from "@/lib/brain";
import "./station-sidebar.css";
import { useLocked } from "@/features/plan/FeatureGate";
const processLinks = [
  ["Map", "/processes"],
  ["Workflows", "/processes/workflows"],
  ["Departments", "/business-map/departments"],
  ["Objects", "/business-map/objects"],
  ["Properties", "/business-map/properties"],
  ["Links", "/business-map/link-types"],
  ["Actions", "/business-map/actions"],
];
export function StationSidebar({ location }: { location: string }) {
  const path = location.split("?")[0];
  const [processOpen, setProcessOpen] = useState(true);
  const [resourcesOpen, setResourcesOpen] = useState(true);
  const [intelligenceOpen, setIntelligenceOpen] = useState(true);
  const resourceLinks = [
    ["Tools", "/tools"],
    ["Skills", "/skills"],
    ["Assets", "/assets"],
    ...(!toolsOnly
      ? [
          ["Agents", "/processes/agents"],
          ["People", "/people"],
        ]
      : []),
  ];
  const intelligenceLinks = [
    ["Sources", "/intelligence/sources"],
    ["Memory", "/memory"],
  ];
  const resourceActive = resourceLinks.some(
    ([, target]) => path === target || path.startsWith(target + "/"),
  );
  const { isMobile, setOpenMobile } = useSidebar();
  const close = () => {
    if (isMobile) setOpenMobile(false);
  };
  // Locked features stay visible: opening one shows what it does and how to
  // unlock it (own key on Free, or upgrade to Paid).
  const locked: Record<string, boolean> = {
    "/activity": useLocked("activity"),
    "/memory": useLocked("memory"),
  };
  function item(
    label: string,
    target: string,
    Icon: LucideIcon,
    active = path === target || path.startsWith(target + "/"),
  ) {
    return (
      <SidebarMenuItem key={target}>
        <SidebarMenuButton
          render={
            <a
              href={"#" + target}
              aria-current={active ? "page" : undefined}
              onClick={close}
            />
          }
          isActive={active}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
          {locked[target] && (
            <Lock className="station-nav-lock" aria-label="Locked" />
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }
  const mapActive =
    path.startsWith("/processes") && path !== "/processes/agents";
  const processActive = mapActive || path.startsWith("/business-map");
  // A single process page (/processes/<id>) belongs under Workflows.
  const workflowActive =
    path.startsWith("/processes/") && path !== "/processes/agents";
  const processItemActive = (target: string) =>
    target === "/processes"
      ? path === "/processes"
      : target === "/processes/workflows"
        ? workflowActive
        : path === target || path.startsWith(target + "/");
  const linkActive = (target: string) =>
    path === target || path.startsWith(target + "/");
  // An expandable section: the label opens its first page, the chevron
  // shows or hides its pages.
  function section(
    label: string,
    Icon: LucideIcon,
    links: string[][],
    open: boolean,
    setOpen: (open: boolean) => void,
    active: boolean,
    itemActive: (target: string) => boolean = linkActive,
  ) {
    return (
      <Collapsible
        key={label}
        open={open}
        onOpenChange={setOpen}
        render={<SidebarMenuItem />}
      >
        <SidebarMenuButton
          render={
            <a
              href={"#" + links[0][1]}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                setOpen(true);
                close();
              }}
            />
          }
          isActive={active}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </SidebarMenuButton>
        <CollapsibleTrigger
          render={<SidebarMenuAction aria-label={`Toggle ${label} menu`} />}
        >
          <ChevronDown className={open ? "station-sidebar-expanded" : ""} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {links.map(([name, target]) => (
              <SidebarMenuSubItem key={target}>
                <SidebarMenuSubButton
                  render={
                    <a
                      href={"#" + target}
                      aria-current={itemActive(target) ? "page" : undefined}
                      onClick={close}
                    />
                  }
                  isActive={itemActive(target)}
                >
                  <span>{name}</span>
                  {locked[target] && (
                    <Lock className="station-nav-lock" aria-label="Locked" />
                  )}
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </Collapsible>
    );
  }
  return (
    <Sidebar collapsible="offcanvas" className="station-sidebar">
      <SidebarHeader className="station-sidebar-header">
        <div className="station-sidebar-company">
          <span className="station-sidebar-mark">
            <Building2 size={18} />
          </span>
          <div>
            <label htmlFor="company-switcher" className="sr-only">
              Company
            </label>
            <select
              id="company-switcher"
              value={companyId}
              onChange={(e) => switchCompany(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span>Control Station</span>
          </div>
          <ChevronsUpDown
            className="station-sidebar-chevron"
            size={14}
            aria-hidden="true"
          />
        </div>
      </SidebarHeader>
      <SidebarContent className="station-sidebar-content">
        <nav aria-label="Main navigation">
          {!toolsOnly && (
            <SidebarGroup className="station-sidebar-primary">
              <SidebarMenu>
                {item("Activity", "/activity", Activity)}
              </SidebarMenu>
            </SidebarGroup>
          )}
          <SidebarGroup>
            <SidebarMenu>
              {!toolsOnly &&
                section(
                  "Processes",
                  Network,
                  processLinks,
                  processOpen,
                  setProcessOpen,
                  processActive,
                  processItemActive,
                )}
              {section(
                "Resources",
                Library,
                resourceLinks,
                resourcesOpen,
                setResourcesOpen,
                resourceActive,
              )}
              {!toolsOnly &&
                section(
                  "Intelligence",
                  Brain,
                  intelligenceLinks,
                  intelligenceOpen,
                  setIntelligenceOpen,
                  intelligenceLinks.some(([, target]) => linkActive(target)),
                )}
            </SidebarMenu>
          </SidebarGroup>
        </nav>
        {!toolsOnly && (
          <SidebarGroup className="station-sidebar-personal">
            <SidebarGroupLabel>Your space</SidebarGroupLabel>
            <nav aria-label="Personal navigation">
              <SidebarMenu>
                {item("Personal memory", "/personal-memory", LockKeyhole)}
              </SidebarMenu>
            </nav>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter className="station-sidebar-footer">
        <nav aria-label="Workspace navigation">
          <SidebarMenu>
            {!toolsOnly && (
              <>
                {item("Dashboard", "/dashboard", LayoutDashboard)}
                {item("Settings", "/settings/connections", Settings2)}
                {item("Plan & keys", "/settings/plan", Sparkles)}
                {item("Onboarding", "/onboarding", ListChecks)}
              </>
            )}
            {hosted && (
              <SidebarMenuItem>
                <SidebarMenuButton render={<a href="/stations.html" />}>
                  <Building2 />
                  <span>Manage stations</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
            {hosted && (
              <SidebarMenuItem>
                <SidebarMenuButton render={<a href="/account.html" />}>
                  <CircleUserRound />
                  <span>Account</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </nav>
      </SidebarFooter>
    </Sidebar>
  );
}
