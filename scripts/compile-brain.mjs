import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  agentSources,
  agentState,
  writeAgentCatalogs,
  writeAgentFailure,
} from "./agent-workspace.mjs";

export const sourceRoot = fileURLToPath(
  new URL("../content/footwear-example/", import.meta.url),
);
const outputPath = fileURLToPath(
  new URL("../src/generated/brain.json", import.meta.url),
);
import { compileDocuments } from "./brain-model.mjs";
import { workspaceLayout, workspacePath } from "./workspace-layout.mjs";
function files(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? files(join(dir, entry.name))
        : [join(dir, entry.name)],
    )
    .sort();
}
export function readBrain(root = sourceRoot) {
  const modern = workspaceLayout(root).version === 2;
  const collect = (folder) => existsSync(join(root, folder)) ? files(join(root, folder)) : [];
  const resources = modern ? ["tools", "skills", "assets"].flatMap(type => {
    const dir = join(root, "resources", type);
    return existsSync(dir) ? readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isFile() && e.name.endsWith(".md") && !["CONTEXT.md", "README.md", "AGENTS.md", "_index.md"].includes(e.name))
      .map(e => join(dir, e.name)) : [];
  }) : collect("tools");
  const sourceFiles = [
    ...(existsSync(join(root, "overview.md"))
      ? [join(root, "overview.md")]
      : []),
    ...(modern ? [] : collect("business-map")),
    ...["processes", "people", workspacePath(root, "_shared/agents/profiles"), "intelligence/sources"].flatMap(collect),
    ...resources,
  ]
    .sort()
    .filter((file) => file.endsWith(".md"))
    .map((file) => ({
      source: relative(root, file).replaceAll("\\", "/"),
      raw: readFileSync(file, "utf8"),
    }));
  const viewRaw = readFileSync(
    join(root, ".control-station/views/business-map.json"),
    "utf8",
  );
  const brain = compileDocuments(sourceFiles, JSON.parse(viewRaw));
  const documents = brain.documents;
  const revision = createHash("sha256")
    .update(
      documents.map((d) => d.source + "\n" + d.raw).join("\n") +
        "\n" +
        viewRaw +
        "\n" +
        agentSources(root)
          .map((d) => d.path + "\n" + d.raw)
          .join("\n"),
    )
    .digest("hex");
  brain.revision = revision;
  brain.layoutVersion = modern ? 2 : 1;
  brain.agent = agentState(root, brain);
  return brain;
}
export function compileBrain(root = sourceRoot, output = outputPath) {
  let brain;
  try {
    brain = readBrain(root);
  } catch (error) {
    writeAgentFailure(root, error);
    throw error;
  }
  writeAgentCatalogs(root, brain);
  const json = JSON.stringify(brain, null, 2) + "\n";
  if (!existsSync(output) || readFileSync(output, "utf8") !== json) {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output + ".tmp", json);
    renameSync(output + ".tmp", output);
  }
  const indexPath = join(dirname(output), "agent-index.json");
  const indexJson =
    JSON.stringify(
      { revision: brain.revision, entries: brain.index },
      null,
      2,
    ) + "\n";
  if (!existsSync(indexPath) || readFileSync(indexPath, "utf8") !== indexJson) {
    writeFileSync(indexPath + ".tmp", indexJson);
    renameSync(indexPath + ".tmp", indexPath);
  }
  return brain;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const brain = compileBrain();
  console.log(
    `Compiled ${brain.index.length} Markdown definitions · ${brain.revision.slice(0, 12)}`,
  );
}
