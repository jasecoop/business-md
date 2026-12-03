# Sources and integrations

Assessed 2026-11-21 against the linked documentation, not against a running vendor deployment.

## Palantir methodology

- https://www.palantir.com/docs/foundry/ontology/ontology-best-practices — priorities: domain-driven design, rule of three, open for extension/closed for modification, composition over deep inheritance. Avoid Kitchen Sink and Golden Hammer models. Validate against consequential real business questions.
- https://www.palantir.com/docs/foundry/ontology/overview/ — semantic and kinetic model: data, logic, actions and security.
- https://www.palantir.com/docs/foundry/ontology-manager/overview — maintain object types, properties, links and actions as governed definitions.
- https://youtu.be/mzBDupsPPcs — *Ontology Governance | Building a Robust Ontology* (Palantir).
- https://youtu.be/SOW0IA_I0bk — *Build with Us | Deep Dive: Your first Ontology* (Ontologize).

Video identities were verified using YouTube metadata. Their transcripts were not reviewed; no additional claim is attributed to their contents.

## Agent2kb: evidence layer

https://agent2kb.com/#faq and https://github.com/jcaol/agent2kb/blob/main/docs/mcp.md

Agent2kb compiles raw sources into a cited, interlinked Markdown wiki in S3-compatible storage. It is not a typed operational ontology or a business action runner. Keep the evidence wiki separate from accepted Control Station definitions.

Use one profile/KB per company, with scoped storage credentials. A configured local installation ingests `a2kb -p PROFILE ingest --file FILE`, then `a2kb -p PROFILE compile`. PDF, DOCX and other media require the appropriate upstream extras. These are deployment commands, not MCP tools. Do not place credentials in packets or Markdown.

The documented MCP tools are `kb_info`, `search`, `read_page`, `list_recent`; optional `ask` spends model tokens and optional `ingest_url` writes a URL to raw storage. There is no file-upload or compile MCP tool. Read-only MCP defaults are sufficient for mapping from an existing wiki. Discover actual tool names through the connection rather than guessing a broker's prefix. Local `a2kb -p PROFILE mcp` uses stdio; remote HTTP uses bearer authentication and a deployment-owned HTTPS URL. The public marketing site is not an MCP endpoint.

The wizard accepts UTF-8 Markdown, text, CSV and JSON directly. For PDF, office documents, audio and video, first ingest/compile them in the company's configured agent2kb deployment, then select its read tools in Company tools. This first version does not deploy agent2kb or claim a binary file has been processed.

Agent2kb labels itself pre-1.0 alpha and AGPL-3.0-only, with a commercial option. Keep it behind a documented integration boundary; assess upstream version and licensing before bundling or modifying it for distribution.

## NVIDIA Auto Ontology: optional discovery

https://github.com/NVIDIA/auto-ontology

The assessed README describes database catalog ingestion, semantic compilation into concepts/mappings/relationships/SQL metrics/lineage/certification, and a text-to-SQL agent. It is Apache-2.0. It offers ten database engines, a Python/Next.js/Postgres stack, model endpoints and a read-only MCP server. Tools such as `search_terms`, `get_term`, `check_answerable` and `ask_question` can inform mappings and competency checks.

It does not replace operator discovery, the curated business-process map, business action definitions, permissions or the Control Station Markdown compiler. Consider it when SQL sources justify that extra deployment; do not introduce its stack as a mandatory dependency. An inferred join or certified analytical term still needs domain review before becoming an operational business relationship.
