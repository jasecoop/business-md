// Create and register a new local company for onboarding, in one step:
//
//   npm run onboard:setup -- "Harbour Kitchens"
//   npm run onboard:setup -- --folder=business.md "Harbour Kitchens"
//
// The company folder is created next to this application folder (for
// example ~/business-md/harbour-kitchens beside ~/business-md/control-station),
// or, with --folder, at that path inside it (the onboarding layout:
// ~/Documents/harbour-kitchens-control-station/business.md), from the starter
// template, and
// registered in config/companies.json with a relative path. Prints the
// company ID. See ONBOARDING.md.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readBrain } from "./compile-brain.mjs";
import { setupAgent } from "./setup-agent.mjs";

const app = resolve(fileURLToPath(new URL("..", import.meta.url)));

export function companyId(name) {
  const id = String(name ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "co-$1")
    .slice(0, 60)
    .replace(/-+$/, "");
  if (!id) throw Error("Give the business a name.");
  return id;
}

const yamlString = (value) => JSON.stringify(value); // JSON strings are YAML

// Add a company to the registry with a path relative to the registry file.
export function registerCompany(registry, id, root) {
  const config = JSON.parse(readFileSync(registry, "utf8"));
  let path = relative(dirname(registry), root).replaceAll("\\", "/") + "/";
  if (!path.startsWith(".")) path = "./" + path;
  config.companies[id] = path;
  writeFileSync(registry, JSON.stringify(config, null, 2) + "\n");
}

export function createCompany(
  name,
  { appRoot = app, parent = dirname(appRoot), folder, registry = join(appRoot, "config/companies.json") } = {},
) {
  const title = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!title || title.length > 120) throw Error("Give the business a name of up to 120 characters.");
  const id = companyId(title);
  const root = folder ? resolve(appRoot, folder) : join(parent, id);
  if (folder && relative(appRoot, root).startsWith(".."))
    throw Error("The workspace folder must be inside the Control Station folder.");
  const config = JSON.parse(readFileSync(registry, "utf8"));
  if (Object.hasOwn(config.companies, id) || existsSync(root))
    throw Error(`A company called "${id}" already exists at ${root}. Choose another name, or keep using it.`);

  cpSync(join(appRoot, "_templates/company-agent"), root, { recursive: true });
  const file = join(root, "config.md");
  writeFileSync(
    file,
    readFileSync(file, "utf8")
      .replace(/^id: .*$/m, `id: ${id}`)
      .replace(/^title: .*$/m, `title: ${yamlString(title)}`),
  );
  mkdirSync(join(root, ".control-station/views"), { recursive: true });
  writeFileSync(
    join(root, ".control-station/views/business-map.json"),
    JSON.stringify({ groups: {}, objects: {} }, null, 2) + "\n",
  );
  setupAgent(id, () => root);

  registerCompany(registry, id, root);

  readBrain(root); // fails loudly if the new company doesn't compile
  return { id, title, root };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    const args = process.argv.slice(2);
    const folder = args.find((a) => a.startsWith("--folder="))?.slice("--folder=".length);
    const name = args.filter((a) => !a.startsWith("--folder=")).join(" ");
    const { id, title, root } = createCompany(name, { folder });
    console.log(
      [
        `Created "${title}" (company ID: ${id}) at ${root}.`,
        "",
        `Onboarding tools: node --experimental-strip-types scripts/onboarding-cli.mjs ${id} <tool> '<json>'`,
        `App: npm run dev, then http://127.0.0.1:5181/?company=${id}#/processes`,
      ].join("\n"),
    );
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

