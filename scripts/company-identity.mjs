// Rename a registered company: change the `title` in its config.md (or
// company.md in an unmigrated workspace) and nothing else. The company ID and
// registry path never change. See docs/workspace-configuration.md.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { companyRoot } from "./companies.mjs";
import { configurationPath } from "./workspace-layout.mjs";

export class IdentityError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function validTitle(value) {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title) throw new IdentityError("Enter a name for the workspace.");
  if (title.length > 120)
    throw new IdentityError("Keep the name under 120 characters.");
  if (/[\u0000-\u001f\u007f]/.test(title))
    throw new IdentityError("The name can't contain line breaks.");
  return title;
}

// A YAML value for the title: plain when it reads back unchanged, otherwise
// double-quoted (JSON strings are valid YAML).
function yamlTitle(title) {
  try {
    if (parse(`title: ${title}`)?.title === title) return title;
  } catch {
    // Fall through to quoting.
  }
  return JSON.stringify(title);
}

export function renameCompany(root, id, value) {
  const title = validTitle(value);
  const file = join(root, configurationPath(root));
  let raw;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    throw new IdentityError("This company has no configuration file.", 404);
  }
  const block = raw.match(/^---(\r?\n)([\s\S]*?)\r?\n---/);
  if (!block) throw new IdentityError("The company configuration is invalid.");
  const [, eol, yaml] = block;
  const meta = parse(yaml);
  if (meta?.id !== id)
    throw new IdentityError("The configuration belongs to another company.", 409);
  const line = `title: ${yamlTitle(title)}`;
  const lines = yaml.split(/\r?\n/);
  const at = lines.findIndex((l) => /^title:/.test(l));
  // A multi-line title value continues on indented lines; replace them too.
  let end = at + 1;
  while (at >= 0 && end < lines.length && /^\s+\S/.test(lines[end])) end++;
  if (at >= 0) lines.splice(at, end - at, line);
  else lines.splice(lines.findIndex((l) => /^id:/.test(l)) + 1, 0, line);
  const nextYaml = lines.join(eol);
  if (parse(nextYaml)?.title !== title || parse(nextYaml)?.id !== id)
    throw new IdentityError("The company configuration is invalid.");
  const next = raw.replace(yaml, () => nextYaml);
  writeFileSync(file + ".tmp", next);
  renameSync(file + ".tmp", file);
  return { id, name: title };
}

export function companyIdentityMiddleware(
  req,
  res,
  next,
  resolveRoot = companyRoot,
) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== "/api/company-identity") return next();
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))
    return send(403, { error: "Local workspace access only." });
  if (req.method !== "POST")
    return send(405, { error: "Unsupported request." });
  if (
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"]?.split(";")[0] !== "application/json" ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return send(403, { error: "Same-origin JSON requests required." });
  let bytes = 0;
  const chunks = [];
  req.on("data", (chunk) => {
    bytes += chunk.length;
    if (bytes <= 10_000) chunks.push(chunk);
  });
  req.on("end", () => {
    if (bytes > 10_000) return send(413, { error: "Request too large." });
    try {
      const company = url.searchParams.get("company");
      let root;
      try {
        root = resolveRoot(company);
      } catch {
        throw new IdentityError("Choose a registered company.", 404);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      send(200, renameCompany(root, company, body.title));
    } catch (e) {
      send(e instanceof IdentityError ? e.status : 400, {
        error:
          e instanceof IdentityError ? e.message : "The request was invalid.",
      });
    }
  });
}
