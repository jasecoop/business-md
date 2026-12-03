// Accounts are keyed by the Cloudflare Access subject. A person can be granted
// a company role before their first sign-in: they are held as a pending
// account keyed by their verified email and claimed on first sign-in.
export const PENDING_PREFIX = "pending:";
export const ROLES = ["admin", "member"];
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

export const pendingSubject = (email) =>
  PENDING_PREFIX + String(email).trim().toLowerCase();

// SQL predicate: the bound subject administers company alias `c`.
// Bind the subject twice.
export const adminOf = (alias = "c") =>
  `(${alias}.owner=? OR EXISTS(SELECT 1 FROM tool_members r WHERE r.station=${alias}.id AND r.person=? AND r.role='admin'))`;

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function provisionStatements(db, user) {
  const pending = pendingSubject(user.email);
  const s = (sql, ...v) => db.prepare(sql).bind(...v);
  return [
    s(
      "INSERT INTO accounts(subject,email) VALUES (?,?) ON CONFLICT(subject) DO UPDATE SET email=excluded.email WHERE email!=excluded.email",
      user.sub,
      user.email,
    ),
    s(
      "UPDATE accounts SET display_name=(SELECT display_name FROM accounts WHERE subject=?) WHERE subject=? AND display_name='' AND EXISTS(SELECT 1 FROM accounts WHERE subject=?)",
      pending,
      user.sub,
      pending,
    ),
    s("UPDATE companies SET owner=? WHERE owner=?", user.sub, pending),
    s(
      "INSERT INTO tool_members(station,person,role) SELECT station,?,role FROM tool_members WHERE person=? ON CONFLICT(station,person) DO UPDATE SET role=CASE WHEN excluded.role='admin' THEN 'admin' ELSE tool_members.role END",
      user.sub,
      pending,
    ),
    s("DELETE FROM accounts WHERE subject=?", pending),
  ];
}

export function members(db, user) {
  const s = (sql, ...v) => db.prepare(sql).bind(...v);
  const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status, expose: true });
  };
  async function company(id) {
    const row = await s(
      `SELECT c.id,c.name,c.owner FROM companies c WHERE c.id=? AND ${adminOf()}`,
      String(id ?? ""),
      user.sub,
      user.sub,
    ).first();
    if (!row) fail("Company not found.", 404);
    return row;
  }
  async function list(c) {
    const rows = (
      await s(
        "SELECT a.subject,a.email,a.display_name AS displayName,m.role FROM tool_members m JOIN accounts a ON a.subject=m.person WHERE m.station=? ORDER BY m.role, lower(a.email)",
        c.id,
      ).all()
    ).results;
    return rows.map((r) => ({
      id: r.subject,
      email: r.email,
      displayName: r.displayName,
      role: r.subject === c.owner ? "admin" : r.role,
      owner: r.subject === c.owner,
      pending: r.subject.startsWith(PENDING_PREFIX),
      you: r.subject === user.sub,
    }));
  }
  return {
    async manage(request) {
      try {
        return await handle(request);
      } catch (e) {
        if (!e.expose) throw e;
        return json({ error: e.message }, e.status);
      }
    },
  };
  async function handle(request) {
    const url = new URL(request.url);
    if (request.method === "GET") {
      const c = await company(url.searchParams.get("company"));
      return json({
        company: { id: c.id, name: c.name },
        members: await list(c),
      });
    }
    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      return json({ error: "Expected JSON" }, 415);
    const body = (await request.json()) ?? {};
    const c = await company(body.company);
    if (request.method === "POST") {
      // Invitations belong to the Paid plan; a lapsed workspace keeps its
      // members but cannot add more until billing resumes.
      const plan = await s("SELECT plan FROM companies WHERE id=?", c.id).first();
      if (plan?.plan !== "paid")
        fail("Inviting people needs an active Paid plan.", 402);
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!EMAIL.test(email)) fail("Enter a valid email address.");
      const role = body.role ?? "member";
      if (!ROLES.includes(role)) fail("Choose admin or member.");
      const existing = await s(
        "SELECT subject FROM accounts WHERE lower(email)=lower(?) AND subject NOT LIKE 'pending:%'",
        email,
      ).first();
      const person = existing?.subject ?? pendingSubject(email);
      if (person === c.owner) fail("The owner is already an admin.");
      await db.batch([
        s(
          "INSERT INTO accounts(subject,email) VALUES (?,?) ON CONFLICT(subject) DO NOTHING",
          person,
          email.toLowerCase(),
        ),
        s(
          "INSERT INTO tool_members(station,person,role) VALUES (?,?,?) ON CONFLICT(station,person) DO UPDATE SET role=excluded.role",
          c.id,
          person,
          role,
        ),
      ]);
      return json({ members: await list(c) }, 201);
    }
    const person = String(body.person ?? "");
    if (person === c.owner)
      fail("The owner is always an admin and cannot be changed.");
    if (request.method === "PATCH") {
      if (!ROLES.includes(body.role)) fail("Choose admin or member.");
      const r = await s(
        "UPDATE tool_members SET role=? WHERE station=? AND person=?",
        body.role,
        c.id,
        person,
      ).run();
      if (!r.meta.changes) fail("Member not found.", 404);
      return json({ members: await list(c) });
    }
    if (request.method === "DELETE") {
      await db.batch([
        s(
          "DELETE FROM tool_members WHERE station=? AND person=?",
          c.id,
          person,
        ),
        // A pending invitation with no remaining companies is discarded.
        s(
          "DELETE FROM accounts WHERE subject=? AND subject LIKE 'pending:%' AND NOT EXISTS(SELECT 1 FROM tool_members WHERE person=?) AND NOT EXISTS(SELECT 1 FROM companies WHERE owner=?)",
          person,
          person,
          person,
        ),
      ]);
      return json({ members: await list(c) });
    }
    return json({ error: "Unsupported method" }, 405);
  }
}
