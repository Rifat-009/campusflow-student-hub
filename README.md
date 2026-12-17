# CampusFlow — The Complete Student Life Management Hub

**Tagline:** *Your Entire Student Life, Organized in One Place.*

CampusFlow is a local-first, responsive student productivity web application designed for university and college students. Manage courses, weekly schedules, assignments, attendance targets, CGPA calculations, Pomodoro focus sessions, Markdown study notes, analytics, and academic literature discovery in one unified workspace—without accounts, subscriptions, or private servers.

---

## Key Features

- **Personalized Overview Dashboard:** Daily class schedule, upcoming deadlines with countdowns, intelligent Daily Priorities with explicit rationale, CGPA & study activity charts, attendance overview, and weekly productivity summaries derived strictly from your saved records.
- **Course Management:** Create, edit, search, and filter courses with credit hours, color tags, instructor details, grading scales, weekly class schedules, and dedicated Course Detail workspaces.
- **Smart Academic Planner:** Day, Week, Month, and Agenda calendar views supporting classes, assignments, exams, study blocks, and personal events with drag-and-drop rescheduling (`@dnd-kit`), duplicate-free recurring schedule syncing, category filtering, and `.ics` calendar export.
- **Assignment & Task Manager:** List, Kanban (drag-and-drop across To Do / In Progress / Submitted / Completed), and Calendar views with priorities, overdue detection, course filters, resource links, and deletion confirmations.
- **Attendance Tracker & Risk Simulator:** Log Present, Absent, or Excused sessions with configurable excused-class policy (`exclude`, `count as present`, or `count as absent`), course-wise targets, trend charts, and a Risk Simulator calculating exact recovery classes needed and maximum safe future absences.
- **CGPA & Grade Management:** Semester-by-semester GPA and Cumulative CGPA, configurable university grading scales (US 4.0, US 4.33, 10-Point CGPA, UK Honours), customizable grade boundaries, retake rules, and an interactive Grade Improvement Simulator.
- **Focus Room & Pomodoro Timer:** Timestamp-accurate Pomodoro, Short Break, Long Break, Custom Timer, and Stopwatch modes resilient to browser tab throttling, plus course tagging, daily goals, and a distraction-free focus view.
- **My Notes & Knowledge Library:** Markdown editor with autosave, safe React-rendered preview, favorites, tags, course linking, and `.md` / `.txt` export.
- **Student Analytics:** Eight interactive Apache ECharts visualizations, date range and course filters, a transparent configurable Semester Health Indicator, and factual data-driven insights.
- **Learning Resource Explorer:** Live search across **Open Library**, **OpenAlex**, and **Crossref** with debounced queries, pagination, response caching, open-access indicators, retryable error states, and a local Saved Library.
- **JSON Backup & Restore:** Full export and schema-validated import with conflict-resolution preview and atomic IndexedDB transactions.

---

## Technology Stack

- **Framework:** React 19, TypeScript, Vite
- **Styling & UI:** Tailwind CSS v4, Radix UI primitives, Lucide React icons
- **Routing:** React Router (`HashRouter` for static & GitHub Pages subpath compatibility)
- **Persistence:** Dexie.js + IndexedDB (12 normalized object stores)
- **Validation & Forms:** React Hook Form + Zod
- **Charts & Drag-and-Drop:** Apache ECharts, `@dnd-kit/core`, `date-fns`
- **Testing:** Vitest, React Testing Library, `fake-indexeddb`, `jsdom`

---

## Local Installation & Commands

```bash
# 1. Install dependencies
npm install

# 2. Start local development server (http://localhost:3000)
npm run dev

# 3. Type-check with TypeScript
npm run lint

# 4. Run automated unit & integration tests
npm test

# 5. Build for production
npm run build

# 6. Build specifically for GitHub Pages subpath (/campusflow-student-hub/)
npm run build:gh-pages
```

---

## Public APIs & Attribution

CampusFlow's **Explore** page integrates three open bibliographic metadata APIs directly from the browser (no private API keys required):

1. **Open Library Search API** (`https://openlibrary.org/search.json`) — Book metadata, authors, subjects, and cover images.
2. **OpenAlex Works API** (`https://api.openalex.org/works`) — Scholarly works, publication years, DOIs, journal sources, and open-access status.
3. **Crossref Works API** (`https://api.crossref.org/works`) — Publication metadata, publishers, and DOI links.

*Note:* These APIs provide bibliographic metadata and source links for discovery; they do not guarantee full-text downloads. Core CampusFlow academic planning, attendance, grades, notes, and focus features operate completely offline without external APIs.

---

## Data Storage & Privacy

- All personal student records are stored locally in your browser's **IndexedDB** (`CampusFlowDB`).
- No login, email, telemetry, or private backend database is used.
- You can export a full JSON backup or erase all local data anytime in **Settings**. Maintaining periodic backups is the user's responsibility.

---

## GitHub Pages Deployment

The repository is configured for static deployment under the repository name `campusflow-student-hub`:

1. Ensure the GitHub repository is named `campusflow-student-hub` (or adjust `VITE_BASE_PATH` in `.github/workflows/deploy.yml` to `/` for user-site / custom domains).
2. In your GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main` (or trigger **Deploy CampusFlow to GitHub Pages** manually via **Actions → Run workflow**).
4. The workflow automatically runs `npm run lint`, `npm test`, `npm run build` with `VITE_BASE_PATH=/campusflow-student-hub/`, and publishes `./dist` to GitHub Pages.
5. `HashRouter` ensures direct route navigation and page refreshes work reliably on GitHub Pages without 404 errors.
