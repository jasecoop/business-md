import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parse } from "yaml";
import { workspaceLayout } from "./workspace-layout.mjs";
import { validMemoryFolder } from "../src/features/memory/memory-folders.mjs";

export function folderMemory(root) {
  return basename(root) === "memory" && workspaceLayout(dirname(root)).version === 2;
}
export function memoryFolderPath(folder) {
  if (!validMemoryFolder(folder)) throw new Error("Invalid memory folder.");
  const parts = folder.split("/");
  if (["Organisations", "Sources", "Unfiled"].includes(parts[0])) {
    parts[0] = { Organisations: "Organisations", Sources: "Research", Unfiled: "Unfiled" }[parts[0]];
    parts.unshift("Knowledge");
  }
  return parts.map(p => p.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "folder").join("/");
}
export function memoryDocumentPath(root, meta) {
  return folderMemory(root) ? `${memoryFolderPath(meta.folder)}/${meta.id}.md` : `documents/${meta.id}.md`;
}
// Only native records belong to the service. Ordinary source notes and nested
// client workspaces remain outside the parent company's Memory API.
export function memoryDocumentPaths(root) {
  const result = new Map();
  if (!folderMemory(root)) {
    const dir = join(root, "documents");
    if (existsSync(dir)) for (const file of readdirSync(dir))
      if (/^[a-z0-9][a-z0-9-]*\.md$/.test(file)) result.set(file.slice(0, -3), `documents/${file}`);
    return result;
  }
  function visit(relative) {
    const dir = join(root, relative);
    if (!existsSync(dir) || existsSync(join(dir, "config.md")) || existsSync(join(dir, "company.md"))) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name.startsWith(".")) continue;
      const path = `${relative}/${entry.name}`;
      if (entry.isDirectory()) visit(path);
      else if (/^[a-z0-9][a-z0-9-]*\.md$/.test(entry.name)) {
        const raw = readFileSync(join(root, path), "utf8");
        const header = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
        if (!header || !header.includes("control_station")) continue;
        const meta = parse(header)?.control_station;
        if (!meta) continue;
        if (meta?.schema !== 1 || meta.scope !== "company" || entry.name !== `${meta.id}.md`) throw new Error(`Invalid memory record: ${path}`);
        if (result.has(meta.id)) throw new Error(`Duplicate memory document: ${meta.id}`);
        result.set(meta.id, path);
      }
    }
  }
  for (const dir of ["contacts", "meetings", "projects", "knowledge"]) visit(dir);
  return result;
}
