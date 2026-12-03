import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { safeFile } from "./agent-workspace.mjs";
import { readBrain, compileBrain } from "./compile-brain.mjs";
import { companyRoot } from "./companies.mjs";
import {
  changeSession,
  emptyInput,
  mapperError,
} from "../shared/business-mapper.ts";
import { mapperPacket, publication } from "../shared/mapper-publication.mjs";

const statePath = ".control-station/mapper/session.json";
function write(root, path, raw) {
  const file = safeFile(root, path);
  safeFile(root, path + ".tmp");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + ".tmp", raw);
  renameSync(file + ".tmp", file);
}
export function localMapper(root, company, operation = "get", body = {}) {
  const brain = readBrain(root);
  const file = safeFile(root, statePath);
  const session = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : {
        company,
        revision: "empty",
        baseRevision: brain.revision,
        input: emptyInput(),
        run: null,
        draft: null,
        published: null,
      };
  if (session.company !== company)
    mapperError("Mapping session belongs to another company.", 409);
  if (operation === "get") return session;
  if (operation === "packet") return mapperPacket(session, brain);
  if (operation === "preview") {
    const { files, changes } = publication(session, brain);
    return { files, changes };
  }
  if (operation === "publish") {
    if (body.revision !== session.revision || body.reviewed !== true)
      mapperError("Review this exact draft before publishing.", 409);
    const { files, changes } = publication(session, brain);
    const originals = new Map(
      Object.keys(files)
        .concat(statePath)
        .map((path) => {
          const file = safeFile(root, path);
          return [path, existsSync(file) ? readFileSync(file, "utf8") : null];
        }),
    );
    try {
      for (const [path, raw] of Object.entries(files)) write(root, path, raw);
      const next = {
        ...session,
        revision: crypto.randomUUID(),
        published: session.run,
      };
      write(root, statePath, JSON.stringify(next));
      // Validate disk contents too; rollback all authored files if compilation fails.
      compileBrain(root, join(root, ".control-station/generated/brain.json"));
      return { ...next, changes };
    } catch (error) {
      for (const [path, raw] of originals) {
        if (raw === null) rmSync(safeFile(root, path), { force: true });
        else write(root, path, raw);
      }
      throw error;
    }
  }
  const next = changeSession(session, operation, body, brain.revision);
  write(root, statePath, JSON.stringify(next));
  return next;
}
export function mapperMiddleware(req, res, next, resolveRoot = companyRoot) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== "/api/business-mapper") return next();
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))
    return send(403, { error: "Local workspace access only." });
  const company = url.searchParams.get("company");
  const operation = url.searchParams.get("operation") ?? "get";
  const reads = ["get", "packet", "preview"];
  if (req.method === "GET" && reads.includes(operation)) {
    try {
      return send(200, localMapper(resolveRoot(company), company, operation));
    } catch (e) {
      return send(e.status ?? 400, { error: e.message });
    }
  }
  if (req.method !== "POST" || reads.includes(operation))
    return send(405, { error: "Unsupported mapping operation." });
  if (
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"]?.split(";")[0] !== "application/json"
  )
    return send(403, { error: "Same-origin JSON requests required." });
  let bytes = 0;
  const chunks = [];
  req.on("data", (chunk) => {
    bytes += chunk.length;
    if (bytes <= 1500000) chunks.push(chunk);
  });
  req.on("end", () => {
    if (bytes > 1500000)
      return send(413, { error: "Mapping request exceeds 1.5 MB." });
    try {
      return send(
        200,
        localMapper(
          resolveRoot(company),
          company,
          operation,
          JSON.parse(Buffer.concat(chunks).toString("utf8")),
        ),
      );
    } catch (e) {
      return send(e.status ?? 400, { error: e.message });
    }
  });
}
