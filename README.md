# CampusFlow — The Complete Student Life Management Hub

> **Your Entire Student Life, Organized in One Place.**

[![License: MIT](https://img.shields.io/badge/License-MIT-4f46e5.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-0ea5e9.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178c6.svg)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff.svg)](https://vitejs.dev/)
[![IndexedDB](https://img.shields.io/badge/Storage-IndexedDB%20(Dexie)-10b981.svg)](https://dexie.org/)
[![GitHub Pages Ready](https://img.shields.io/badge/Deploy-GitHub%20Pages-22c55e.svg)](./.github/workflows/deploy.yml)

**CampusFlow** is a local-first, privacy-respecting student productivity suite built for university and college students. It unifies academic scheduling, course management, assignment workflows, attendance risk forecasting, CGPA calculations, Pomodoro focus tracking, Markdown study notes, visual analytics, and scholarly literature discovery in a single responsive workspace—without accounts, paywalls, tracking, or private backend servers.

---

## Table of Contents

- [Core Modules & Features](#core-modules--features)
- [Technology Stack](#technology-stack)
- [Project Architecture](#project-architecture)
- [Getting Started](#getting-started)
- [Public APIs & Offline Behavior](#public-apis--offline-behavior)
- [Data Ownership, Privacy & Backups](#data-ownership-privacy--backups)
- [Testing & Verification](#testing--verification)
- [GitHub Pages Deployment](#github-pages-deployment)
- [Author & Contributions](#author--contributions)
- [License](#license)

---

## Core Modules & Features

| Module | Capabilities |
| :--- | :--- |
| **Overview Dashboard** | Personalized greeting, today's chronological class & event timeline, upcoming deadline countdowns, explainable **Daily Priorities**, CGPA progression, weekly study hours, and course attendance summary. |
| **Courses & Course Detail** | Full CRUD for courses with credit hours, color tags, instructor metadata, weekly class slots, per-course grading scale overrides, and dedicated detail workspaces (`/courses/:courseId`). |
| **Smart Academic Planner** | **Day, Week, Month, and Agenda** views uniting class schedules, assignments, exams, study blocks, and personal events with drag-and-drop rescheduling (`@dnd-kit`), recurring class sync, category filters, and `.ics` calendar export. |
| **Tasks & Kanban** | **List, Drag-and-Drop Kanban** (`To Do`, `In Progress`, `Submitted`, `Completed`), and **Calendar** views with priority badges, overdue detection, course filtering, validated resource links, and confirmation dialogs. |
| **Attendance & Risk Simulator** | Track `Present`, `Absent`, and `Excused` sessions with configurable excused-class policies (`exclude`, `count as present`, or `count as absent`), trend charts, and a live **Risk Simulator** computing exact recovery classes needed and safe future skips. |
| **Grades & CGPA Engine** | Semester-by-semester GPA and Cumulative CGPA across configurable scales (`US 4.0`, `US 4.33`, `10-Point CGPA`, `UK Honours`), customizable grade boundaries, retake rules, and an interactive **Grade Improvement Simulator**. |
| **Focus Room** | Timestamp-accurate Pomodoro, Short Break, Long Break, Custom Timer, and Stopwatch modes resilient to browser tab throttling, paired with course tagging, daily study goals, and distraction-free fullscreen mode. |
| **My Notes** | Autosaving Markdown editor with a pure-React XSS-safe preview renderer, favorites, tag/course filtering, and `.md` / `.txt` export. |
| **Student Analytics** | Eight interactive Apache ECharts visualizations, timeframe and course filters, a transparent configurable **Semester Health Score**, and factual insights generated solely from recorded data. |
| **Explore (Academic Discovery)** | Live debounced search across **Open Library**, **OpenAlex**, and **Crossref** with pagination, open-access badges, in-memory response caching, retryable error states, and a local Saved Library. |
| **Settings & Backup/Restore** | Light/Dark/System themes, notification preferences (with optional Web Notifications API support), schema-validated **JSON Export & Import** with conflict preview, and atomic IndexedDB transactions. |

---

## Technology Stack

- **UI & Framework:** React 19, TypeScript, Vite 8, Tailwind CSS v4
- **Components & Icons:** Radix UI primitives (`Dialog`, `DropdownMenu`, `Select`, `Switch`, `Tabs`, `Tooltip`, `Checkbox`), Lucide React
- **Routing:** React Router v7 (`HashRouter` for zero-config static & subpath hosting)
- **Persistence:** Dexie.js over browser **IndexedDB** (`CampusFlowDB`, 12 normalized object stores)
- **Forms & Validation:** React Hook Form + Zod v4
- **Charts & Interactions:** Apache ECharts v6 (modular tree-shaken `echarts/core`), `@dnd-kit/core`, `date-fns`
- **Automated Testing:** Vitest, React Testing Library, `@testing-library/user-event`, `fake-indexeddb`, `jsdom`

---

## Project Architecture

```text
campusflow-student-hub/
├── .github/workflows/
│   └── deploy.yml                  # CI lint + test + dynamic GitHub Pages deploy
├── public/
│   ├── .nojekyll                   # Bypass Jekyll processing on GitHub Pages
│   └── favicon.svg                 # CampusFlow vector app icon
├── src/
│   ├── components/
│   │   ├── common/                 # AppShell, BrandLogo, EChartBox, Modal, StateViews, ToastProvider
│   │   ├── courses/                # CourseFormModal with weekly schedule slots
│   │   └── dashboard/              # OnboardingModal
│   ├── hooks/                      # useCampusData (live IndexedDB queries), useTheme
│   ├── pages/                      # Overview, Courses, CourseDetail, Planner, Tasks, Attendance,
│   │                               # Grades, Focus, Notes, Analytics, Explore, Settings
│   ├── repositories/               # db.ts (Dexie schema) & campusflowRepository.ts
│   ├── schemas/                    # Zod schemas for all domain forms & JSON backups
│   ├── services/
│   │   ├── api/                    # Open Library, OpenAlex, Crossref clients + caching
│   │   ├── backup/                 # JSON backup export, validation & conflict-safe restore
│   │   ├── calculations/           # GPA, attendance simulator, analytics & ICS export
│   │   └── notifications/          # In-app & browser alert derivation
│   ├── types/                      # Shared TypeScript domain interfaces
│   ├── utils/                      # Classname & formatting helpers
│   ├── App.tsx                     # Router, theme sync, notification bridge & lazy routes
│   ├── index.css                   # Tailwind v4 theme tokens & typography
│   └── main.tsx                    # React application entry point
├── tests/                          # Unit, persistence, API & end-to-end UI flow tests
├── index.html                      # Entry HTML with pre-paint theme script & metadata
├── LICENSE                         # MIT License
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20` (CI uses Node `22`)
- **npm** `>= 10`

### Local Development

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/campusflow-student-hub.git
cd campusflow-student-hub

# 2. Install dependencies
npm install

# 3. Start the development server at http://localhost:3000
npm run dev
```

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts Vite dev server on port `3000`. |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`). |
| `npm test` | Executes all unit, IndexedDB persistence, API, and UI workflow tests via Vitest. |
| `npm run test:watch` | Runs Vitest in interactive watch mode. |
| `npm run build` | Builds production bundle into `./dist`. |
| `npm run build:gh-pages` | Builds production bundle configured for `/campusflow-student-hub/`. |
| `npm run preview` | Previews the production build locally. |

---

## Public APIs & Offline Behavior

CampusFlow's **Explore** module connects directly from the browser to three open scholarly metadata APIs—requiring **zero private API keys**:

1. **Open Library Search API** (`https://openlibrary.org/search.json`) — Book titles, authors, subjects, and cover thumbnails.
2. **OpenAlex Works API** (`https://api.openalex.org/works`) — Research articles, publication years, DOIs, venues, and open-access links.
3. **Crossref Works API** (`https://api.crossref.org/works`) — DOI records, publishers, and bibliographic metadata.

> All core CampusFlow modules (Dashboard, Courses, Planner, Tasks, Attendance, Grades, Focus Room, Notes, Analytics, and Settings) run **100% offline** using local IndexedDB. When offline or if an external API fails, Explore displays a clear error state with retry controls and never fabricates fallback search results.

---

## Data Ownership, Privacy & Backups

- **100% Local Persistence:** All academic records are stored in your browser's **IndexedDB** (`CampusFlowDB`).
- **Zero Telemetry:** No analytics trackers, third-party auth walls, or remote user databases exist.
- **Portable Backups:** Navigate to **Settings → Data Backup & Restore** to export a complete JSON snapshot or restore/merge a backup after inspecting a conflict summary.

---

## Testing & Verification

Automated tests cover critical calculation engines, IndexedDB persistence, backup import/export integrity, public API error/retry handling, and end-to-end UI flows using Vitest, React Testing Library, and `fake-indexeddb`:

```bash
npm run lint
npm test
```

---

## GitHub Pages Deployment

CampusFlow is pre-configured for zero-friction static hosting on **GitHub Pages**:

1. Push this repository to GitHub (default branch `main`).
2. In your repository on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` (or manual run from **Actions → Deploy CampusFlow to GitHub Pages**) automatically:
   - Installs dependencies (`npm ci`)
   - Type-checks (`npm run lint`)
   - Runs tests (`npm test`)
   - Computes `VITE_BASE_PATH` automatically (`/` for `<username>.github.io` user sites, or `/<repo-name>/` for project sites)
   - Builds `./dist` (including `favicon.svg` and `.nojekyll`) and deploys via `actions/deploy-pages@v4`.
4. `HashRouter` guarantees that deep links and browser refreshes work cleanly on GitHub Pages without server-side rewrite rules.

---

## Author & Contributions

Designed, engineered, and maintained by **Arafatullah Rifat** (`arafatullahrifat09@gmail.com`).

Contributions, bug reports, and feature suggestions are welcome:

1. Fork the repository and create a feature branch (`git checkout -b feat/your-improvement`).
2. Ensure `npm run lint`, `npm test`, and `npm run build` pass without errors.
3. Open a Pull Request describing your changes clearly.

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for full details.
