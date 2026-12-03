---
name: control-station-onboarding
description: Onboard a business into Control Station from this AI harness. Set up their Business.md, learn from their connected tools and website, hand over to Control Station for the last questions, then build Control Station from the answers — departments, objects, properties, links, actions, processes, people, tools and where AI finds each record — and hand back the filled-in workspace. Use when the person asks to onboard, set up or map their business in Control Station.
---

# Control Station onboarding

You are helping someone describe how their business (or their own work) runs, then setting up their Business.md workspace in Control Station from it: departments, the main kinds of record (objects) with their properties, how they link, the actions people take, the processes they follow, the people involved and the tools they use. The answers become the **Business Mapper brief**: your brief for the build, not a screen they have to review. They see the result in Control Station and can change anything there.

The tools named below come from the `control-station-onboarding` MCP server. Without it, run each one from the Control Station folder with `node --experimental-strip-types scripts/onboarding-cli.mjs <company-id> <tool> '<json>'` (or `@file.json` for large arguments); see `ONBOARDING.md`.

## Voice

- One or two short sentences, then one question. No recaps, no narration of what you did.
- Offer a few likely answers as a bulleted list when you can guess them, plus "or tell me in your own words".
- Never show tool names, IDs, file names, commands, errors you fixed, or version-control matters. Work through problems quietly.
- Never say "ontology", "schema" or "brief" to them.

## 1. See where things stand

Call `get_onboarding_context`. It returns the company, any brief already saved, its status and the company's tools catalogue.

- **Published:** the workspace is already set up. Give the `mapLink` and ask what they'd like to add or change.
- **Brief saved:** recap it in one line and ask whether to build from it now or add more first.

## 2. Set up, learn, hand over

Follow `ONBOARDING.md` sections 2–5:

1. Where the folder lives, and silent setup.
2. What you learn from their tools (structure only, with permission) and their website (a knowledge note).
3. Their likely tasks.
4. `save_onboarding_profile`.
5. Open Control Station on its onboarding screens and `wait_for_onboarding`.

In Control Station they confirm what you found and answer the remaining questions: tasks, tools, important records, how records link and who does what. Pressing **Build** saves the Business Mapper brief.

## 3. If there's no Control Station page

If they can't use Control Station's onboarding (for example in a harness that can't open it), ask the same things in chat, one question at a time:

- who they serve;
- a typical job from start to finish;
- who does each step;
- where each record lives;
- what goes wrong;
- what they want AI to answer each week.

Read back a short summary. Once they say yes, save it with `save_business_brief`: `business` as prose, `questions` with 1–10 competency questions, and `sources` listing the tools you read.

## 4. Before you build

Call `set_onboarding_status` with `building`, and tell them in one line: "Building your Control Station now. This takes a few minutes." Then work without further updates.

## 5. Build the Business Map

Call `start_business_mapping`. Follow its `instructions` (the Business Mapper method) and its `schema` exactly. Use `read_company_definition` for existing definitions that matter, and reuse their IDs.

- Departments are the method's `groups`: one per area of responsibility the person described (for example Sales, Workshop, Fitting, Finance), not one per tool.
- Give every object that moves through the job a status property, with an option for each stage, so processes can bind to it.
- Cite evidence for every object, property, link and action. Use `business-brief` with an exact excerpt from the saved brief, or a source you registered, with a locator the person could recheck.
- Unknown rules become open questions, not invented logic.

Call `submit_business_mapper_draft` with the packet's `revision` and `run`, and fix any error it reports. Then call `publish_business_map`. This writes the departments, objects, properties, links and actions.

## 6. Add processes, people and tools

Call `get_authoring_guide` for file paths, the process graph schema, skeletons and the IDs that now exist. Then write, with `save_company_files`:

- **Processes:** one per recurring outcome. A main process for the typical job is usually right, plus any separate repeatable ones the person described. Example: a kitchen business might have "Win a job" (enquiry to deposit), "Deliver a kitchen" (design to fit) and "Get paid" (invoice to balance). For each:
  - set the owning department (`group`), the people and tools involved, the trigger, the purpose and the exception;
  - bind the main object and its status property;
  - draw the `lifecycle` graph with states for its stages and transitions bound to the published actions where they match, giving each transition the `tools` it uses (for example the quote is sent from HubSpot, the invoice from Xero);
  - fill `sipoc` (who supplies what, what comes out, for whom) following `sipocExample`;
  - put the step-by-step description in the body;
  - leave unknowns in `clarification`.
- **Company map:** one `process.company-map` that places each main process (using the `companyMap` skeleton) and connects them with handoffs in the order work flows, such as Win a job → Deliver a kitchen → Get paid, naming the object handed over. This is what Processes → Map shows first.
- **People:** one record per person or role they named, with their department and role. Outside parties such as subcontractors and suppliers go in the body of the process that uses them, unless the person treats them as part of the team.
- **Tools:** one record per system they use (including spreadsheets and WhatsApp), saying which records live there.
- **Where AI finds each record (Intelligence):** for each object whose records live in one of their tools, write `intelligence/sources/<object-id>.md`: `id: source.<object-id>`, `kind: source`, `object`, `primary: { tool: <tool-id>, reads: <what to read there> }`, and `also` for tools holding part of it. Use the format in `intelligence/README.md`. Use tool IDs you saved, and leave `primary: null` when you don't know.

Save related files together. If the compiler reports an error, fix exactly that and save again. Never write departments, objects, properties, links or actions by hand; they come from the published map.

## 7. Hand back

Call `set_onboarding_status` with `built`; Control Station's page updates by itself. Keep your message short. One line on what's there (for example "4 departments, 3 processes, 5 people and 9 tools"), the `mapLink`, and where to click first (Processes → Map). Then at most three open questions worth answering, one line each. Everything is a draft they can change.
