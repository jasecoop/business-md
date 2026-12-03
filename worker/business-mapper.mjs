import {
  changeSession,
  emptyInput,
  mapperError,
} from "../shared/business-mapper.ts";
import { adminOf } from "./accounts.mjs";
import { mapperPacket, publication } from "../shared/mapper-publication.mjs";

export function businessMapper(env, owner, store) {
  const stmt = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  async function load(company) {
    // Authorization precedes every read, including packet and draft submission.
    const row = await stmt(
      `SELECT c.revision FROM companies c WHERE c.id=? AND ${adminOf()}`,
      company,
      owner,
      owner,
    ).first();
    if (!row) mapperError("Company not found.", 404);
    const brain = await store.get(company);
    // Synced compiled revisions differ from the hosted concurrency revision.
    brain.revision = row.revision;
    const saved = await stmt(
      "SELECT body FROM mapper_sessions WHERE station=?",
      company,
    ).first();
    return {
      brain,
      session: saved
        ? JSON.parse(saved.body)
        : {
            company,
            revision: "empty",
            baseRevision: row.revision,
            input: emptyInput(),
            run: null,
            draft: null,
            published: null,
          },
    };
  }
  async function operate(company, operation = "get", body = {}) {
    const { brain, session } = await load(company);
    if (operation === "get") return session;
    if (operation === "packet") return mapperPacket(session, brain);
    if (operation === "preview") {
      const { files, changes } = publication(session, brain);
      return { files, changes };
    }
    if (operation === "files")
      return {
        files: Object.fromEntries(
          (
            await stmt(
              "SELECT path,raw FROM mapper_files WHERE station=? ORDER BY path",
              company,
            ).all()
          ).results.map((f) => [f.path, f.raw]),
        ),
      };
    if (operation === "publish") {
      if (body.revision !== session.revision || body.reviewed !== true)
        mapperError("Review this exact draft before publishing.", 409);
      const { files, changes, snapshot } = publication(session, brain);
      const revision = crypto.randomUUID();
      snapshot.revision = revision;
      snapshot.agent = {
        ...snapshot.agent,
        revision,
        contextRevision: revision,
        work: (snapshot.agent.work ?? []).map((work) => ({
          ...work,
          state: "blocked",
          reason:
            "The Business Map changed. Merge the published Markdown and rerun local checks.",
        })),
      };
      const serialized = JSON.stringify(snapshot);
      if (new TextEncoder().encode(serialized).length > 8000000)
        mapperError(
          "Published workspace exceeds the 8 MB snapshot limit.",
          413,
        );
      const packed = await new Response(
        new Blob([serialized])
          .stream()
          .pipeThrough(new CompressionStream("gzip")),
      ).arrayBuffer();
      if (packed.byteLength > 1800000)
        mapperError(
          "Published workspace exceeds the 1.8 MB compressed limit.",
          413,
        );
      const next = {
        ...session,
        revision: crypto.randomUUID(),
        published: session.run,
      };
      const valid = `EXISTS(SELECT 1 FROM mapper_sessions m JOIN companies c ON c.id=m.station WHERE m.station=? AND m.revision=? AND c.revision=? AND ${adminOf()})`;
      const bindings = [
        company,
        session.revision,
        brain.revision,
        owner,
        owner,
      ];
      const results = await env.DB.batch([
        ...Object.entries(files).map(([path, raw]) =>
          stmt(
            `INSERT INTO mapper_files(station,path,raw,run) SELECT ?,?,?,? WHERE ${valid} ON CONFLICT(station,path) DO UPDATE SET raw=excluded.raw,run=excluded.run`,
            company,
            path,
            raw,
            session.run,
            ...bindings,
          ),
        ),
        stmt(
          `UPDATE companies SET snapshot=?,revision=? WHERE id=? AND ${valid}`,
          packed,
          revision,
          company,
          ...bindings,
        ),
        stmt(
          `UPDATE mapper_sessions SET revision=?,body=? WHERE station=? AND revision=? AND EXISTS(SELECT 1 FROM companies c WHERE c.id=? AND ${adminOf()} AND c.revision=?)`,
          next.revision,
          JSON.stringify(next),
          company,
          session.revision,
          company,
          owner,
          owner,
          revision,
        ),
      ]);
      if (!results.at(-1).meta.changes)
        mapperError(
          "The company or mapping draft changed. Refresh before publishing.",
          409,
        );
      return { ...next, changes };
    }
    const next = changeSession(session, operation, body, brain.revision);
    const result = await stmt(
      "INSERT INTO mapper_sessions(station,revision,body) SELECT ?,?,? WHERE ?='empty' AND NOT EXISTS(SELECT 1 FROM mapper_sessions WHERE station=?) ON CONFLICT(station) DO NOTHING",
      company,
      next.revision,
      JSON.stringify(next),
      session.revision,
      company,
    ).run();
    if (!result.meta.changes) {
      const update = await stmt(
        "UPDATE mapper_sessions SET revision=?,body=? WHERE station=? AND revision=?",
        next.revision,
        JSON.stringify(next),
        company,
        session.revision,
      ).run();
      if (!update.meta.changes)
        mapperError("This mapping session changed. Reload before saving.", 409);
    }
    return next;
  }
  return {
    operate,
    async manage(request) {
      const url = new URL(request.url);
      const operation = url.searchParams.get("operation") ?? "get";
      const reads = ["get", "packet", "preview", "files"];
      try {
        if (request.method === "GET" && reads.includes(operation))
          return Response.json(
            await operate(url.searchParams.get("company"), operation),
            { headers: { "cache-control": "no-store" } },
          );
        if (request.method !== "POST" || reads.includes(operation))
          mapperError("Unsupported mapping operation.", 405);
        if (
          request.headers.get("content-type")?.split(";")[0] !==
          "application/json"
        )
          mapperError("Expected JSON.", 415);
        // Bound reads as well as accepted payloads.
        const reader = request.body?.getReader();
        if (!reader) mapperError("Expected JSON body.");
        const decoder = new TextDecoder();
        let raw = "",
          bytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 1500000) {
            await reader.cancel();
            mapperError("Mapping request exceeds 1.5 MB.", 413);
          }
          raw += decoder.decode(value, { stream: true });
        }
        raw += decoder.decode();
        return Response.json(
          await operate(
            url.searchParams.get("company"),
            operation,
            JSON.parse(raw),
          ),
          { headers: { "cache-control": "no-store" } },
        );
      } catch (e) {
        return Response.json(
          {
            error: e.status
              ? e.message
              : e instanceof SyntaxError
                ? "Invalid JSON."
                : "Mapping failed. Check the draft and try again.",
          },
          { status: e.status ?? 400, headers: { "cache-control": "no-store" } },
        );
      }
    },
  };
}
