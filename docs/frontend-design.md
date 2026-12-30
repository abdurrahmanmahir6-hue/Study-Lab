# STUDY LAB — Frontend Design

Status: proposed UI and interaction design. This document does not implement screens. Read alongside [backend-design.md](backend-design.md) and [database-design.md](database-design.md).

## 1. Product direction

STUDY LAB is a local workspace for learning applied data science through investigations. The primary task is to open a cycle, record reasoning and evidence, and resume work later. The overview helps the learner choose what to do next.

Version 0.1 includes Overview, Roadmap, Cycles and Settings. Portfolio, Decision Log and Analytics get dedicated screens when their supporting features arrive. Do not show inactive navigation items or invented data to fill space.

## 2. Information architecture

| Route | Screen | Purpose |
| --- | --- | --- |
| / | Overview | Resume a cycle, inspect current counts and recent work |
| /roadmap | Roadmap | Browse seven phases and their topics |
| /roadmap/[topicId] | Topic detail | Read learning material and start a linked cycle |
| /cycles | Cycles | Browse, filter and create learning cycles |
| /cycles/new | New cycle | Choose topics and configure the stage template |
| /cycles/[cycleId] | Cycle workspace | Edit evidence, confirm stages and complete the cycle |
| /settings | Settings | Configure the dashboard timezone |

Routes are proposed. Use shareable URL state for list filters and selected workspace stage where useful. The browser back button should work across screens. A missing record opens a clear not-found state with a link to the relevant list.

## 3. Application shell

On desktop, use a 232 px sidebar, a flexible main area and a compact page header. The sidebar contains the STUDY LAB wordmark, primary navigation and Settings at the bottom. Highlight the active route with a tinted background and a visible accent bar. Use text labels alongside icons.

The main area uses a maximum width of roughly 1440 px and 32 px horizontal padding. Forms and reading sections should have a narrower line length. Use consistent page titles, short descriptions and one prominent action per screen.

```text
┌───────────────┬────────────────────────────────────────────┐
│ STUDY LAB     │ Overview                       Theme       │
│ Applied DS    │ Your learning workspace                    │
│               │                                            │
│ Overview      │ ┌─────────────┐ ┌─────────────┐ ┌────────┐ │
│ Roadmap       │ │ Cycles      │ │ Completed   │ │ Topics │ │
│ Cycles        │ └─────────────┘ └─────────────┘ └────────┘ │
│               │ ┌────────────────────────────────────────┐ │
│               │ │ Current cycle                 Resume  │ │
│               │ └────────────────────────────────────────┘ │
│ Settings      │ Recent cycles                              │
└───────────────┴────────────────────────────────────────────┘
```

The diagram shows layout only. Counts and cycle details come from saved records.

## 4. Visual system

Use restrained neutral surfaces, a teal accent and readable typography. Suggested initial tokens are below. Check actual text and control contrast in both themes during implementation.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| background | #F5F7F8 | #11171B | App canvas |
| surface | #FFFFFF | #192228 | Cards and forms |
| surface-muted | #E9EEF0 | #243038 | Selected rows and subtle panels |
| text | #17252C | #E7EEF1 | Primary text |
| text-muted | #50616B | #A9BAC3 | Secondary text |
| border | #D4DDE1 | #36454E | Dividers and controls |
| accent | #086B68 | #55C9BE | Links and active indicators |
| accent-fill | #086B68 | #137B73 | Primary buttons with white text |
| danger | #B42318 | #FF928A | Error messages |

Use a 4 px spacing scale, with 8, 16, 24 and 32 px as common increments. Cards use 12 px corners and a fine border. Reserve shadows for overlays. Body text is 16 px with comfortable line height, labels 14 px and page titles 28–32 px. Use a sans-serif font and a monospace face for code or identifiers. Prefer locally available fonts for offline operation.

Buttons have primary, secondary and quiet variants. Status badges include a text label and may use a small icon. Do not rely on color alone. Theme options are System, Light and Dark. Persist the preference in the browser and apply it before the first visible paint where possible.

## 5. Overview

Show total cycles, completed cycles and topics practiced from the backend definitions. Show the current in-progress cycle with its title, primary topic, required-stage progress and Resume action. If no cycle is in progress, offer Start a cycle and Browse roadmap.

Below, show recent cycles with status and last updated time. A weekly summary may show currently completed cycles by week. Label the period and configured timezone, and explain that reopening changes the count. Do not present it as immutable history.

Project and competency metrics are unavailable in 0.1. Omit those cards until their data exists. Empty installations show zero counts and useful next actions.

## 6. Roadmap and topic detail

The Roadmap groups topics by phase in ordered, expandable sections. Each row shows the topic title and derived status. In 0.1 the available activity statuses are Not Started, Learning and Practicing. Mastered and Needs Revision appear when assessment support is added.

Topic detail presents Concept, Mathematics, Applications, Python notes, Visualization notes and Limitations as readable sections. Show linked cycles and a Start cycle action that preselects the topic. Render content as structured text and code blocks with readable wrapping.

## 7. Cycle list and creation

The list supports status and topic filters, a clear reset action and pagination. Show title, primary topic, status, required-stage progress and last updated time. Archived cycles are available through an explicit filter and open read-only.

The creation form asks for a title, one primary topic and optional additional topics. Present the default stage template with required indicators. Allow the learner to mark non-core stages required or optional. Problem, Analysis, Interpretation, Decision and Reflection remain required. Create the cycle and open its workspace after a successful save.

## 8. Cycle workspace

This is the primary work screen. On wide displays, use a stage rail beside an editor. The header shows the cycle title, linked topics, status, required-stage progress and save state.

```text
┌────────────────────────────────────────────────────────────┐
│ Cycles / Daily Sales       In progress     Save changes   │
│ Required stages 3 of 5                                      │
├────────────────┬───────────────────────────────────────────┤
│ Problem    ✓   │ Problem                                   │
│ Analysis   ●   │ Main problem statement                    │
│ ...            │ [canonical problem field                ] │
│ Decision       │ Clarification, scope and questions        │
│ Reflection     │ [stage notes                            ] │
│                │ [ ] I reviewed the stage evidence         │
│                │ Confirm stage                             │
└────────────────┴───────────────────────────────────────────┘
```

The problem statement edits learning_cycle.problem. The Problem stage notes capture clarification, scope and research questions. Other stages use their own notes. Each stage shows its required or optional status and its current disposition.

Use a short evidence checklist appropriate to each stage. Confirm stage records explicit learner acknowledgment after evidence is saved. Optional stages offer Skip with a required reason. Required stages cannot be skipped. Completion opens a summary of missing confirmations or unresolved stages and links to each one.

Version 0.1 uses explicit Save changes. Keep edits in client state until saved, show Unsaved changes and warn before leaving with a dirty draft. Save before confirming or skipping a stage, using the returned revision for the next action. Editing confirmed evidence clears its confirmation locally and the server revalidates it. If required evidence changes after completion, show the resulting in-progress status.

For a revision conflict, preserve the local draft and offer to inspect or reload the saved version. Never silently overwrite it. Disable duplicate submissions while an action is pending. A failed save leaves the editor contents intact.

## 9. States and feedback

| State | Presentation |
| --- | --- |
| Loading | Stable page skeleton or section fallback |
| Empty | Short explanation with a relevant next action |
| Saving | Pending label and disabled duplicate submit |
| Saved | Saved indicator and updated revision |
| Validation error | Field-level message and summary near the form |
| Conflict | Persistent message with draft-preserving recovery options |
| Unexpected error | Retry action and a concise message |
| Completed | Read-only summary with Reopen action where allowed |
| Archived | Read-only view with a return to list link |

Use inline feedback for forms and reserve transient notifications for simple confirmations. Focus the first invalid field after submission. Keep confirmation dialogs for actions such as archiving or discarding unsaved edits.

## 10. Responsive and accessible behavior

At widths below roughly 1024 px, collapse the sidebar into a labeled menu. At narrower widths, place stage navigation above the editor and stack overview cards. Avoid horizontal scrolling for primary content. Tables may become labeled lists on small screens.

Use semantic landmarks, one main heading per page, visible keyboard focus and explicit form labels. Ensure menus and dialogs support keyboard navigation and focus restoration. Announce save results through a polite live region. Respect reduced-motion preferences. Check contrast, zoom at 200% and test keyboard-only operation.

## 11. Component boundaries

| Component | Responsibility |
| --- | --- |
| AppShell | Layout, navigation and theme control |
| PageHeader | Title, description and primary action |
| MetricCard | Label and backend-provided value |
| StatusBadge | Consistent text and visual status |
| PhaseSection | Ordered topics and expansion |
| CycleList | Filtered cycle summaries |
| CycleEditor | Draft state, save and revision handling |
| StageNavigation | Required and optional stage dispositions |
| StageEditor | Evidence fields and confirmation checklist |
| ProgressIndicator | Required-stage progress and accessible value |
| SettingsForm | Timezone selection and save feedback |

Use Server Components for initial reads and Client Components for interactive forms, menus, theme selection and editor state. Keep database imports on the server. Use serializable contracts from the backend design. With the current Cache Components configuration, place request-time data behind suitable Suspense boundaries and verify fresh reads after mutations.

## 12. Data and interaction contracts

| UI | Backend operation |
| --- | --- |
| Overview | getDashboard |
| Roadmap | getRoadmap |
| Topic detail | getTopic |
| Cycle list | listCycles |
| New cycle | createCycle |
| Workspace | getCycle, saveCycle, confirmStage, skipStage, completeCycle, reopenCycle, archiveCycle |
| Settings | getSettings, updateTimezone |

Use the server's derived progress and topic status. The UI can preview unsaved changes, with an explicit unsaved label. Do not persist learner records in browser storage. Local browser storage is limited to presentation preferences in 0.1.

## 13. Delivery sequence

1. Build the shell, tokens and responsive navigation.
2. Connect Overview and Roadmap to real read contracts.
3. Implement cycle creation, editing and explicit saving.
4. Add confirmation, skipping, completion, reopening and archiving.
5. Connect timezone settings and verify error and empty states.
6. Test keyboard navigation, narrow layouts, theme contrast and persistence after a server restart.

Version 0.2 can add Portfolio and Decision Log screens with real records. Version 0.3 can add assessment and competency views. Charts should include a textual summary, the date range and the number of observations.

## 14. Acceptance walkthrough

Starting with an empty database, open the roadmap, choose a topic, create a cycle, enter evidence, save, leave and resume. Confirm required stages, skip a non-applicable optional stage with a reason and complete the cycle. Verify the overview reflects the saved state after restart. Reopen the cycle and verify the completion count changes. Test a conflicting edit in another tab and confirm the unsaved draft remains available.
