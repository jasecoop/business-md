// Background routes live only in this page session. Reloading/copying an object
// URL opens the normal object page, while Back/Forward retain the live map.
const backgrounds = new Map<string, string>();
const stateKey = "controlStationObjectContext";
export const isObjectLocation = (location: string) =>
  /^\/business-map\/objects\/[a-z][a-z0-9.-]*(?:\/(?:overview|properties|links|actions))?(?:\?.*)?$/.test(
    location,
  );
const isProcessCanvas = (location: string) => {
  const path = location.split("?")[0];
  return (
    path === "/processes" ||
    (/^\/processes\/[a-z][a-z0-9.-]*(?:\/(?:lifecycle|sipoc|flow|procedure))?$/.test(
      path,
    ) &&
      ![
        "/processes/workflows",
        "/processes/agents",
        "/processes/automations",
      ].includes(path))
  );
};
export function objectContextBackground() {
  if (!isObjectLocation(window.location.hash.slice(1))) return "";
  return backgrounds.get(window.history.state?.[stateKey]) ?? "";
}
function notify() {
  window.dispatchEvent(new PopStateEvent("popstate"));
}
export function openObjectContext(href: string) {
  if (!href.startsWith("#") || !isObjectLocation(href.slice(1))) return false;
  if (objectContextBackground()) {
    window.history.replaceState(window.history.state, "", href);
  } else {
    const background = window.location.hash.slice(1);
    if (!isProcessCanvas(background)) return false;
    const token = crypto.randomUUID();
    backgrounds.set(token, background);
    window.history.pushState(
      { ...window.history.state, [stateKey]: token },
      "",
      href,
    );
  }
  notify();
  return true;
}
export function closeObjectContext() {
  if (objectContextBackground()) window.history.back();
}
export function openObjectPage() {
  const state = { ...window.history.state };
  delete state[stateKey];
  window.history.replaceState(state, "", window.location.href);
  notify();
}
