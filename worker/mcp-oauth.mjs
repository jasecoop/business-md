// Standard remote MCP client authorization; Cloudflare Access remains the identity provider.
import {
  OAuthProvider,
  OAuthError,
  AuthorizationError,
  CimdFetchError,
} from "@cloudflare/workers-oauth-provider";
import { digest } from "./composio.mjs";
import { identity, route } from "./index.mjs";
const scopes = ["tools", "offline_access"];
const escape = (value) =>
  String(value).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const stmt = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
const memberships = async (env, person) =>
  (
    await stmt(
      env,
      "SELECT c.id,c.name FROM companies c WHERE c.owner=? OR EXISTS(SELECT 1 FROM tool_members m WHERE m.station=c.id AND m.person=?) ORDER BY c.name",
      person,
      person,
    ).all()
  ).results;
async function grant(env, props, clientId) {
  if (
    !props ||
    typeof props.sub !== "string" ||
    typeof props.station !== "string" ||
    typeof props.grant !== "string"
  )
    return null;
  return stmt(
    env,
    "SELECT g.id FROM mcp_client_grants g JOIN tool_members m ON m.station=g.station AND m.person=g.person WHERE g.id=? AND g.person=? AND g.station=? AND g.client_id=? AND g.revoked=0 AND g.expires>?",
    props.grant,
    props.sub,
    props.station,
    clientId,
    Date.now(),
  ).first();
}
function consentPage(details, handle, companies, email) {
  const options = companies
    .map((c) => `<option value="${escape(c.id)}">${escape(c.name)}</option>`)
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect your AI · Control Station</title><style>body{font:16px/1.6 system-ui;color:#20252b;background:#fafafa;margin:0;padding:32px 20px}main{max-width:540px;margin:6vh auto;padding:32px;background:white;border:1px solid #e2e5e8;border-radius:16px}h1{line-height:1.2;font-size:28px}label{display:block;margin-top:24px}select{width:100%;padding:12px;border:1px solid #ddd;border-radius:8px;background:white;font:inherit}button{font:inherit;padding:10px 20px;border:1px solid #ddd;border-radius:8px;margin:24px 8px 0 0;background:white}button[value=approve]{background:#181818;color:white}small{color:#666}p{overflow-wrap:anywhere}</style><main><small>CONTROL STATION</small><h1>Connect ${escape(details.clientName)}</h1><p>Signed in as ${escape(email)}.</p><p>${details.clientDomain ? `Published by <strong>${escape(details.clientDomain)}</strong>.` : "This client registered its own name; the name is not verified."} Access returns to <strong>${escape(details.redirectHost)}</strong>.</p>${details.redirectIsLoopback ? "<p>This authorizes an app on your computer. Continue if you started sign-in from that app.</p>" : ""}<form method="post"><input type="hidden" name="handle" value="${escape(handle)}"><label>Company<select name="company" required>${options}</select></label><p>Allow this AI client to use the tools available to you in this company, through your personal app accounts.</p><p>Access lasts up to 30 days. Revoke this client from Tools → Connect your AI at any time.</p><button name="decision" value="approve">Allow access</button><button name="decision" value="deny">Cancel</button></form></main></html>`;
}
export function mcpOAuth(
  origin,
  { authenticate = identity, serve = route } = {},
) {
  const resource = origin + "/mcp/tools";
  return new OAuthProvider({
    apiRoute: "/mcp/tools",
    authorizeEndpoint: "/oauth/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    resourceMetadata: {
      resource,
      authorization_servers: [origin],
      resource_name: "Control Station company tools",
    },
    scopesSupported: scopes,
    requiredScopes: ["tools"],
    accessTokenTTL: 3600,
    refreshTokenTTL: 2592000,
    clientRegistrationTTL: 7776000,
    clientIdMetadataDocumentEnabled: true,
    allowTokenExchangeGrant: false,
    tokenExchangeCallback: async (options) => {
      if (
        options.resource !== resource ||
        !options.requestedScope.includes("tools") ||
        options.userId !== (await digest(options.props?.sub ?? "")) ||
        !(await grant(options.env, options.props, options.clientId))
      )
        throw new OAuthError("invalid_grant", {
          description: "Company or client access has been revoked.",
        });
    },
    apiHandler: {
      async fetch(request, env, ctx) {
        if (new URL(request.url).pathname !== "/mcp/tools")
          return json({ error: "Unknown MCP resource." }, 404);
        if (
          !ctx.auth?.scope?.includes("tools") ||
          !(await grant(env, ctx.props, ctx.auth.clientId))
        )
          return json(
            { error: "Company or client access has been revoked." },
            403,
          );
        const target = new URL(request.url);
        target.pathname =
          "/mcp/stations/" + encodeURIComponent(ctx.props.station);
        const internal = new Request(target, request);
        // The OAuth provider authenticated this resource request. Browser API CSRF
        // checks apply to cookie authentication, not this bearer-authenticated hop.
        internal.headers.delete("origin");
        const response = await serve(internal, env, {
          sub: ctx.props.sub,
          toolsOnly: true,
        });
        // Stop an already-started request disclosing data after per-client revocation.
        if (!(await grant(env, ctx.props, ctx.auth.clientId)))
          return json({ error: "Client access revoked." }, 403);
        return response;
      },
    },
    defaultHandler: {
      async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname !== "/oauth/authorize")
          return json({ error: "Not found." }, 404);
        let user;
        try {
          user = await authenticate(request, env);
        } catch {
          return json(
            {
              error: "Sign in to Control Station to authorize your AI client.",
            },
            401,
          );
        }
        await stmt(
          env,
          "INSERT INTO accounts(subject,email) VALUES (?,?) ON CONFLICT(subject) DO UPDATE SET email=excluded.email",
          user.sub,
          user.email,
        ).run();
        const oauth = env.OAUTH_PROVIDER;
        try {
          if (request.method === "GET") {
            const auth = await oauth.parseAuthRequest(request);
            if (
              auth.codeChallengeMethod !== "S256" ||
              !auth.codeChallenge ||
              auth.resource !== resource ||
              !auth.scope.includes("tools")
            )
              return json(
                {
                  error:
                    "This client must request tools access using PKCE S256 and the correct resource.",
                },
                400,
              );
            const companies = await memberships(env, user.sub);
            if (!companies.length)
              return json(
                {
                  error:
                    "Ask your company administrator to add you before connecting your AI.",
                },
                403,
              );
            const details = await oauth.describeConsent(auth),
              consent = await oauth.beginConsent(auth);
            await env.DB.batch([
              stmt(
                env,
                "DELETE FROM mcp_consent_bindings WHERE expires<?",
                Date.now(),
              ),
              stmt(
                env,
                "INSERT INTO mcp_consent_bindings(handle,person,expires) VALUES (?,?,?)",
                await digest(consent.handle),
                user.sub,
                Date.now() + 600000,
              ),
            ]);
            consent.headers.set("content-type", "text/html; charset=utf-8");
            return new Response(
              consentPage(details, consent.handle, companies, user.email),
              { headers: consent.headers },
            );
          }
          if (request.method !== "POST")
            return json({ error: "Method not allowed." }, 405);
          if (request.headers.get("origin") !== origin)
            return json({ error: "Invalid consent origin." }, 403);
          const form = await request.formData(),
            handle = String(form.get("handle") ?? "");
          const binding = await stmt(
            env,
            "DELETE FROM mcp_consent_bindings WHERE handle=? AND person=? AND expires>? RETURNING handle",
            await digest(handle),
            user.sub,
            Date.now(),
          ).first();
          if (!binding)
            return json(
              {
                error:
                  "This authorization expired, changed accounts or was already used. Start again from your AI client.",
              },
              400,
            );
          if (form.get("decision") !== "approve") {
            const denied = await oauth.denyConsent(request, handle);
            return new Response(null, { status: 302, headers: denied.headers });
          }
          const company = String(form.get("company") ?? "");
          if (!(await memberships(env, user.sub)).some((c) => c.id === company))
            return json({ error: "Company unavailable." }, 403);
          const approved = await oauth.approveConsent(request, handle);
          if (
            approved.request.resource !== resource ||
            approved.request.codeChallengeMethod !== "S256" ||
            !approved.request.scope.includes("tools")
          )
            return json({ error: "Invalid client request." }, 400);
          const details = await oauth.describeConsent(approved.request),
            id = crypto.randomUUID();
          await env.DB.batch([
            stmt(
              env,
              "INSERT OR IGNORE INTO tool_members(station,person) SELECT id,? FROM companies WHERE id=? AND owner=?",
              user.sub,
              company,
              user.sub,
            ),
            stmt(
              env,
              "INSERT INTO mcp_client_grants(id,station,person,client_id,client_name,created,expires) VALUES (?,?,?,?,?,?,?)",
              id,
              company,
              user.sub,
              approved.request.clientId,
              details.clientName.slice(0, 200),
              Date.now(),
              Date.now() + 2592000000,
            ),
          ]);
          try {
            const { redirectTo } = await oauth.completeAuthorization({
              request: approved.request,
              userId: await digest(user.sub),
              metadata: { company },
              scope: approved.request.scope,
              props: { sub: user.sub, station: company, grant: id },
              revokeExistingGrants: false,
            });
            approved.headers.set("location", redirectTo);
            return new Response(null, {
              status: 302,
              headers: approved.headers,
            });
          } catch (error) {
            await stmt(
              env,
              "DELETE FROM mcp_client_grants WHERE id=?",
              id,
            ).run();
            throw error;
          }
        } catch (error) {
          if (error instanceof AuthorizationError && error.redirectTo)
            return Response.redirect(error.redirectTo, 302);
          if (
            error instanceof AuthorizationError ||
            error instanceof CimdFetchError
          )
            return json(
              {
                error:
                  "Client authorization could not be completed. Start again from your AI client.",
              },
              400,
            );
          return json(
            { error: "Client authorization is temporarily unavailable." },
            503,
          );
        }
      },
    },
  });
}
export const isMcpOAuthRoute = (path) =>
  path === "/mcp/tools" ||
  path.startsWith("/oauth/") ||
  path.startsWith("/.well-known/oauth-");
