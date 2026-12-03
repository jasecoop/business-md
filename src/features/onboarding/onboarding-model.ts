// Onboarding (beta flow): Claude Code gathers the basics and writes them to
// the onboarding profile; Control Station shows what it found, lets the
// person confirm their tasks, tools, important records and how things
// connect, then hands back to Claude Code to build the workspace. Answers
// feed the Business Mapper brief.

export type ToolPick = {
  title: string;
  summary: string;
  provider?: string;
  url?: string;
  // Connected to Claude Code, as the onboarding profile reports it.
  connected?: boolean;
  // Set once the tool is saved to the company catalogue. A catalogue app
  // saved as a plain record (no app connection available) can't be
  // connected yet.
  id?: string;
  kind?: "composio" | "mcp" | "record";
};
export type RecordPick = { name: string; sources: string[] };
// A task the person does: suggested by Claude Code or from their role, or
// added by them. Unticked ones stay offered.
export type TaskPick = {
  title: string;
  tools: string[];
  source: string;
  ticked: boolean;
};
// Where a suggested task came from, as the person reads it: the tools it
// uses, or else what it was worked out from.
const sourceNames: Record<string, string> = {
  role: "Your role",
  roles: "Your role",
  tools: "Your tools",
  website: "Your website",
  tasks: "Your tasks",
};
export function taskSource(t: { tools?: string[]; source?: string }) {
  if (t.tools?.length) return t.tools.join(" · ");
  const raw = t.source?.trim() ?? "";
  return sourceNames[raw.toLowerCase()] ?? (raw || "Claude Code");
}
export type Answers = {
  name: string;
  roles: string[];
  website: string;
  description: string;
  email: string;
  // "Send me tips": kept in this browser only.
  tips: boolean;
  // Set once the profile has filled in the answers, so a later visit
  // doesn't overwrite the person's changes.
  prefilled: boolean;
  tasks: TaskPick[];
  tools: ToolPick[];
  // Ticked kinds of record. Custom ones were added by the person; unticked
  // ones stay unticked when suggestions are refreshed.
  records: RecordPick[];
  // Revenue records Claude Code suggested, offered first.
  foundRecords: RecordPick[];
  customRecords: string[];
  untickedRecords: string[];
  links: Record<string, string>;
  rejectedLinks: string[];
  // Who usually does each ticked task, keyed by the task title.
  taskOwners: Record<string, string>;
};
export const emptyAnswers = (): Answers => ({
  name: "",
  roles: [],
  website: "",
  description: "",
  email: "",
  tips: false,
  prefilled: false,
  tasks: [],
  tools: [],
  records: [],
  foundRecords: [],
  customRecords: [],
  untickedRecords: [],
  links: {},
  rejectedLinks: [],
  taskOwners: {},
});

// The onboarding profile Claude Code writes (scripts/onboarding-profile.mjs).
export type ProfileStatus =
  | "collecting"
  | "in-control-station"
  | "ready-to-build"
  | "building"
  | "built";
export type Profile = {
  usingFor?: "business" | "work";
  name?: string;
  roles?: string[];
  website?: string;
  description?: string;
  aiConnectsTools?: string;
  email?: string;
  folder?: string;
  learnt?: { summary?: string; notes?: { title: string; path: string }[] };
  tools?: { title: string; app?: string; connected?: boolean }[];
  tasks?: { title: string; tools?: string[]; source?: string }[];
  // Revenue records Claude Code found, e.g. { name: "Orders", source: "Shopify" }.
  records?: { name: string; source?: string }[];
  status?: ProfileStatus;
};
// Whether Claude Code wrote anything about the business, as opposed to no
// profile at all (or one holding only the email and status this page saved).
export const fromClaudeCode = (profile: Profile | null) =>
  !!profile &&
  !!(
    profile.name?.trim() ||
    profile.roles?.length ||
    profile.website?.trim() ||
    profile.description?.trim() ||
    profile.learnt?.summary?.trim() ||
    profile.tools?.length ||
    profile.tasks?.length ||
    profile.records?.length
  );
// Once the person has asked to build, onboarding opens on the final screen.
export const handedOver = (profile: Profile | null) =>
  ["ready-to-build", "building", "built"].includes(profile?.status ?? "");

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// Add a typed entry to a list: trimmed, not blank, no case-insensitive
// duplicates, and no more than max entries.
export function addUnique(items: string[], value: string, max: number) {
  const entry = value.trim();
  if (
    !entry ||
    items.length >= max ||
    items.some((x) => x.trim().toLowerCase() === entry.toLowerCase())
  )
    return items;
  return [...items, entry];
}

// A few tasks most people in a role do, for when Claude Code suggested none.
const roleTasks: [RegExp, string[]][] = [
  [
    /founder|owner/i,
    [
      "Win new customers",
      "Send quotes and proposals",
      "Send invoices and chase payments",
    ],
  ],
  [/sales/i, ["Follow up new enquiries", "Send quotes and proposals"]],
  [/operations/i, ["Schedule the week’s jobs", "Order from suppliers"]],
  [/finance/i, ["Send invoices and chase payments", "Pay suppliers"]],
  [/marketing/i, ["Plan campaigns", "Answer new enquiries"]],
  [/support/i, ["Answer customer questions"]],
  [
    /freelance|consult/i,
    [
      "Find new clients",
      "Deliver client projects",
      "Send invoices and chase payments",
    ],
  ],
  [/product/i, ["Plan the roadmap"]],
];
const fallbackTasks = [
  "Answer customer enquiries",
  "Send invoices and chase payments",
];
const maxDefaultTasks = 5;
export function defaultTasks(roles: string[]): TaskPick[] {
  let titles: string[] = [];
  for (const role of roles)
    for (const [pattern, tasks] of roleTasks)
      if (pattern.test(role))
        for (const task of tasks)
          titles = addUnique(titles, task, maxDefaultTasks);
  return (titles.length ? titles : fallbackTasks).map((title) => ({
    title,
    tools: [],
    source: "Your role",
    ticked: true,
  }));
}

const appSlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
// Fill the answers from the profile, once. Suggested tasks start ticked;
// without any, a few come from the person's roles.
export function prefill(
  answers: Answers,
  profile: Profile | null,
  fallbackName = "",
): Answers {
  if (answers.prefilled) return answers;
  const p = profile ?? {};
  const roles = (p.roles ?? []).map((r) => r.trim()).filter(Boolean);
  const suggested = (p.tasks ?? []).filter((t) => t.title?.trim());
  const tools = (p.tools ?? []).filter((t) => t.title?.trim());
  const found = (p.records ?? []).filter((r) => r.name?.trim());
  return {
    ...answers,
    prefilled: true,
    name: p.name?.trim() || answers.name || fallbackName,
    roles: roles.length ? roles : answers.roles,
    website: p.website?.trim() || answers.website,
    description:
      p.learnt?.summary?.trim() || p.description?.trim() || answers.description,
    email: p.email?.trim() || answers.email,
    tasks: suggested.length
      ? suggested.map((t) => ({
          title: t.title.trim(),
          tools: t.tools ?? [],
          source: taskSource(t),
          ticked: true,
        }))
      : answers.tasks.length
        ? answers.tasks
        : defaultTasks(roles.length ? roles : answers.roles),
    tools: tools.length
      ? tools.map((t) => ({
          title: t.title.trim(),
          summary: "",
          provider: t.app?.trim() ? appSlug(t.app) : undefined,
          connected: t.connected === true,
        }))
      : answers.tools,
    foundRecords: found.length
      ? found.map((r) => ({
          name: r.name.trim(),
          sources: [taskSource({ source: r.source })],
        }))
      : answers.foundRecords,
  };
}

export const tickedTasks = (answers: Answers) =>
  answers.tasks.filter((t) => t.ticked);
export function toggleTask(answers: Answers, title: string): Partial<Answers> {
  return {
    tasks: answers.tasks.map((t) =>
      t.title === title ? { ...t, ticked: !t.ticked } : t,
    ),
  };
}
const maxTasks = 30;
// Add a task the person names. One already offered is ticked instead of
// added twice.
export function addTask(answers: Answers, value: string): Partial<Answers> {
  const title = value.trim().replace(/\s+/g, " ").slice(0, 160);
  if (!title) return {};
  const existing = answers.tasks.find((t) => sameName(t.title, title));
  if (existing)
    return existing.ticked ? {} : toggleTask(answers, existing.title);
  if (answers.tasks.length >= maxTasks) return {};
  return {
    tasks: [
      ...answers.tasks,
      { title, tools: [], source: "Added by you", ticked: true },
    ],
  };
}

// The revenue records each app usually holds: what the business sells,
// delivers or bills, and who pays. Everyday kinds (emails, messages,
// meetings, documents, tasks) aren't suggested: every business has them and
// they don't shape the Business Map. Keys are Composio app ids.
const appRecords: Record<string, string[]> = {
  shopify: ["Customers", "Orders", "Products"],
  woocommerce: ["Customers", "Orders", "Products"],
  stripe: ["Customers", "Payments", "Subscriptions"],
  hubspot: ["Contacts", "Companies", "Deals"],
  salesforce: ["Contacts", "Companies", "Deals"],
  pipedrive: ["Contacts", "Companies", "Deals"],
  xero: ["Invoices", "Contacts", "Payments"],
  quickbooks: ["Invoices", "Customers", "Payments"],
  calendly: ["Bookings"],
  asana: ["Projects"],
  trello: ["Projects"],
  jira: ["Projects"],
  linear: ["Projects"],
  zendesk: ["Customers", "Support tickets"],
  intercom: ["Customers", "Support tickets"],
  mailchimp: ["Contacts"],
  figma: ["Designs"],
};
const appKey = (tool: ToolPick) => appSlug(tool.provider ?? tool.title);
// The kinds of record an app usually holds, e.g. ["Customers", "Orders"].
export const appRecordNames = (tool: ToolPick) => appRecords[appKey(tool)] ?? [];

// Kinds of record a task names: "Chase quotes" works with Quotes.
const taskRecords: [RegExp, string][] = [
  [/\benquir/, "Enquiries"],
  [/\bquot(e|es|ing)\b/, "Quotes"],
  [/\bproposals?\b/, "Quotes"],
  [/\bjobs?\b/, "Jobs"],
  [/\bdesigns?\b/, "Designs"],
  [/\borders?\b/, "Orders"],
  [/\binvoic/, "Invoices"],
  [/\bpayments?\b|\bget paid\b/, "Payments"],
  [/\bsuppliers?\b/, "Suppliers"],
  [/\bbookings?\b/, "Bookings"],
  [/\bprojects?\b/, "Projects"],
  [/\bdeals?\b/, "Deals"],
  [/\bproducts?\b/, "Products"],
  [/\bclients?\b|\bcustomers?\b/, "Customers"],
  [/\bsupport tickets?\b/, "Support tickets"],
];
export function taskRecordNames(title: string) {
  const text = title.toLowerCase();
  return [
    ...new Set(taskRecords.filter(([p]) => p.test(text)).map(([, n]) => n)),
  ];
}
export const tasksSource = "From your tasks";

// Suggested kinds of record, with where they were found: the tools that
// hold them and the ticked tasks that name them. A business with nothing
// else still has customers.
export function suggestedRecords(answers: Answers): RecordPick[] {
  const found = new Map<string, string[]>();
  const add = (name: string, source: string) =>
    found.set(name, [...new Set([...(found.get(name) ?? []), source])]);
  for (const record of answers.foundRecords ?? [])
    if (!supportingRecords.has(record.name))
      for (const source of record.sources) add(record.name, source);
  for (const tool of answers.tools)
    for (const name of appRecords[appKey(tool)] ?? []) add(name, tool.title);
  for (const task of tickedTasks(answers))
    for (const name of taskRecordNames(task.title)) add(name, tasksSource);
  // Claude Code's own list is trusted as is; otherwise a business with
  // nothing else still has customers.
  if (!answers.foundRecords?.length && !found.has("Customers") && !found.has("Contacts"))
    found.set("Customers", []);
  return [...found].map(([name, sources]) => ({ name, sources }));
}

// Everyday kinds of record. They're never suggested; if the person adds one
// it's kept, but it isn't the record the others hang off.
const supportingRecords = new Set(["Emails", "Messages", "Meetings", "Documents", "Tasks"]);

// Every kind of record to offer on the Records screen: the suggestions from
// tools and tasks, then any the person added.
export function recordChoices(answers: Answers) {
  const suggested = suggestedRecords(answers);
  const custom = answers.customRecords
    .filter((name) => !suggested.some((r) => sameName(r.name, name)))
    .map((name) => ({ name, sources: [] as string[] }));
  return [...suggested, ...custom].map((record) => ({
    record,
    custom: custom.includes(record),
    ticked: answers.records.some((r) => sameName(r.name, record.name)),
  }));
}

// The ticked records after the suggestions are refreshed (on the way into
// the Records screen): earlier choices are kept, new suggestions are ticked
// and sources are brought up to date.
export function syncRecords(answers: Answers): RecordPick[] {
  const had = (name: string) =>
    answers.records.some((r) => sameName(r.name, name));
  const dropped = (name: string) =>
    answers.untickedRecords.some((n) => sameName(n, name));
  return recordChoices(answers)
    .filter(
      ({ record }) =>
        had(record.name) ||
        !dropped(record.name),
    )
    .map(({ record }) => record);
}

export function toggleRecord(answers: Answers, name: string): Partial<Answers> {
  const choice = recordChoices(answers).find((c) => sameName(c.record.name, name));
  if (!choice) return {};
  return choice.ticked
    ? {
        records: answers.records.filter((r) => !sameName(r.name, name)),
        untickedRecords: [...answers.untickedRecords, choice.record.name],
      }
    : {
        records: [...answers.records, choice.record],
        untickedRecords: answers.untickedRecords.filter((n) => !sameName(n, name)),
      };
}

// Add a kind of record the person names. One that is already offered is
// ticked instead of added twice.
export function addRecord(answers: Answers, value: string): Partial<Answers> {
  const name = value.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name) return {};
  const existing = recordChoices(answers).find((c) => sameName(c.record.name, name));
  if (existing)
    return existing.ticked ? {} : toggleRecord(answers, existing.record.name);
  return {
    customRecords: [...answers.customRecords, name],
    records: [...answers.records, { name, sources: [] }],
  };
}

type Option = { label: string; says: string };
export type LinkQuestion = {
  id: string;
  // Set on link questions ("Customers → Quotes"); action questions have none.
  from?: string;
  to?: string;
  question: string;
  options: Option[];
};
const linkQuestions: LinkQuestion[] = [
  {
    id: "customers-orders",
    from: "Customers",
    to: "Orders",
    question: "Can one customer place more than one order?",
    options: [
      { label: "Yes, often", says: "A customer can place many orders" },
      { label: "Sometimes", says: "A customer can place many orders" },
      { label: "No, just one", says: "Each customer places one order" },
    ],
  },
  {
    id: "orders-products",
    from: "Orders",
    to: "Products",
    question: "Can one order include several products?",
    options: [
      { label: "Yes", says: "An order can include many products" },
      { label: "No, one each", says: "Each order is for one product" },
    ],
  },
  {
    id: "orders-invoices",
    from: "Orders",
    to: "Invoices",
    question: "Does every order get an invoice?",
    options: [
      { label: "Always", says: "Every order has an invoice" },
      { label: "Sometimes", says: "Some orders have an invoice" },
      { label: "Never", says: "Orders aren’t invoiced" },
    ],
  },
  {
    id: "quotes-jobs",
    from: "Quotes",
    to: "Jobs",
    question: "Does an accepted quote become a job?",
    options: [
      { label: "Yes, one job", says: "An accepted quote becomes one job" },
      { label: "Sometimes several", says: "An accepted quote can become several jobs" },
      { label: "They aren’t linked", says: "" },
    ],
  },
  {
    id: "invoices-payments",
    from: "Invoices",
    to: "Payments",
    question: "Can one invoice be paid in more than one payment?",
    options: [
      { label: "Yes", says: "An invoice can be paid in several payments" },
      {
        label: "No, paid in full",
        says: "Each invoice is paid in one payment",
      },
    ],
  },
  {
    id: "companies-contacts",
    from: "Companies",
    to: "Contacts",
    question: "Do you deal with several people at the same company?",
    options: [
      { label: "Yes", says: "A company can have many contacts" },
      { label: "No, one each", says: "Each company has one contact" },
    ],
  },
  {
    id: "contacts-deals",
    from: "Contacts",
    to: "Deals",
    question: "Can one contact have several deals on the go?",
    options: [
      { label: "Yes", says: "A contact can have many deals" },
      { label: "No, one at a time", says: "A contact has one deal at a time" },
    ],
  },
  {
    id: "customers-tickets",
    from: "Customers",
    to: "Support tickets",
    question: "Can one customer raise several support tickets?",
    options: [
      { label: "Yes", says: "A customer can raise many support tickets" },
      { label: "No", says: "A customer raises one support ticket" },
    ],
  },
  {
    id: "projects-tasks",
    from: "Projects",
    to: "Tasks",
    question: "Does every task belong to a project?",
    options: [
      { label: "Always", says: "Every task belongs to a project" },
      { label: "Sometimes", says: "Some tasks belong to a project" },
    ],
  },
];
const maxLinkQuestions = 5;
// "Support tickets" → "support ticket", for generated questions.
export function singular(name: string) {
  const lower = name.trim().toLowerCase();
  if (/ies$/.test(lower)) return lower.replace(/ies$/, "y");
  if (/(ss|us)$/.test(lower)) return lower;
  if (/(ches|shes|sses|xes)$/.test(lower)) return lower.replace(/es$/, "");
  return lower.replace(/s$/, "");
}
const slug = (name: string) =>
  name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// A general question for a pair the built-in list doesn't know, such as
// Customers and Quotes: "Can one customer have several quotes?".
export function genericLinkQuestion(from: string, to: string): LinkQuestion {
  const one = singular(from);
  const many = to.trim().toLowerCase();
  return {
    id: `${slug(from)}~${slug(to)}`,
    from,
    to,
    question: `Can one ${one} have several ${many}?`,
    options: [
      { label: "Yes", says: `A ${one} can have many ${many}` },
      { label: "No, just one", says: `Each ${one} has one ${singular(to)}` },
      { label: "They aren’t linked", says: "" },
    ],
  };
}
// The record the others most likely hang off: the people the business
// serves, or else the first main record.
const hubNames = ["Customers", "Contacts", "Companies", "Clients"];
function hubOf(records: RecordPick[]) {
  return (
    hubNames
      .map((name) => records.find((r) => sameName(r.name, name)))
      .find(Boolean) ??
    records.find((r) => !supportingRecords.has(r.name)) ??
    records[0]
  );
}
// Link questions for the ticked records, at most five: the known pairs
// first, then a general question linking each record nothing else covers
// to the hub record. Any two or more records get at least one question.
export function linkQuestionsFor(records: RecordPick[]) {
  const names = new Set(records.map((r) => r.name));
  const known = linkQuestions.filter(
    (q) => names.has(q.from!) && names.has(q.to!),
  );
  const covered = new Set(known.flatMap((q) => [q.from, q.to]));
  const hub = hubOf(records);
  const generic = hub
    ? records
        .filter((r) => r !== hub && !covered.has(r.name))
        .map((r) => genericLinkQuestion(hub.name, r.name))
    : [];
  return [...known, ...generic].slice(0, maxLinkQuestions);
}

// Action questions: who usually does each ticked task, for up to three.
export const ownerOptions = ["Me", "Someone in the team", "An outside company"];
const maxActionQuestions = 3;
export function actionQuestionsFor(answers: Answers): LinkQuestion[] {
  return tickedTasks(answers)
    .slice(0, maxActionQuestions)
    .map((task) => ({
      id: task.title,
      question: `Who usually does this: ${task.title}?`,
      options: ownerOptions.map((label) => ({ label, says: "" })),
    }));
}
export const actionStep = (title: string) => `who:${slug(title)}`;

// Every "How things connect" screen in order, with its question.
export function connectQuestions(answers: Answers) {
  return [
    ...linkQuestionsFor(answers.records).map((question) => ({
      step: `link:${question.id}`,
      kind: "link" as const,
      question,
    })),
    ...actionQuestionsFor(answers).map((question) => ({
      step: actionStep(question.id),
      kind: "who" as const,
      question,
    })),
  ];
}
const isConnectStep = (step: StepId) =>
  step.startsWith("link:") || step.startsWith("who:");
// "Question 2 of 5" across link and action questions.
export function connectPosition(step: StepId, answers: Answers) {
  const steps = connectQuestions(answers).map((q) => q.step);
  return { index: steps.indexOf(step) + 1, total: steps.length };
}

// The option a number key picks ("1" is the first), or undefined for any
// other key.
export function choiceForKey(key: string, question: LinkQuestion) {
  if (!/^[1-9]$/.test(key)) return undefined;
  return question.options[Number(key) - 1]?.label;
}
export function answerLink(
  answers: Answers,
  id: string,
  label: string | undefined,
): Partial<Answers> {
  const links = { ...answers.links };
  // A skipped question leaves no link.
  if (label === undefined) delete links[id];
  else links[id] = label;
  return {
    links,
    rejectedLinks: answers.rejectedLinks.filter((x) => x !== id),
  };
}
// Who does a task; a skipped question leaves it unknown.
export function answerOwner(
  answers: Answers,
  task: string,
  owner: string | undefined,
): Partial<Answers> {
  const taskOwners = { ...answers.taskOwners };
  if (owner === undefined) delete taskOwners[task];
  else taskOwners[task] = owner;
  return { taskOwners };
}

export type StepId = string;
// The screens in order. The email is asked only when Claude Code doesn't
// have it yet.
export function onboardingSteps(
  answers: Answers,
  { askEmail = true }: { askEmail?: boolean } = {},
): StepId[] {
  return [
    ...(askEmail ? ["email"] : []),
    "learnt",
    "tasks",
    "tools",
    "records",
    ...connectQuestions(answers).map((q) => q.step),
    "findings",
    "done",
  ];
}

// The seven steps shown in the step list. Every link and action question
// counts as How things connect; "done" is past the last step.
export const sidebarSteps = [
  { id: "email", title: "Your email" },
  { id: "learnt", title: "What we learnt" },
  { id: "tasks", title: "Your tasks" },
  { id: "tools", title: "Tools you use" },
  { id: "records", title: "Important records" },
  { id: "connect", title: "How things connect" },
  { id: "findings", title: "Review your map" },
] as const;
export function sidebarIndex(step: StepId): number {
  if (step === "done") return sidebarSteps.length;
  const id = isConnectStep(step) ? "connect" : step;
  return Math.max(
    0,
    sidebarSteps.findIndex((s) => s.id === id),
  );
}
export type SidebarState = "done" | "current" | "upcoming";
export function sidebarState(step: StepId, index: number): SidebarState {
  const at = sidebarIndex(step);
  return index < at ? "done" : index === at ? "current" : "upcoming";
}
// The first screen of a step-list entry, to jump back to it. Steps without a
// screen for these answers (the email when it was known, How things connect
// with no questions) resolve to the next screen that exists.
export function firstScreenOf(index: number, steps: StepId[]): StepId {
  return steps.find((s) => sidebarIndex(s) >= index) ?? steps[0];
}

// What the footer offers on each screen.
export type Footer = {
  hidden?: boolean;
  skip?: string;
  enterHint?: boolean;
  // Question screens move on when an answer is picked.
  noContinue?: boolean;
  continueLabel?: string;
};
export function footerFor(step: StepId): Footer {
  if (step === "done") return { hidden: true };
  if (isConnectStep(step)) return { skip: "Not sure, skip", noContinue: true };
  if (step === "findings")
    return { enterHint: true, continueLabel: "Build my Control Station" };
  return { enterHint: true };
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
export const validEmail = (email: string) => EMAIL.test(email.trim());

// Competency questions: the Business Mapper takes 1 to 10.
export const maxQuestions = 10;

const recordQuestions: Record<string, string> = {
  Products: "Which products sell best?",
  Orders: "Which orders are late to ship?",
  Invoices: "Which invoices are overdue?",
  Deals: "Which deals are most likely to close this month?",
  Customers: "Who are our most valuable customers?",
  Contacts: "Who are our most valuable customers?",
  "Support tickets": "What do customers ask for help with most?",
  Projects: "Which projects are behind schedule?",
  Quotes: "Which quotes haven’t been answered?",
  Enquiries: "Which enquiries haven’t had a reply?",
  Jobs: "Which jobs are running late?",
  Designs: "Which designs are waiting for sign-off?",
  Payments: "Which payments are overdue?",
  Suppliers: "Which supplier orders haven’t arrived?",
  Bookings: "What’s booked in for next week?",
};
// Questions the ticked records suggest.
export function suggestedQuestions(answers: Answers) {
  let questions: string[] = [];
  for (const record of answers.records) {
    const q = recordQuestions[record.name];
    if (q) questions = addUnique(questions, q, maxQuestions);
  }
  return questions;
}
// One question per ticked task: about the record it names when there is
// one, otherwise about the task itself.
export function taskQuestion(task: TaskPick) {
  const [record] = taskRecordNames(task.title);
  return (
    (record && recordQuestions[record]) ||
    `What’s outstanding for “${task.title}”?`
  );
}

export type Findings = {
  records: RecordPick[];
  links: { id: string; text: string; rejected: boolean }[];
  tasks: { title: string; owner?: string; tools: string[] }[];
};
export function draftFindings(answers: Answers): Findings {
  return {
    records: answers.records,
    links: linkQuestionsFor(answers.records).flatMap((q) => {
      const says = q.options.find((o) => o.label === answers.links[q.id])?.says;
      return says
        ? [
            {
              id: q.id,
              text: says,
              rejected: answers.rejectedLinks.includes(q.id),
            },
          ]
        : [];
    }),
    tasks: tickedTasks(answers).map((t) => ({
      title: t.title,
      owner: answers.taskOwners[t.title],
      tools: t.tools,
    })),
  };
}
// How an owner reads in a task summary: "you", "the team".
const ownerWords: Record<string, string> = {
  Me: "you",
  "Someone in the team": "the team",
  "An outside company": "an outside company",
};
// "Send quotes (you, HubSpot)"
export function taskSummary(task: Findings["tasks"][number]) {
  const detail = [
    task.owner ? (ownerWords[task.owner] ?? task.owner) : "",
    ...task.tools,
  ].filter(Boolean);
  return detail.length ? `${task.title} (${detail.join(", ")})` : task.title;
}

// How an owner reads in the brief, which someone else reads.
const briefOwners: Record<string, string> = {
  Me: "the person setting up",
  "Someone in the team": "someone in the team",
  "An outside company": "an outside company",
};
const fallbackQuestion = "What needs attention in the business this week?";
const list = (items: string[]) => items.filter(Boolean).join(", ");
// The Business Mapper brief built from the confirmed answers.
export function mapperBrief(answers: Answers) {
  const findings = draftFindings(answers);
  const business = [
    `${answers.name.trim()}.`,
    answers.website.trim() && `Website: ${answers.website.trim()}.`,
    answers.description.trim(),
    answers.roles.length && `Set up by: ${list(answers.roles)}.`,
    answers.tools.length &&
      `Tools: ${list(answers.tools.map((t) => t.title))}.`,
    findings.tasks.length &&
      `Tasks: ${findings.tasks
        .map((t) => {
          const detail = [
            t.owner && `done by ${briefOwners[t.owner] ?? t.owner}`,
            t.tools.length && `in ${list(t.tools)}`,
          ].filter(Boolean);
          return detail.length ? `${t.title} (${detail.join("; ")})` : t.title;
        })
        .join("; ")}.`,
    findings.records.length &&
      `Kinds of record: ${list(
        findings.records.map((r) => {
          // "From your tasks" marks records named in the tasks.
          const tools = r.sources.filter((x) => x !== tasksSource);
          return tools.length ? `${r.name} (in ${list(tools)})` : r.name;
        }),
      )}.`,
    findings.links.some((l) => !l.rejected) &&
      `How they link: ${findings.links
        .filter((l) => !l.rejected)
        .map((l) => l.text)
        .join("; ")}.`,
  ]
    .filter(Boolean)
    .join("\n");
  let questions: string[] = [];
  for (const q of [
    ...suggestedQuestions(answers),
    ...tickedTasks(answers).map(taskQuestion),
  ])
    questions = addUnique(questions, q, maxQuestions);
  // The Mapper needs at least one question.
  if (!questions.length) questions = [fallbackQuestion];
  return {
    purpose: `Map how ${answers.name.trim() || "the business"} works: the records it keeps, how they link, who does what, and the questions the team needs answered.`,
    business: business.slice(0, 6000),
    questions,
  };
}

// What the built workspace holds, for the final screen.
export type BuiltCounts = {
  departments: number;
  records: number;
  processes: number;
  people: number;
  tools: number;
};
const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
// "Harbour Kitchens: 4 departments, 7 kinds of record, 3 processes, 5 people
// and 9 tools."
export function builtSummary(name: string, c: BuiltCounts) {
  const parts = [
    count(c.departments, "department", "departments"),
    count(c.records, "kind of record", "kinds of record"),
    count(c.processes, "process", "processes"),
    count(c.people, "person", "people"),
    count(c.tools, "tool", "tools"),
  ];
  return `${name.trim() || "Your business"}: ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}.`;
}
