import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { companyRoot } from "./companies.mjs";
import {
  createMemoryService,
  memoryError,
  splitMemoryMarkdown,
} from "./memory-service.mjs";
import { triageMemoryUpdate } from "./memory-triage.mjs";
import { localPlan } from "./local-plan.mjs";
const exec = promisify(execFile);
export const memoryService = createMemoryService({ companyRoot });
function decodeXml(s) {
  return s.replace(
    /&(?:#x([0-9a-f]+)|#([0-9]+)|(amp|lt|gt|quot|apos));/gi,
    (_, hex, dec, name) => {
      if (hex || dec) {
        const n = parseInt(hex ?? dec, hex ? 16 : 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
      }
      return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[
        name.toLowerCase()
      ];
    },
  );
}
export async function extractMemoryFile(name, bytes) {
  if (bytes.length > 10 * 1024 * 1024 || !bytes.length)
    memoryError("Choose a non-empty file under 10 MB.");
  const ext = name.toLowerCase().split(".").at(-1);
  if (ext === "md" || ext === "txt") {
    if (bytes.length > 2 * 1024 * 1024)
      memoryError("Markdown and text files must be under 2 MB.");
    let raw;
    try {
      raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      memoryError("This file is not UTF-8 text.");
    }
    if (raw.includes("\0"))
      memoryError("Binary content is not supported as text.");
    return ext === "md"
      ? splitMemoryMarkdown(raw)
      : { body: raw, frontmatter: "", protectedTail: "" };
  }
  let body;
  if (ext === "docx") {
    let zip;
    try {
      zip = unzipSync(bytes, {
        filter: (f) =>
          f.name === "word/document.xml" && f.originalSize <= 2_000_000,
      });
    } catch {
      memoryError("The Word document could not be read.");
    }
    if (!zip["word/document.xml"])
      memoryError("Word text is missing or too large.");
    const xml = strFromU8(zip["word/document.xml"]);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) memoryError("Unsupported Word XML.");
    body = xml
      .split(/<\/w:p>/)
      .map((p) =>
        [...p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
          .map((m) => decodeXml(m[1]))
          .join(""),
      )
      .filter(Boolean)
      .join("\n\n");
  } else if (ext === "pdf") {
    const dir = mkdtempSync(join(tmpdir(), "control-station-import-"));
    try {
      writeFileSync(join(dir, "input.pdf"), bytes, { mode: 0o600 });
      const extracted = await exec(
        "pdftotext",
        ["-enc", "UTF-8", "-layout", join(dir, "input.pdf"), "-"],
        { timeout: 15000, maxBuffer: 2_000_000 },
      );
      body = extracted.stdout.replaceAll("\f", "\n\n").trim();
    } catch (e) {
      memoryError(
        e.code === "ENOENT"
          ? "PDF extraction needs Poppler (pdftotext) installed on this computer."
          : "This PDF could not be extracted; it may be encrypted or damaged.",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } else memoryError("Choose Markdown, text, PDF or DOCX.");
  if (!body.trim())
    memoryError(
      "No readable text was found. This document may need OCR; no draft was created.",
    );
  if (body.length > 2_000_000)
    memoryError("Extracted text exceeds the 2 MB limit.");
  return { body, frontmatter: "", protectedTail: "" };
}
export function makeMemoryMiddleware(
  service = memoryService,
  decide = (name, input) => localPlan.decide(name, input),
) {
  return async (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/memory")) return next();
    const send = (status, data) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(JSON.stringify(data));
    };
    const host = req.headers.host ?? "";
    if (
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (req.headers.origin && req.headers.origin !== `http://${host}`) ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return send(403, { error: "Local same-origin memory access only." });
    const company = url.searchParams.get("company"),
      scope = url.searchParams.get("scope") ?? "company";
    try {
      if (req.method === "GET" && url.pathname === "/api/memory")
        return send(200, service.snapshot(company, scope));
      if (req.method === "GET" && url.pathname === "/api/memory/original") {
        const original = service.original(
          company,
          scope,
          url.searchParams.get("id"),
        );
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename*=UTF-8''${encodeURIComponent(original.name)}`,
        );
        res.end(original.bytes);
        return;
      }
      if (req.method !== "POST")
        return send(405, { error: "Unsupported memory request." });
      if (
        req.headers.origin !== `http://${host}` ||
        req.headers["content-type"]?.split(";")[0] !== "application/json" ||
        req.headers["x-control-station-memory"] !== "1"
      )
        return send(403, { error: "Same-origin memory requests required." });
      let length = 0;
      const chunks = [];
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 15_000_000)
          return send(413, { error: "Memory request is too large." });
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return send(400, { error: "Invalid JSON request." });
      }
      if (url.pathname === "/api/memory/import") {
        if (
          typeof body.name !== "string" ||
          body.name.length > 255 ||
          typeof body.base64 !== "string" ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(body.base64)
        )
          memoryError("Invalid import.");
        // Validate company/scope before extraction or staging.
        service.snapshot(company, scope);
        const bytes = Buffer.from(body.base64, "base64");
        const extracted = await extractMemoryFile(body.name, bytes);
        return send(
          200,
          service.stageImport(company, scope, {
            name: body.name,
            mime: "application/octet-stream",
            bytes,
            ...extracted,
          }),
        );
      }
      if (url.pathname === "/api/memory/triage") {
        if (scope !== "company") memoryError("Triage applies to company memory.");
        const result = await triageMemoryUpdate(service, company, body, decide);
        return send(200, { ...result, state: service.snapshot(company, scope) });
      }
      if (url.pathname !== "/api/memory")
        return send(404, { error: "Unknown memory endpoint." });
      const result = service.operate(
        company,
        scope,
        body.operation,
        body.input,
      );
      return send(200, { ...result, state: service.snapshot(company, scope) });
    } catch (error) {
      send(error.status ?? 400, {
        error: error.status
          ? error.message
          : "Memory could not be read or saved. Check the local files and retry.",
      });
    }
  };
}
export const memoryMiddleware = makeMemoryMiddleware();
