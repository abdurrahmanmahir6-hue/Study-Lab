# STUDY LAB

A local-first, desktop-first applied data science learning workspace.

## Run locally

Use Node.js 24 (verified on Windows x64 with 24.22.2) and npm. From the project root

```powershell
npm ci
npm run db:setup
npm run dev
```

Open http://localhost:3000. For a production build, run `npm run build` followed by `npm run start`.

The v0.1 workspace connects roadmap, topic, cycle, overview and settings screens to the local backend. Setup warns when approved roadmap content is unavailable.

## Using the workspace

Open Roadmap to browse phases and topics. Open a topic and select Start cycle, or use Cycles → New cycle. Choose a primary topic, configure optional stages and create the cycle. In the workspace, save edits explicitly before confirming stages or skipping optional ones. Complete the cycle after every stage has a disposition. Completed cycles can be reopened and archived cycles are read-only.

The roadmap is reference content loaded during setup. Until the approved dataset is supplied, the roadmap is empty and cycle creation requires a topic. See Database setup below.

## Backend entry points

Server Components can call the functions in `lib/server/services` directly. Read results and mutation results use the shared `Result<T>` envelope in `lib/contracts/result.ts`. Import shared types from `lib/contracts` in client code.

- `roadmap-service` provides `getRoadmap` and `getTopic`.
- `cycle-service` provides `getCycle`, `listCycles`, `createCycle`, `saveCycle`, `confirmStage`, `skipStage`, `completeCycle`, `reopenCycle` and `archiveCycle`.
- `dashboard-service` provides `getDashboard` with a week or month period.
- `settings-service` provides `getSettings` and `updateTimezone`.
- Server Actions in `app/actions` call mutation services and revalidate affected views.

Cycle mutations after creation require the latest `expectedRevision`. On a conflict, retain the local draft and reload the stored version before retrying. Stage completion requires explicit confirmation and saved evidence. Archived cycles are read-only.

## Database setup

Run `npm run db:setup` from the project root. It applies pending migrations and initializes the singleton settings row without replacing existing records. `npm run db:migrate` applies migrations only. Neither command runs during page rendering.

The design documents do not supply the complete seven-phase topic dataset. Once approved, place it in `content/statistics/approved.json` with `phases` and `topics` arrays matching the `NewPhase` and `NewTopic` types in `lib/server/db/schema.ts`. Supply stable UUIDs and phase links. Setup validates the dataset and inserts missing IDs without overwriting existing rows. No production topic content is fabricated.

The CLI uses the environment of the terminal. Set `STUDY_LAB_DATA_DIR` there before setup if using a custom location. Next.js also reads `.env.local` for the app.

## Local data

The default database location is `data/study-lab.sqlite3` under the project root. Set `STUDY_LAB_DATA_DIR` to use another directory outside `public/`. Relative paths resolve from the process working directory.

```powershell
$env:STUDY_LAB_DATA_DIR = "D:\study-lab-data"
```

The same variable can be set in `.env.local` for the Next.js server. Keep this directory private and back it up when it contains learner data. Database files and sidecars are excluded from Git. The connection opens only when first used, enables SQLite foreign keys, and is reused within the Node process.

Cache Components is enabled. Place request-time database reads behind Suspense and call Next.js `connection()` before querying. Keep database imports on the server.

## Interface

The sidebar provides Overview, Roadmap, Cycles and Settings. On smaller screens it becomes a labeled menu. System, Light and Dark themes are saved in browser storage as presentation preferences and applied before the first paint. Fonts use local system stacks.

Browser extensions can add attributes such as `bis_*` or `__processed_*` before React hydrates. Next.js documents this as a possible cause of hydration warnings. To distinguish extension changes from application errors, open the same page in a clean browser profile. The application keeps hydration checks enabled.

To check the three warnings in `error.md`, start the app with `npm run dev -- --hostname 127.0.0.1`, then open `http://127.0.0.1:3000` in a Chrome Guest window. Visit Overview and Settings and switch the theme. If warnings remain, compare their attribute differences with the served HTML and investigate any differences in app-rendered content.

## Verification

```powershell
npm run lint
npm test
npx tsc --noEmit
npm run build
```
