# EduERP Release Centre

Release management for EduERP (Edujobs Academy): two-week sprints, go-live checks, a management dashboard and staff feature ratings.

| Path | What it is |
|---|---|
| `index.html` | Landing page with links to everything |
| `dashboard/index.html` | Release Dashboard for management: timeline, releases and go-live checks, features per release and module, open issues, team ratings |
| `rate/index.html` | Staff feature-rating page (no Claude login needed) |
| `apps-script/Code.gs` | Google Apps Script API that connects both pages to the tracker sheet |
| `templates/release-notes-email.html` | Release notes email template, one per version |
| `CHANGELOG.md` | Version history |

The **EduERP Development Master Tracker** (Google Sheet, tabs Releases, Release Items, Feature Ratings, Release Dashboard) is the source of truth. This repository holds the pages and code, not the data.

## Release model
- Sprint = 2 weeks from Monday. Code freeze: Wednesday of week 2. QA (Narender) Thursday, UAT and approval Friday, release the Monday after.
- One minor version per sprint (v3.2.0, v3.3.0 ...), patches for urgent fixes (v3.2.1), majors (v4.0.0) by phase.
- A release goes live only when every check is ticked on its Releases row: Dev complete, QA passed, UAT signed off, Approved by, Release notes sent, Training ready.
- Every Friday at 09:58 IST a check-in email goes to Ajeesh; he sends the weekly update to the Claude release agent, which updates the tracker, this changelog and the release notes.

## Connecting the pages to live data (one time)
1. script.google.com > New project (signed in as the tracker owner). Paste `apps-script/Code.gs`.
2. Project Settings > Script properties: add `TEAM_CODE` (the code staff enter on the rating page).
3. Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone. Copy the `/exec` URL.
4. Paste the URL into `const API_URL = "";` in `dashboard/index.html` and `rate/index.html`, and commit.
Status: deployed on 18 Dec 2026 from ajeesh.edujobs@gmail.com (Apps Script project "EduERP Release API"); both pages use the live API.
