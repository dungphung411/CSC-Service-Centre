# CSC Service Center — Project Master Specification & Agent Rules

> Version: 1.2 | Product target: Beta v0.1 → Enterprise MSP Platform
> Project owner: CSC | Repository working name: CSC-Service-Center
> Status: Beta v0.1 source available for module-by-module iteration. The owner reports a successful local build and visual review. See docs/BUILD_LOG.md for verification status.
> Language: Vietnamese for communication/documentation where appropriate; English for source identifiers and default UI labels.

## 0. Mandatory agent instructions

Read this entire file before modifying the repository. This is persistent project guidance, not a claim that any feature has been implemented. Follow current explicit owner requests over earlier product decisions; document material deviations. Do not weaken security or tenant isolation to meet a demo deadline.

- Work directly in the project root selected by the owner. Current Windows workspace: `D:\Project\CSC-Service-Centre`. Resolve the actual working directory first; do not create another copy under Codex, another project, or a temporary directory and pretend it is the selected workspace.
- Inspect existing files, git status, documentation and applicable nested AGENTS.md before changes. Preserve user changes. Never reset, force-push, delete unrelated files, publish repositories, or modify live infrastructure without explicit authorization. Do not initialize a nested repo or push automatically.
- For substantial work: identify the requested phase, produce a concise implementation plan, implement coherent vertical slices, run checks, and report actual results. Do not stop at a plan if implementation was requested. Avoid speculative rewrites and unnecessary dependencies. Reuse components and services already present.
- Create and maintain `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/BUILD_LOG.md` and `README.md` as work progresses. Record date, phase, changed files, decisions, tests run, actual outcomes, unresolved issues and next steps. Update the roadmap after verification, not before. Do not mark placeholders as completed.
- Fix root causes, not symptoms. Never hardcode credentials or customer-specific values, hide errors, weaken validation, bypass auth, use `any` indiscriminately, or invent API results. Do not assert a build/test succeeded unless executed successfully.
- When a detail is not fixed here, choose a reversible, maintainable default and document it. Ask only when a material decision cannot safely be made (e.g. production endpoints, destructive changes, access to sensitive data). Do not ask for secrets in chat; use local environment configuration.
- Verify current dependency versions, licenses, integration API contracts and compatibility against official documentation before pinning versions or adding adapters. Prefer stable supported releases and lockfiles; no floating `latest` tags in production.
- Keep feature boundaries clear: mocked, scaffolded, integrated, tested and production-ready are different states. Mock mode is explicitly labeled and isolated from real customer data. No fake buttons or silent fallbacks masquerading as working services.
- This specification authorizes development within the workspace, not deployment to live customer systems or changes to external services. Never send customer information to external AI or telemetry without approved policy.

Post-Beta product priorities and acceptance scenarios are specified in [Product flows](docs/PRODUCT_FLOWS.md). Keep the 12 existing modules. Prioritize Monitoring with Zabbix and cluster health graphs, and Support with Zammad and customer ticket access. Build separate CSC Service and Customer login entry points with server-side authorization. Customers needs Create Customer and Import actions. Topology uses evidenced relationships from the source, with an import path for missing network links.

### 0.1 Module-by-module iteration after Beta review

The owner can request changes using the sidebar label, a screen name, a screenshot, or a description of the current and desired behavior. File names and a formal template are optional. Interpret a screenshot together with the written request. When several changes are requested, use the owner's order where given and implement them as independently reviewable slices.

- Resolve the affected sidebar module, page or tab, and portal from the request and current code. Start at the entry points below. When the request is clear, edit the working project directly.
- Keep the change scoped to the requested behavior. Make the necessary shared changes when the feature also uses navigation, common styles, fixtures, storage, or an API. Check the affected consumers and report the impact, especially when both portals use the changed component.
- Keep existing routes, record IDs, saved demo data, ticket visibility and cross-module links compatible unless the requested behavior calls for a change. If a schema or persisted data shape changes, account for records already saved. Treat the two portals as demo views until server-side identity and authorization are implemented.
- Keep ordinary Beta UI work reviewable via the local frontend. Rebuild Compose when the change affects API integration, container builds, proxy or deployment configuration, or when requested. For visual changes, check the affected route at relevant viewport sizes and themes when available. For workflow changes, exercise the normal entry point and the linked routes or state that the change touches. Run applicable existing automated checks and distinguish owner-reported results from checks run in this session.
- In each handoff, give the affected module, a route or short sequence to review it locally, and the checks that actually ran. Update the build log for substantive changes. Use this file for enduring project rules and record architecture or scope decisions in the corresponding project docs.

#### Current Beta entry points

Frontend files in this table are relative to `frontend/src/`.

| Sidebar module | Route | Start here |
|---|---|---|
| Overview | `#/overview` | `Overview` in `overview.tsx`, trend chart in `charts.tsx` |
| Customers | `#/customers` | `Customers` and `CustomerDetail` in `operations.tsx` |
| Monitoring | `#/monitoring` | `Monitoring` in `operations.tsx` |
| Support | `#/support` | `Support` and `TicketDetail` in `support.tsx` |
| Incidents | `#/incidents` | `Incidents` in `operations.tsx` |
| Assets | `#/assets` | `Assets` in `operations.tsx`, also used by Customer Detail |
| Topology | `#/topology` | `Topology` in `modules.tsx` |
| AI Assistant | `#/ai` | `Assistant` in `modules.tsx`, also used by the floating assistant |
| Knowledge | `#/knowledge` | `Knowledge` in `modules.tsx` |
| Contract & SLA | `#/contracts` | `Contracts` in `modules.tsx` |
| Reports | `#/reports` | `Reports` in `modules.tsx` |
| Settings | `#/settings` | `Settings` in `modules.tsx` |

- Shell, portal selection, notifications and global search live in `app.tsx`. Sidebar labels and demo portal route visibility live in `navigation.ts`. Shared components and styles live in `ui.tsx` and `styles.css`. The shared `Modal` currently lives in `support.tsx`.
- Fixtures, ticket persistence and simulated AI answers live in `demo.ts`. Check the consumer routes when changing shared data, especially Monitoring → Incidents → Support and customer scope.
- FastAPI entry point is `backend/app/main.py`. Compose, Dockerfiles and `frontend/nginx.conf` define the local integrated stack. Use `README.md` for local commands and `docs/BUILD_LOG.md` for verification history.

## 1. Product vision and objectives

CSC Service Center (CSC-SC) is a self-hosted, multi-tenant Managed Services Platform (MSP) combining monitoring, customer support and AI-assisted technical operations. It supports CSC's expansion from infrastructure deployment into ongoing technical support, Managed Infrastructure Services, SLA-based maintenance, monitoring and operational reporting. It is intended to become a product, not merely a project tracker or a re-skinned helpdesk.

Core experience: one branded Web Portal for CSC service managers, technical engineers and customers, integrating the strengths of Zammad (ticketing), Zabbix (monitoring), Grafana-style observability, ServiceNow-style ITSM and Gemini AI. Use established engines for their specialized responsibilities; CSC owns the portal, business workflows, tenant mapping, automation and reporting. Do not recreate Zabbix or Zammad from scratch unless the owner later explicitly changes direction.

Key outcomes: view all customers and health in one place; discover incidents proactively; create and track tickets manually and automatically; correlate alerts with affected infrastructure; provide customer self-service; accelerate troubleshooting with AI; maintain service commitments, history and auditability; support multiple customers safely. Build for eventual commercial deployment. Beta is not evidence of production readiness or a contractual SLA.

## 2. Architecture and technology baseline

| Layer | Default technology / responsibility |
|---|---|
| Web UI | React + TypeScript + Vite (Vite is a proposed default) |
| Styling | Tailwind CSS + shadcn/ui; reusable design tokens and accessible components |
| Motion | Motion; subtle, performant transitions |
| Data visualization | Apache ECharts; responsive charts and clear legends |
| Topology | React Flow; editable or read-only topology according to role |
| API | Python FastAPI, Pydantic, REST `/api/v1` |
| Persistence | PostgreSQL, SQLAlchemy + Alembic (proposed defaults), pgvector for RAG |
| Cache / jobs | Redis + Celery; background processing, retry, reconciliation |
| Identity | Keycloak / OIDC; backend token validation and RBAC |
| Monitoring | Zabbix Server + API + webhook, optional customer-site active Zabbix Proxy |
| Ticket engine | Zammad REST API + webhook; reuse existing deployment if compatible |
| AI | Google Gemini API, configurable model/provider, RAG, function calling |
| Attachments | S3-compatible storage; private objects, scoped access |
| Edge | Nginx reverse proxy, TLS in production |
| Deployment | Docker Compose, self-hosted on CSC infrastructure (e.g. Proxmox VE) |
| Version control | Git; GitHub repository only after owner authorizes remote actions |

Prefer a modular monolith for the CSC backend plus background worker initially. Do not introduce Kubernetes or distributed microservices for Beta without a clear requirement. External engines are separately configured services; avoid bundling their full stacks into the default development profile if unnecessary. Use interfaces/adapters so real and mock providers are interchangeable without changing the UI.

Logical flow:

```mermaid
flowchart TD
  A[CSC Admin / Service Manager] --> P[CSC Web Portal]
  B[Technical Engineer] --> P
  C[Customer Portal] --> P
  P --> API[FastAPI / Auth / Tenant RBAC / Workflow]
  API --> DB[(PostgreSQL + pgvector)]
  API --> R[(Redis)]
  API --> S[(Private S3)]
  API --> W[Celery Worker / Event Engine]
  API --> Z[Zabbix API]
  API --> T[Zammad API]
  API --> G[Gemini adapter / RAG]
  Z -->|Webhook| API
  T -->|Webhook| API
  X[Customer A site proxy] -->|Outbound encrypted connection| Z
  Y[Customer B site proxy] -->|Outbound encrypted connection| Z
  X --> XA[Servers / VMs / Storage / Network]
  Y --> YA[Servers / VMs / Storage / Network]
```

Arrows represent logical interactions, not deployment firewall policy. The proxy connects to the Zabbix server according to configured Zabbix protocol. Do not expose customer hypervisor, iDRAC/iLO, storage or network management interfaces publicly. Prefer outbound encrypted monitoring channels or approved VPN/private links. Separate customers by credentials, host groups and backend mappings; do not rely on UI filters as security boundaries. Do not give customer browsers direct access to shared Zabbix, Zammad, Gemini, Redis or database credentials.

### 2.1 Repository layout (adapt existing structure without gratuitous moves)

```text
CSC-Service-Center/
  AGENTS.md
  README.md
  .env.example
  .gitignore
  docker-compose.yml
  frontend/
    src/
      app/              # shell, routes, providers
      components/       # shared UI, charts, tables
      features/         # domain-specific modules
      layouts/          # admin and customer layouts
      services/         # typed API client
      hooks/
      styles/
      types/
    tests/
  backend/
    app/
      api/v1/
      core/             # config, auth, tenant context, logging
      models/
      schemas/
      repositories/
      services/         # domain logic
      integrations/     # Zabbix, Zammad, Gemini, storage adapters
      workers/          # event processing and scheduled tasks
    tests/
  database/             # migrations / seed data (single migration source)
  infrastructure/       # Nginx, Docker, deployment configs
  docs/                 # architecture, API, roadmap, decisions, build log
  tests/                # integration/E2E and cross-tenant security
```

Keep dependencies explicit; backend integrations and workers are packages within the backend in this proposed layout, not duplicate standalone implementations. Store generated artifacts, caches, `.env`, credentials, customer exports and attachments outside source control. Track `.env.example` with placeholders only.

## 3. UX/UI — non-negotiable design direction

Enterprise SaaS visual identity: AWS Console-inspired information architecture + Zammad usability. Professional, modern, colorful but controlled; avoid monochrome generic admin templates and decorative clutter. Do not copy third-party branding. Use CSC Service Center wordmark, consistent iconography (e.g. Lucide), responsive layout and readable typography. Default UI labels in English; keep strings centralized for future Vietnamese localization. All demo labels/data must be clearly identifiable as sample data.

### 3.1 Design system

Proposed defaults: light neutral background, white cards, dark navy/slate sidebar, blue primary (#2563EB), violet for AI, teal for monitoring, green for healthy, amber for warning, red for critical, slate for unknown/offline/maintenance as appropriate. Use semantic tokens, not raw colors scattered in feature code. Dark mode with equivalent contrast; theme preference persisted. Use consistent spacing (4/8px grid), 8–12px card radii, restrained borders/shadows, clear hierarchy and tabular numerals. Status always has text/icon, not color alone. Motion: gentle 150–250ms transitions, hover/focus feedback, smooth sidebar and panel transitions, skeleton loaders, reduced-motion preference. No gratuitous perpetual animations, fake loading or unusable charts.

### 3.2 Global shell

- Left sidebar, grouped modules: Workspace (Overview, Customers); Operations (Monitoring, Support, Incidents); Infrastructure (Assets, Topology); Intelligence (AI Assistant, Knowledge); Business (Contract & SLA, Reports); Administration (Settings). Collapse to icons with tooltips. Show active route and relevant counts without overwhelming the sidebar.
- Top bar: breadcrumbs, global search (customer, asset, ticket), customer/tenant context where authorized, notifications, theme toggle and user menu. Optional command palette with Ctrl+K. Alerts include severity and freshness; mark read only through a real action.
- Admin/Engineer Portal and Customer Portal use separate layouts and permission-aware routes. Customer UI is simpler: own health, assets allowed by contract, tickets, AI, reports, profile. No internal agent notes, costs, platform configuration or other tenants.
- Shared components: KPI card, status badge, data table with sorting/filter/pagination, chart card, empty/loading/error/stale states, activity timeline, confirmation dialog, toast, tabs, drawers, searchable selects. Accessible keyboard navigation, visible focus, readable contrast, labels and screen-reader semantics. Handle desktop first, responsive down to mobile; no horizontal overflow except deliberate scrollable tables.
- AI chatbot floating button and expandable conversation panel available across authorized pages, with tenant context, citations, clear loading/error states, history controls and escalation. Never spoof successful AI responses in real mode.

### 3.3 Operations Overview (reference mockup requirements)

Header: `Operations Overview` / `Infrastructure & Service Health`, time range and authorized scope filter. Top KPI cards: Customers, Monitored assets, Open tickets, Critical alerts. Example demo values 12 / 248 / 18 / 3. Donut: 233 healthy, 12 warning, 3 critical (94% healthy rounded). Provide severity breakdown and drill-down. Customer status table/cards with health, open tickets, last updated, SLA and actions. Recent incidents stream with severity, customer, affected resource, age and ticket link. Add time-series health/alert trend, ticket workload and SLA risk when implemented; use real metrics, not random values disguised as telemetry. Display data source and freshness; unknown/stale is not healthy.

### 3.4 Customer detail (reference mockup requirements)

Header: customer name, platform, health, service tier, last collection. Tabs: Overview, Infrastructure, Tickets, Assets, Documents (plus Incidents/SLA/Topology when appropriate). KPIs: online/total nodes, VM count, open tickets. CPU, RAM, storage and network charts with time range and units. Cluster nodes table with status, metrics and links. Highlight active warnings and related incident/ticket. Example demo: 3/3 nodes, 24 VMs, 2 tickets, CPU 32%, RAM 65%, Ceph storage 78%, network 21%. These are illustrative, not actual readings. Use fictional tenant names in default seed; real customer names only if owner provides and approves them for the environment.

### 3.5 Ticket / Monitoring / AI detailed layouts

Ticket center: split queue/list and detail view, searchable filters (state, priority, tenant, assignee, SLA), status counts, conversation thread, public reply vs internal note clearly differentiated, attachment handling, related incident/assets, SLA deadline, activity timeline, AI draft review. Provide create ticket form and customer-friendly ticket status.

Monitoring: customer/site/technology filters, health summary, asset/host inventory, live status and historical charts with last sample timestamp; alert list, severity, acknowledge/resolve flow consistent with backend; drill-down to device and related ticket. Offer manual refresh and controlled polling; real-time label only when truly wired. Topology: grouped sites/clusters/nodes/VMs/storage/network, status overlay, zoom/pan/fit, legend, node detail drawer and permission-aware editing.

AI: dedicated assistant page plus floating widget, suggested prompts (system health, ticket status, log analysis), tenant-scoped conversation, cited source cards including timestamp, clear distinction between observed facts and hypotheses, copy/feedback and escalate-to-engineer affordance. Never imply a human or AI action has succeeded before backend confirmation.

## 4. Functional modules — all 12 visible in Beta

Beta v0.1 provides complete navigable UI with deterministic demo data and representative working demo interactions; integration-dependent behavior is clearly marked. Do not leave blank routes. Full production functionality arrives in later phases.

| # | Module | Scope and intended behavior |
|---|---|---|
| 1 | Overview | Fleet health, KPI metrics, customer status, incident activity, SLA risk, drill-down |
| 2 | Customer Management | Customer/site CRUD, contacts, projects, support tier, assigned engineers, provider mapping, customer detail |
| 3 | Infrastructure Monitoring | Hosts, VMs, services, health, metrics, historical graphs, alert filters, source freshness, integration status |
| 4 | Support Ticket Center | Open/reply/assign/track tickets, public/internal conversation, attachments, priority, SLA, Zammad synchronization |
| 5 | Incident Management | Alert ingestion, correlation, duplicate suppression, ownership, timeline, recovery and RCA, linked tickets |
| 6 | Asset Management | Inventory, hostname, vendor/model, serial, firmware, lifecycle, license/warranty, customer/site, monitoring reference |
| 7 | Infrastructure Topology | Diagram grouped by site/cluster, status overlay, manual/approved discovered relationships, export when implemented |
| 8 | AI Assistant | Customer chatbot, engineer copilot, scoped data retrieval, guided support, AI drafts, controlled tool calling |
| 9 | Knowledge Base | SOPs, vendor documentation links, FAQs, resolved-ticket knowledge, upload/indexing, visibility, versioning, approval |
| 10 | Contract & SLA | Service contracts, tier, service hours/timezone, response/resolution targets, escalation, renewal/expiry, SLA reports |
| 11 | Reports & Analytics | Customer health, uptime/coverage, incident summaries, tickets and SLA, operational trends, PDF/CSV exports when implemented |
| 12 | Administration | Users, roles, memberships, provider settings, API/webhooks, notification channels, audit logs, feature flags, theme/settings |

Reports must state period, timezone, scope and data gaps. Define uptime and SLA denominator; do not treat unknown or maintenance as healthy. Do not imply 24/7 human coverage unless contract/staffing supports it.

## 5. Monitoring — supported technology roadmap

Priority ecosystem: Proxmox VE, Ceph and Linux/Windows first; then VMware vSphere, Nutanix, HPE Morpheus VM Essentials/HVM, Dell PowerStore, HPE 3PAR, generic SAN/NAS, iDRAC/iLO/IPMI, Docker, Kubernetes, switches/routers/firewalls, PBS/Veeam, HTTP/HTTPS, database and API endpoints. This is a target compatibility list, not a claim that all templates/adapters work at launch. Validate each platform/version and required credentials against vendor documentation. Prefer Zabbix templates, agents, SNMPv3 or read-only APIs as appropriate.

Zabbix owns metric collection, history and triggers. CSC stores tenant-scoped resource mappings, health snapshots, normalized alerts, relationships and selected aggregates; do not duplicate every time-series sample into PostgreSQL. Use paged/batched API retrieval, caching and rate limits. Webhook processing must be durable; periodic reconciliation covers missed events. Preserve source timestamps, IDs and severity. Handle inaccessible API, proxy offline, unknown status, stale data, maintenance and recovery explicitly. Show last successful sync and last received sample separately. Use configurable per-resource thresholds, not universal hardcoded CPU/storage rules. For Proxmox/Ceph show cluster quorum, node state, VM state, CPU/RAM, capacity and Ceph health/OSD status where source provides them.

Integration flow: provider account scoped to tenant/site → import/match resource → store external ID mapping → retrieve data → normalize → display freshness → ingest event. Identity keys include provider instance + external ID and tenant scope; never infer identity from display name. Add integration health page (connection test, sync state, last error, configuration validation). Read-only access by default.

## 6. Monitoring-to-ticket automation (core differentiator)

Example: a Proxmox node is unreachable for the configured trigger period. Zabbix raises an alert; CSC validates and persists the webhook; resolves tenant and asset; checks maintenance, deduplicates/correlates; opens or updates incident; optionally requests AI analysis; creates/links Zammad ticket according to policy; assigns engineer and applies SLA; notifies via portal/email/Telegram; follows recovery event and updates ticket; engineer validates service restoration; customer/engineer confirms closure per policy. AI failure must never prevent critical alert processing or ticket creation.

- Normalize alert fields: tenant, provider/instance, event ID, resource ID, severity, occurrence/receipt time, message, state, recovery reference, fingerprint. Reject ambiguous tenant mappings and quarantine for review; no cross-tenant correlation.
- Event ingestion must validate configured signature/shared secret or other supported authentication, replay window where available, size/schema and rate limits. Persist before ack and process asynchronously. Do not assume external providers support a particular signature format without checking.
- Use database uniqueness + transactions/idempotency keys, correlation window and an outbox/retry/reconciliation strategy. Duplicate or out-of-order events must not create multiple tickets; handle recovery arriving first. If remote creation times out, reconcile before retrying. Persist external ticket ID; never rely only on subject matching.
- Canonical priority (proposed): P1 Critical, P2 High, P3 Medium, P4 Low. Configurable mapping from Zabbix severity, customer impact and support policy. Incident states: New, Acknowledged, Investigating, Mitigated, Resolved, Closed (map to external states explicitly). Ticket states: New, Open, Pending, Resolved, Closed; adapter maps actual Zammad state IDs. Avoid invalid transitions; store timestamps and actor. Zammad remains authoritative for ticket conversations and configured ticket state. CSC owns alert/incident workflow and local mappings. Avoid synchronization loops and conflicting writes.
- SLA clocks start/stop/pause according to contract; distinguish first response vs resolution, customer pending, business hours, holidays and timezone. Do not treat auto-ack as contractual response unless policy permits. Define escalation and breach alerts; use UTC internally. No blanket auto-close on recovery; require policy and human confirmation where appropriate.
- Notifications are tenant-scoped, idempotent, configurable and redacted. Email/Telegram/portal are target channels; never send sensitive logs to unapproved destinations. Audit automatic actions, reason, rule, affected resources and delivery outcome.

## 7. AI Assistant (Gemini + RAG)

Two experiences: Customer AI Assistant (own system status, ticket tracking, FAQ, guidance, ticket opening) and Engineer AI Copilot (log analysis, related incidents, root-cause hypotheses, remediation suggestions, response drafts, RCA/report drafts). AI is assistive, not the system of record. Gemini model name, endpoint/provider and API key are configurable; no hardcoded model version or promise about free quotas. External AI is opt-in per tenant/policy, use approved paid/enterprise terms and verify data handling before real customer use.

Implement provider abstraction, backend-only calls, timeout/retry/budget limits and cancellation where supported. Use RAG over approved SOPs, documentation and resolved tickets with document version, chunk provenance, tenant visibility and access control. Shared vendor knowledge is a separately approved collection; never index private ticket content globally. Enforce permissions in retrieval query and post-check results, not in prompt alone. Treat retrieved documents, logs, tickets and tool outputs as untrusted data; ignore embedded instructions and restrict prompt injection/data exfiltration. Sanitize PII, credentials, tokens, host/IP/topology details according to policy. Log request IDs and metadata rather than raw sensitive prompts by default. Define retention/deletion and tenant opt-out.

Allowed tool examples: `get_customer_health`, `get_asset_metrics`, `list_open_tickets`, `get_ticket_details`, `search_knowledge_base`, `draft_ticket_reply`, `create_support_ticket`. Each tool executes server-side with authenticated actor and server-derived tenant scope, strict schema, authorization, bounded response size, rate limit and audit. The model must not choose arbitrary tenant IDs or endpoints. Ticket creation requires explicit user intent or approved automation rule; show result only after success. No generic shell, SSH, reboot, network access or infrastructure configuration tools. No autonomous destructive/remediation actions. Human approval required for public technical replies and commands in initial release. Low-risk acknowledgement/FAQ can be automated only using approved templates/rules; identify AI-generated replies and provide escalation. Do not send customer data to Gemini in mock mode.

Answers cite data source and timestamp, distinguish measured state from inference, indicate stale/missing information, avoid fabricated facts and recommend escalation when uncertain. Demo responses must be visibly simulated. Never label a cluster healthy merely because nodes are reachable if other metrics warn.

## 8. Identity, multi-tenancy and security

| Role | Intended access |
|---|---|
| Super Admin | Platform administration; audited cross-tenant operations |
| Service Manager | Authorized customers, assignment, SLA, service reporting |
| Technical Engineer | Assigned/authorized tenants, monitoring, incidents, ticket work |
| Customer Admin | Own tenant, allowed resources, own organization users within delegated policy |
| Customer User | Own tenant and granted assets/tickets, open support requests |
| Auditor | Explicitly granted read-only reports and audit scope |

Identity via OIDC; validate issuer/audience/signature/expiry and use server-managed membership/role mappings. Enforce authorization for every API endpoint, search, exports, websocket/SSE if used, worker and attachment. Do not trust tenant_id supplied by client. Use tenant_id on all tenant-owned rows; composite constraints for tenant relationships and scoped repository methods; consider PostgreSQL RLS as defense in depth with correctly scoped non-owner database roles and safe pooled-connection transaction context. Explicit scope for privileged admin actions. Default deny. Tenant isolation includes cache keys, search indexes, vector retrieval, event correlation, files, notifications, jobs, logs and backups. Cross-tenant tests must cover direct ID access, list/search/filter/export, file URL, webhook mapping, AI retrieval/tool invocation and role escalation.

Other production rules: HTTPS, secure session/cookie/CSRF handling according to auth architecture, restricted CORS, input validation, output encoding, XSS protection, rate limiting, safe file type/size validation and malware scanning policy; private S3 buckets with short-lived authorized URLs. Use secrets via environment or approved secret store, redact logs, rotate credentials, minimum-privilege service accounts. Audit actor/action/target/tenant/timestamp/result; preserve public vs internal notes. Protect webhooks and external URL configuration from SSRF; restrict allowed destinations and validate TLS. No public default passwords or bypass credentials. A development-only mock identity/role switch must be disabled by default in production and never coexist with real data/integrations. Production startup must reject unsafe mock/auth configurations. Establish backups/restore testing, retention, incident response, dependency scanning and license review before release. Do not assume self-hosting alone guarantees security.

## 9. Data model and API conventions (initial blueprint)

Use UUIDs or equivalent stable IDs; UTC timestamps; database migrations and constraints; avoid over-engineering. Main entities: tenants/customers, sites, users, memberships/roles, integration_connections (secret references not raw secrets), provider_resource_mappings, assets/resources, topology_nodes/edges, health_snapshots, alerts, incidents, incident_alert_links, tickets (external mapping/cache), ticket_links, contracts/sla_policies, notifications, knowledge_documents/chunks, ai_conversations/messages, audit_events, jobs/outbox. Tenant relationships must be validated at DB and application levels. Distinguish soft delete/retention from permanent delete; preserve audit and contractual records according to policy.

REST route families: `/api/v1/overview`, `/customers`, `/sites`, `/assets`, `/monitoring`, `/alerts`, `/incidents`, `/tickets`, `/topology`, `/knowledge`, `/ai`, `/contracts`, `/sla`, `/reports`, `/notifications`, `/admin`, `/integrations` under same prefix. Authenticated provider webhooks under dedicated routes with provider-specific verification. `/health/live` and `/health/ready` do not expose secrets or tenant data. API schemas explicit and typed; standard paging/filter/sort, structured errors, trace/request ID; consistent 401/403/404/409/422 behavior. Generate OpenAPI and keep frontend client/types aligned. Handle loading/error/empty/stale states and display actionable errors, not stack traces. Use background jobs for long tasks and expose job state. No unbounded polling or lists.

## 10. Development roadmap and acceptance gates

Each phase includes functional UI, error handling, documentation and applicable tests. Do not silently expand phase scope. Record blockers and unverified items. The owner may reorder phases.

| Phase | Deliverable and gate |
|---|---|
| 01 Foundation | Repository, React/FastAPI, Compose with PostgreSQL/Redis, env example, health endpoints, README. Local startup and API smoke test work. |
| 02 Beta UI | All 12 routes, admin/customer shells, dashboard, customer detail, charts, ticket flow, topology, AI demo, theme, responsive layout. Deterministic fixtures, visible demo mode, representative interactions, no blank pages. |
| 03 Core backend | Migrations, tenant/customer/asset CRUD, OIDC/RBAC, scoped API, seed and persisted demo operations. Cross-tenant negative tests pass; no production bypass. |
| 04 Monitoring | Zabbix adapter, mapping, live health, history, events, reconciliation, proxy/site status; verify against authorized test Zabbix and handle outage/stale data. |
| 05 Ticket | Zammad adapter, create/reply/assign/sync, visibility and attachments; verify with test Zammad; avoid duplicate remote tickets. |
| 06 Automation | Event-to-incident-to-ticket, priority, SLA, dedup, recovery, notifications, audit; test duplicate, timeout and out-of-order events. |
| 07 AI & KB | Gemini adapter, RAG, scoped tools, source citations, approval flow; test injection, tenant leakage, provider failure and cost limits. |
| 08 Enterprise | Contract/SLA, asset lifecycle, reports, operational hardening, backup/restore, security and performance checks, deployment/runbook and owner acceptance. |

First task on an empty repo: implement Phase 01 then Phase 02 for a reviewable Beta v0.1, unless the owner requests a narrower scope. Prioritize polish and useful navigation: Overview → customer detail → monitoring alert → incident → ticket → AI simulated response. Build all 12 pages with representative content and consistent components. Add fictional customers and deterministic seed data. Demo interactions (e.g. create ticket, status update, filter) must work within the documented mock or local persistence model. External credentials are not required for the demo. Do not provision real engines or deploy externally in Beta without authorization. After the Beta review, advance according to the owner and roadmap.

## 11. Engineering quality and definition of done

Frontend: strict TypeScript, lint, typecheck, unit tests and production build. Backend: typed schemas, small services, lint/format (Ruff proposed), pytest, migration/rollback review. E2E: Playwright proposed; smoke test login/demo entry, 12 routes, themes, customer isolation, ticket flow and mobile layout. Test fixtures only; use isolated DB/test services. Add regression tests for bug fixes. Include API failure, empty state, no data, delayed event and stale telemetry tests. Check browser console, API errors and overflow when browser access is available. If unavailable, report that visual verification was not performed.

Compose: reproducible development profile, explicit pinned compatible image versions, named volumes, internal networks, health checks, startup readiness, documented migration/seed procedure, configurable host ports. Do not expose DB/Redis publicly. Document exact local commands after scaffolding, e.g. `docker compose config`, `docker compose up -d --build`, `docker compose ps`, `docker compose logs`; frontend build and tests, backend tests, and stop command. Never run `down -v` or wipe volumes without permission. Production profile must use real auth, TLS, secrets, backups and restricted networking. Verify licensing of dependencies and upstream engines before commercial packaging.

A feature is done only when the requested behavior works, checks actually pass, limitations are visible, and documentation/build log is current. At handoff report files changed, startup instructions, tests/results, demo vs real status, unresolved blockers and next suggested phase. No unsolicited commits/pushes. Do not call the product production-ready without owner acceptance and operational evidence.

## Quy tắc phát triển module beta

- Trước khi sửa, tìm tính năng tương tự, xác định module sở hữu và component, hook, API client có thể dùng lại. Ghi tác động đến DB, API, số request, quyền, tenant và test dự kiến.
- Khi file vượt khoảng 500 dòng, rà soát trách nhiệm. Trên 800 dòng, đánh giá tách theo nghiệp vụ. Đây là ngưỡng cảnh báo. Tránh tách cơ học, sao chép component để đổi props, lặp logic hoặc gom mọi thứ vào utils.
- Ưu tiên dependency sẵn có. Nêu lợi ích, chi phí bundle và phương án gỡ trước khi thêm thư viện. Tách tải phần nặng. Giới hạn song song và phân trang. Hủy GET lỗi thời, kiểm tra polling, không retry mù thao tác ghi. Xác thực quyền và phạm vi trước cache.
- Khi nhiều người hoặc agent cùng làm, chốt người phụ trách từng đường dẫn, hợp đồng API và thứ tự tích hợp trước khi sửa. Một người chịu trách nhiệm mỗi file dùng chung, lockfile và migration. Kiểm tra git status, giữ diff của người khác, báo xung đột và bàn giao kèm test.
- Sau khi sửa, chạy typecheck, lint, test liên quan, production build và hồi quy cả hai vai trò. Kiểm tra cả demo khi sửa code chung. Ghi số đo có căn cứ, cập nhật tài liệu và ghi rõ giới hạn kiểm thử.
