export const memoryFolders = [
  "Contacts",
  "Meetings",
  "Projects",
  "Knowledge",
  "Unfiled",
];

// Legacy roots remain readable; new workspaces use the four main folders.
// The storage adapter validates and converts labels to safe physical paths.
export function validMemoryFolder(value) {
  if (typeof value !== "string" || value.length > 300) return false;
  const parts = value.split("/");
  return (
    [...memoryFolders, "Organisations", "Sources"].includes(parts[0]) &&
    parts.length <= 5 &&
    !(parts[0] === "Unfiled" && parts.length > 1) &&
    parts.every(
      (part) =>
        part.length > 0 &&
        part.length <= 80 &&
        part === part.trim() &&
        part !== "." &&
        part !== ".." &&
        !/[\\\x00-\x1f\x7f]/.test(part),
    )
  );
}

export function memoryFolderPaths(values) {
  const paths = new Set(memoryFolders);
  for (const value of values) {
    if (!validMemoryFolder(value)) continue;
    const parts = value.split("/");
    parts.forEach((_, index) => paths.add(parts.slice(0, index + 1).join("/")));
  }
  return [...paths].sort((a, b) => {
    const root =
      memoryFolders.indexOf(a.split("/")[0]) -
      memoryFolders.indexOf(b.split("/")[0]);
    return root || a.localeCompare(b);
  });
}

export function folderContains(parent, folder) {
  return folder === parent || folder.startsWith(parent + "/");
}
