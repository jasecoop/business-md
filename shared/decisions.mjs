// Named Jev decisions shared by the local (customer TypeSafe key) and hosted
// (Cloudflare Workers AI) routes. Callers name a decision and supply bounded
// input; this module owns the questions, validates Jev's typed answers and
// turns them into a result with deterministic rules. Jev never grants access
// and never decides on its own that a change can skip review: the approval
// rule below combines its probabilities with fixed policy in code.

export const DECISION_VERSION = "2026-11-30";
// Thresholds are provisional until calibrated against labelled Control Station
// examples (see docs/decisions.md). Change them with the version above.
export const THRESHOLDS = {
  match: 0.6,
  durable: 0.85,
  temporary: 0.35,
  placement: 0.6,
  folder: 0.5,
  risk: 0.2,
};
const MAX_STATE_CHARS = 60_000; // comfortably inside Jev's 32k-token window

export class DecisionError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
    this.expose = true;
  }
}
const fail = (message, code = "invalid_input", status = 400) => {
  throw new DecisionError(message, code, status);
};
const str = (value, label, max) => {
  if (typeof value !== "string" || !value.trim())
    fail(`Supply ${label}.`);
  if (value.length > max) fail(`${label} must be ${max} characters or fewer.`);
  return value.trim();
};
const optional = (value, label, max) =>
  value === undefined || value === null || value === ""
    ? ""
    : str(value, label, max);
const KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
function list(value, label, max, item) {
  if (!Array.isArray(value)) fail(`Supply ${label} as a list.`);
  if (value.length > max) fail(`Supply at most ${max} ${label}.`);
  const seen = new Set();
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object") fail(`Invalid ${label} entry.`);
    const parsed = item(entry, index);
    if (parsed.id !== undefined) {
      if (!KEY.test(parsed.id)) fail(`Invalid ${label} ID.`);
      if (parsed.id === "new") fail(`"new" is reserved in ${label}.`);
      if (seen.has(parsed.id)) fail(`Duplicate ${label} ID ${parsed.id}.`);
      seen.add(parsed.id);
    }
    return parsed;
  });
}

const workItemMatch = {
  description:
    "Choose the existing work item a request belongs to, or a new one.",
  validate(input) {
    return {
      prompt: str(input?.prompt, "the request", 8000),
      candidates: list(input?.candidates, "work items", 40, (c) => ({
        id: c.id,
        title: str(c.title, "a work item title", 200),
        summary: optional(c.summary, "a work item summary", 1000),
        status: optional(c.status, "a work item status", 40),
      })),
    };
  },
  build({ prompt, candidates }) {
    return {
      state: {
        request: prompt,
        existing_work_items: candidates.map((c) => ({
          option: c.id,
          title: c.title,
          summary: c.summary || undefined,
          status: c.status || undefined,
        })),
      },
      questions: {
        work_item: {
          type: "choice",
          instructions:
            "Which existing work item is this request a follow-up, correction or continuation of? Sharing a topic alone is not enough: the request must work toward the same outcome.",
          criteria: {
            ...Object.fromEntries(
              candidates.map((c) => [
                c.id,
                `${c.title}${c.summary ? ` — ${c.summary}` : ""}`,
              ]),
            ),
            new: "None of these: the request is an independently deliverable outcome.",
          },
        },
      },
    };
  },
  interpret({ candidates }, answers) {
    const answer = choice(answers, "work_item", [
      ...candidates.map((c) => c.id),
      "new",
    ]);
    const ranked = Object.entries(answer.probabilities)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, probability]) => ({ id, probability }));
    const p = answer.probabilities[answer.choice];
    const outcome =
      p < THRESHOLDS.match
        ? "uncertain"
        : answer.choice === "new"
          ? "new"
          : "existing";
    return {
      outcome,
      workItem: outcome === "existing" ? answer.choice : null,
      probability: p,
      confidence: answer.confidence,
      ranked,
      explanation:
        outcome === "existing"
          ? `Matched "${candidates.find((c) => c.id === answer.choice).title}" with probability ${pct(p)}.`
          : outcome === "new"
            ? `No existing work item reached ${pct(THRESHOLDS.match)}; treat this as new work.`
            : `No option reached ${pct(THRESHOLDS.match)}. Ask the user or choose from the ranked candidates.`,
    };
  },
};

const memoryTriage = {
  description:
    "Decide where a memory update lives, whether it is durable and whether a person must approve it.",
  validate(input) {
    const folders = list(
      (input?.folders ?? []).map((f) => ({ name: f })),
      "folders",
      60,
      (f) => ({ name: str(f.name, "a folder", 200) }),
    ).map((f) => f.name);
    return {
      update: str(input?.update, "the memory update", 6000),
      context: optional(input?.context, "the update context", 2000),
      documents: list(input?.documents, "documents", 30, (d) => ({
        id: d.id,
        title: str(d.title, "a document title", 300),
        folder: optional(d.folder, "a document folder", 200),
        excerpt: optional(d.excerpt, "a document excerpt", 1500),
      })),
      folders: folders.length ? folders : ["Unfiled"],
    };
  },
  build({ update, context, documents, folders }) {
    return {
      state: {
        update,
        context: context || undefined,
        existing_documents: documents.map((d) => ({
          option: d.id,
          title: d.title,
          folder: d.folder || undefined,
          excerpt: d.excerpt || undefined,
        })),
      },
      questions: {
        placement: {
          type: "choice",
          instructions:
            "Which existing document should this update be added to? Choose new when no listed document is about the same subject.",
          criteria: {
            ...Object.fromEntries(
              documents.map((d) => [
                d.id,
                `${d.title}${d.folder ? ` (${d.folder})` : ""}`,
              ]),
            ),
            new: "A new document: no listed document covers this subject.",
          },
        },
        folder: {
          type: "choice",
          instructions:
            "If this update became a new document, which folder would it belong in?",
          criteria: Object.fromEntries(folders.map((f) => [f, f])),
        },
        durable: {
          type: "noul",
          instructions:
            "The update records lasting company knowledge (a fact, decision, policy, preference, contact or reference) that stays useful after the current task, rather than temporary task status, chatter or speculation.",
        },
        conflict: {
          type: "noul",
          instructions:
            "The update contradicts, corrects or replaces information in one of the existing documents.",
        },
        sensitive: {
          type: "noul",
          instructions:
            "The update contains personal, confidential, financial, legal or credential information that a person should check before the whole company can read it.",
        },
      },
    };
  },
  interpret({ documents, folders }, answers) {
    const placement = choice(answers, "placement", [
      ...documents.map((d) => d.id),
      "new",
    ]);
    const folder = choice(answers, "folder", folders);
    const durable = noul(answers, "durable"),
      conflict = noul(answers, "conflict"),
      sensitive = noul(answers, "sensitive");
    const placementP = placement.probabilities[placement.choice];
    const target =
      placementP >= THRESHOLDS.placement && placement.choice !== "new"
        ? { kind: "existing", documentId: placement.choice }
        : {
            kind: "new",
            folder:
              folder.probabilities[folder.choice] >= THRESHOLDS.folder
                ? folder.choice
                : "Unfiled",
          };
    const durability =
      durable >= THRESHOLDS.durable
        ? "durable"
        : durable < THRESHOLDS.temporary
          ? "temporary"
          : "uncertain";
    // Fixed policy: only a confident, durable, non-conflicting, non-sensitive
    // addition to an existing document may skip review. New documents,
    // corrections and anything uncertain always need a person.
    const reasons = [];
    if (durability !== "durable")
      reasons.push(
        durability === "temporary"
          ? "It looks like task status rather than lasting knowledge."
          : "It is unclear whether this is lasting knowledge.",
      );
    if (target.kind === "new")
      reasons.push(
        placementP >= THRESHOLDS.placement
          ? "It would start a new document."
          : "No existing document is a confident match.",
      );
    if (conflict >= THRESHOLDS.risk)
      reasons.push("It may contradict or correct existing knowledge.");
    if (sensitive >= THRESHOLDS.risk)
      reasons.push("It may contain sensitive information.");
    return {
      outcome: durability === "temporary" ? "keep-with-work" : "memory",
      durability,
      target,
      approvalRequired: reasons.length > 0,
      reasons,
      probabilities: {
        durable,
        conflict,
        sensitive,
        placement: placementP,
        folder: folder.probabilities[folder.choice],
      },
      explanation:
        durability === "temporary"
          ? "Not added to memory: keep this with the work item."
          : reasons.length
            ? `Needs review: ${reasons.join(" ")}`
            : `Add to "${documents.find((d) => d.id === target.documentId).title}" without review: durable, confidently placed, and an addition rather than a correction.`,
    };
  },
};

// Validates a TypeSafe connection with a tiny, fixed request.
const connectionCheck = {
  description: "Confirm the Jev connection works.",
  validate: () => ({}),
  build: () => ({
    state: "Control Station connection check.",
    questions: {
      ok: { type: "noul", instructions: "This text is a connection check." },
    },
  }),
  interpret: (_, answers) => ({ ok: true, probability: noul(answers, "ok") }),
};

export const decisions = {
  "work_item.match": workItemMatch,
  "memory.triage": memoryTriage,
  "connection.check": connectionCheck,
};

const pct = (p) => `${Math.round(p * 100)}%`;
const finite = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
function choice(answers, id, options) {
  const a = answers?.[id];
  if (
    a?.type !== "choice" ||
    !options.includes(a.choice) ||
    !a.probabilities ||
    typeof a.probabilities !== "object" ||
    !finite(a.probabilities[a.choice])
  )
    fail("Jev returned an unexpected answer.", "malformed_response", 502);
  const probabilities = Object.fromEntries(
    options.map((o) => [o, finite(a.probabilities[o]) ? a.probabilities[o] : 0]),
  );
  return {
    choice: a.choice,
    confidence: finite(a.confidence) ? a.confidence : null,
    probabilities,
  };
}
function noul(answers, id) {
  const a = answers?.[id];
  if (a?.type !== "noul" || !finite(a.noul))
    fail("Jev returned an unexpected answer.", "malformed_response", 502);
  return a.noul;
}

export function prepareDecision(name, input) {
  const definition = Object.hasOwn(decisions, name) ? decisions[name] : null;
  if (!definition) fail("Unknown decision.", "unknown_decision", 404);
  const parsed = definition.validate(input ?? {});
  const request = definition.build(parsed);
  const size = JSON.stringify(request).length;
  if (size > MAX_STATE_CHARS)
    fail("Too much context for one decision. Narrow the candidates.", "too_large", 413);
  // Conservative upper bound for budgeting before the call (~3 chars/token).
  return { definition, parsed, request, estimatedTokens: Math.ceil(size / 3) + 200 };
}

// provider.evaluate({ state, questions }) → { model, answers, usage }
export async function runDecision(name, input, provider) {
  const { definition, parsed, request } = prepareDecision(name, input);
  const response = await provider.evaluate(request);
  const result = definition.interpret(parsed, response?.answers);
  return {
    decision: name,
    version: DECISION_VERSION,
    model: typeof response?.model === "string" ? response.model : null,
    usage: {
      inputTokens: Number.isFinite(response?.usage?.input_tokens)
        ? response.usage.input_tokens
        : null,
    },
    result,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Maps provider HTTP failures to stable codes and retries only transient ones.
export async function withRetries(attempt, { retries = 2, delay = 400 } = {}) {
  for (let n = 0; ; n++) {
    try {
      return await attempt();
    } catch (e) {
      if (!(e instanceof DecisionError) || !["rate_limited", "overloaded"].includes(e.code) || n >= retries)
        throw e;
      await sleep(delay * 2 ** n);
    }
  }
}
export function providerError(status) {
  if (status === 401 || status === 403)
    return new DecisionError("The TypeSafe key was rejected. Check it in Settings → Plan & keys.", "invalid_key", 401);
  if (status === 429)
    return new DecisionError("Jev is rate limiting requests. Try again shortly.", "rate_limited", 503);
  if (status === 529 || status >= 500)
    return new DecisionError("Jev is temporarily unavailable. Your work is kept; try again shortly.", "overloaded", 503);
  return new DecisionError("Jev could not evaluate this decision.", "provider_rejected", 502);
}

// Direct TypeSafe API with the customer's own key (self-hosted Free).
export function typesafeProvider({ apiKey, model = "jev-1.14.0", fetcher = fetch, timeout = 20_000 }) {
  if (typeof apiKey !== "string" || !apiKey.trim())
    throw new DecisionError("Add a TypeSafe key in Settings → Plan & keys to use Jev decisions.", "missing_key", 402);
  return {
    async evaluate({ state, questions }) {
      return withRetries(async () => {
        let response;
        try {
          response = await fetcher("https://api.typesafe.ai/v1/systemone", {
            method: "POST",
            headers: {
              authorization: `Bearer ${apiKey.trim()}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ model, state, questions }),
            redirect: "error",
            signal: AbortSignal.timeout(timeout),
          });
        } catch {
          throw new DecisionError("Jev could not be reached. Check your connection; your work is kept.", "unreachable", 503);
        }
        if (!response.ok) throw providerError(response.status);
        try {
          return await response.json();
        } catch {
          throw new DecisionError("Jev returned an unexpected answer.", "malformed_response", 502);
        }
      });
    },
  };
}
