# STUDY LAB — Backend Design

Status: proposed architecture for review. No backend or database is implemented by this document. Read alongside [database-design.md](database-design.md), which defines the logical records and lifecycle rules.

## 1. Scope and decisions

STUDY LAB is a single-user, Windows-friendly, local-first application. The backend owns learning content retrieval, cycle persistence, completion validation, derived topic status, settings and dashboard queries.

Version 0.1 uses one Next.js App Router application with Node.js server execution and SQLite. There is no separate Python service, cloud database, background worker or AI integration in this version. Python notebooks run in the learner's existing tools.

Proposed persistence choice is Drizzle ORM with the better-sqlite3 driver. This gives typed schema definitions and versioned SQL migrations. Confirm the installed Node version and Windows driver installation during implementation. The current workspace reports Node v24.22.2. If native driver installation fails, evaluate an alternative SQLite driver before changing the service contracts.

## 2. Architecture

```mermaid
flowchart TD
    UI[Browser UI] --> SC[Server Components: reads]
    UI --> SA[Server Actions: mutations]
    SC --> Q[Query services]
    SA --> V[Input validation]
    V --> S[Application services]
    S --> R[Repositories]
    Q --> R
    R --> D[Drizzle + SQLite]
    S --> P[Domain rules]
    Q --> P
```

Server Components call query services directly. Forms and interactive editors call Server Actions for mutations. Both use the same application rules and repository layer. Avoid calling the application's own HTTP endpoints from Server Components.

No public REST API is required for 0.1. If a future external client needs an HTTP contract, add Route Handlers around the existing services. Do not duplicate business rules in handlers.

## 3. Proposed directory structure

```text
app/
  ...                         # existing pages and layouts
  actions/
    cycles.ts                 # thin Server Actions
    settings.ts
lib/
  server/
    db/
      connection.ts           # lazy Node database connection
      schema.ts               # Drizzle schema
      migrate.ts              # explicit migration entry point
      seed.ts                 # repeatable reference content seed
    repositories/
      cycle-repository.ts
      content-repository.ts
      settings-repository.ts
      dashboard-repository.ts
    services/
      cycle-service.ts
      roadmap-service.ts
      dashboard-service.ts
      settings-service.ts
    domain/
      cycle-rules.ts
      topic-status.ts
      progress.ts
      time-periods.ts
    validation/
      cycle-input.ts
      settings-input.ts
    errors.ts
  contracts/
    cycles.ts                 # serializable input and output types
    roadmap.ts
    dashboard.ts
    settings.ts
content/
  statistics/                 # versioned phase and topic source content
drizzle/                      # committed SQL migrations
tests/
  domain/
  integration/
```

These paths are proposals. Keep existing useful files and adapt names to the actual project. Server-only modules must remain outside client imports. Keep shared contracts free of database dependencies.

## 4. Module responsibilities

| Module | Responsibility |
| --- | --- |
| Content repository | Read phases and topics in display order |
| Roadmap service | Combine content with derived learner status |
| Cycle service | Create, save, complete, reopen and archive cycles |
| Cycle rules | Validate required stages, evidence confirmation and legal state transitions |
| Dashboard service | Calculate metrics from persisted records and configured periods |
| Settings service | Read and update the learner's timezone |
| Repositories | Execute typed queries and transactional writes |
| Actions | Parse requests, call services and return serializable results |

The database schema remains the source of truth for persisted relationships. Domain rules govern what a valid learning cycle means. Keep calculations pure where possible so they can be tested without a database.

## 5. Application contracts

The following are logical operation contracts. Names and fields are proposed and can be refined during implementation. IDs and timestamps are strings at the UI boundary.

### Reads

| Operation | Input | Output |
| --- | --- | --- |
| getRoadmap | None | Ordered phases and topics with derived status |
| getTopic | topicId | Topic content, status and linked cycle summaries |
| listCycles | Optional status, topicId and page | Cycle summaries and total count |
| getCycle | cycleId | Cycle, revision, topic links, stages and progress |
| getDashboard | Optional week or month | Current counts, current cycle and period boundaries |
| getSettings | None | Configured timezone |

Use deterministic ordering, such as updated_at descending with id as a tie-breaker. Bound list page sizes. Return a not-found result for missing records.

### Mutations

| Operation | Input | Output |
| --- | --- | --- |
| createCycle | title, primary topic, optional additional topics, stage configuration | cycleId and revision |
| saveCycle | cycleId, expectedRevision, changed fields and stage edits | Updated cycle snapshot and revision |
| confirmStage | cycleId, stageKey, expectedRevision, checklist confirmation | Updated cycle snapshot |
| skipStage | cycleId, stageKey, expectedRevision, reason | Updated cycle snapshot |
| completeCycle | cycleId, expectedRevision | Completed cycle snapshot |
| reopenCycle | cycleId, expectedRevision | In-progress cycle snapshot |
| archiveCycle | cycleId, expectedRevision | Archived cycle snapshot |
| updateTimezone | IANA timezone identifier | Saved setting |

For 0.1, return a common result with either success and data or failure and a typed error. Expected errors include validation, not_found, revision_conflict and invalid_transition. Validation errors include field names and concise messages. Unexpected failures return a general message and are recorded in local server logs.

## 6. Cycle write flow

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as Server Action
    participant S as Cycle Service
    participant D as SQLite
    U->>A: Save changes + expected revision
    A->>S: Validated input
    S->>D: Begin transaction and compare revision
    alt Revision matches
        S->>D: Update parent and affected child rows
        S->>D: Increment revision and commit
        S-->>A: Updated snapshot
        A-->>U: Success with new revision
    else Revision differs
        S->>D: Roll back
        S-->>A: Revision conflict
        A-->>U: Offer reload and preserve unsaved edits
    end
```

Use an atomic conditional update on the parent revision inside the transaction. If no row matches, distinguish a missing cycle from a revision conflict. Every persisted change to a cycle, stage or topic association increments the parent revision once per successful operation. Creation starts at revision 1.

Creation writes the cycle, topic links and configured stages together. Exactly one topic is primary. The five core stages remain required. On edits, invalidate confirmation for affected evidence. A change to the canonical problem statement invalidates the problem-stage confirmation. If a completed cycle no longer satisfies completion rules, move it to in_progress and clear completed_at in the same transaction.

Stage confirmation requires the learner's explicit checklist acknowledgment and relevant evidence. Optional stages can be skipped with a reason. Completion checks the stored configuration and all stage dispositions. The canonical problem is read from learning_cycle.problem.

Reopening clears completed_at. Version 0.1 does not preserve historical completion events. Dashboard counts reflect the current stored state.

## 7. Derived data

Calculate progress as completed required stages divided by required stages for each cycle. Show optional stages separately. Use the database design's priority rules for topic status. Until assessments exist, report mastery as unassessed.

Dashboard totals exclude archived cycles. Weekly counts use app_settings.timezone, with Monday midnight as the start and the next Monday as the exclusive end. Convert both local boundaries to UTC before querying. Monthly boundaries follow the same rule using calendar months.

Do not infer competency from the number of cycles or study time. Project and assessment metrics remain unavailable until their corresponding versions exist.

## 8. Persistence and startup

Use a configurable local data directory outside public assets. Default to a project-local data directory for development and document its location. Keep personal database files out of version control. Open the database lazily in the Node runtime and reuse the connection within a process.

Run migrations and reference seeding through an explicit setup command before first use. Make setup repeatable. Do not run schema changes or destructive seeds as a side effect of rendering a page. Setup must preserve existing learner records. Use transactions for multi-row operations.

Use the installed Next.js guide for Cache Components. Runtime database reads should occur at request time, with appropriate Suspense boundaries for dynamic content. Avoid caching learner records across mutations in 0.1. After a successful action, return fresh data and refresh affected views using the applicable Next.js revalidation mechanism. Test the behavior with cacheComponents enabled.

## 9. State transitions

| From | Operation | Result |
| --- | --- | --- |
| draft | First meaningful stage edit | in_progress |
| draft or in_progress | Complete, when valid | completed |
| completed | Reopen | in_progress, completed_at cleared |
| completed | Edit invalidating required evidence | in_progress, completed_at cleared |
| draft, in_progress or completed | Archive | archived |

Archived cycles are read-only in 0.1. Archiving preserves their evidence and completion timestamp, if present. Restoring archived cycles can be added later if needed. Reject transitions not listed here. Saving a completed cycle must revalidate its evidence before retaining completed status.

## 10. UI integration

Use Server Components for initial roadmap, dashboard and cycle reads. Use a Client Component for the interactive editor and its unsaved state. Save explicitly in 0.1. Disable duplicate submissions while a save is pending and show the saved revision after success.

If another tab changes the cycle, keep the local draft visible and offer to reload the stored version. Never silently overwrite the newer record. If a save fails, retain the draft for retry.

## 11. Verification plan

- Unit-test progress, topic status, period boundaries and stage rules.
- Integration-test cycle creation, rollback, revision conflicts and topic association changes.
- Test confirmation invalidation, skipped optional stages and rejected incomplete cycles.
- Test completion, reopening, archiving and dashboard counts after each transition.
- Test timezone changes and daylight-saving boundaries where applicable.
- Run migration and seed twice against a temporary database and verify learner records survive.
- Restart the server and verify saved records persist. Run lint and production build after implementation.

## 12. Later versions

Version 0.2 adds decision logs, project summaries and attachments through separate services and migrations. Version 0.3 adds assessment evidence, rubric evaluation and revision scheduling. Keep derived metrics tied to explicit definitions in the database design.

An optional external integration can later call the same application services through a separate adapter. Its requirements remain outside 0.1. No AI execution or Python notebook execution is needed in the initial backend.
