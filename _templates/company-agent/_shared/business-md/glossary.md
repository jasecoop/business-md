# Business MD glossary — one meaning for each term

Business MD describes the business, the instructions for working in it, and evidence of actual work. Control Station provides navigation, editing and governance over those Markdown files. The interface is optional; generated views are replaceable, while authored files are the source of truth.

| Term | Meaning | Example and boundary |
|---|---|---|
| Company | The scope for a business's definitions, people, tools and work. | Each company has a separate catalog. Never assume matching names imply shared IDs. |
| Ontology | The shared vocabulary of entities, properties, relationships and permitted changes used by processes. | It provides meaning; a process provides the sequence in which that meaning is used. |
| Object type | A definition of a kind of business entity. The interface shortens this to “object”. | Content brief describes what a brief is. One particular campaign's brief is an instance, not another object type. |
| Object instance | One real entity of an object type with an identity and actual values. | Brief CB-42. A definition card or illustrative fixture is not proof that this instance exists. |
| Property | A typed attribute of an object, local to that object or bound to a shared property definition. | Brief status, Due date. Reuse a shared property only when the semantics and constraints match. |
| State property | The text or enum property used to represent a lifecycle dimension. | Brief status has requested, preparing and ready values. Different dimensions, such as payment and delivery, need distinct bindings. |
| Link type | A defined relationship between object types, with direction and cardinality. | A Campaign has Briefs. It describes a relationship, not the order of work. |
| Action | A defined operation on objects, including inputs, preconditions and effects. | Begin preparing Brief changes Brief status. Mentioning Brief in an action title is a reference, not an executable effect. |
| Process | Reusable instructions and a graph describing how work moves towards an outcome. | Content brief creation. A process can cross departments and contain or reference other processes. |
| Workflow | A conversational synonym for a process or connected flow of processes. | Business MD uses “process” in the interface and storage to avoid maintaining two competing hierarchies. |
| State | A named condition of an object within a process container. | Brief ready. Initial and terminal flags describe the model; they do not modify real records. |
| Transition | A possible movement from one state to another, normally described by an action. | Requested → Preparing. Each currently supported transition has one optional input and output state. |
| Trigger / Start | What makes a process eligible to begin. | A manual request, parent invocation, schedule, property change, another process's completion/handoff, or an external event. This is distinct from the execution mode of an individual action. |
| Automation | An action intended to occur automatically. | Notify a reviewer when the brief is ready. A drawn automation is a definition until a runtime and permissions are connected. |
| Subprocess | A smaller process inside a larger one. | A local container is stored in its parent's file; a shared reusable process is referenced by stable ID and keeps its own file. |
| Handoff | A process connection that passes responsibility or an output to another process. | Approved brief passes to content production. It is not an ontology link or proof of completion. |
| Information / Feedback | Process connections for supplying context or returning findings. | Reporting informs next month's campaign. Neither connection automatically starts another process. |
| Department | The business responsibility grouping shown in the interface. | Marketing, Sales. Storage retains the existing `group` IDs and fields. A responsible department does not exclude contributors elsewhere. |
| Person / Tool | A human responsibility record or a business resource used by work. | A tool reference describes usage; it grants no credentials or access. |
| Agent profile | Reusable instructions assigning a responsibility to AI. | Work Coordinator or Process Mapper. Available means the instructions may be selected, not that an autonomous service is running. |
| Work item | One actual prompted task, with its request, outputs, evidence and checks. | Prepare a specific campaign brief. It can use multiple agent profiles and follow a process, or begin without one. |
| Process proposal | A candidate reusable definition based on work or an owner's explanation. | It stays with its originating work until the owner adopts it. It is not automatically an established business process. |
| Activity | A derived view of recorded work, input requests and decisions. | It is not a separately authored ticker and does not fabricate business events from edited diagrams. |
| Check | Evidence that a specified stage's result was reviewed. | A successful compiler check proves structural validity, not that the business process succeeds in practice. |

## Definitions, evidence and authority
A description of what should happen, an observation of what did happen, and permission to do something are different facts. Record each explicitly. Sources may inform work without authorising an external message, publication or purchase. A process can be adopted into the library as a draft while still awaiting operational testing.

## Relationship to Palantir
Business MD adapts the separation between an ontology's semantic model and operational actions described in [Palantir's Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/). Its company-level process navigation and Markdown work records are Business MD design choices, not claims about Palantir's recommended organisational hierarchy. See [process modelling](processes.md) for the Machinery connection.
