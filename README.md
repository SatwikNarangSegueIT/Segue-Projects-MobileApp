# Segue Project Mobile

Android and iOS companion to [Segue-Project](https://github.com/segueit/Segue-Project), built with React Native, TypeScript, and Expo SDK 55. The app uses the existing tenant and permission model. Its default workspace is [projects.segueit.com](https://projects.segueit.com).

## Features

The app has native screens for common mobile tasks and opens the existing Segue workspace inside the app for detailed workflows. Both use the same account and session. The phone icon in the workspace header returns to the native screens.

The feature inventory below is based on Segue-Project commit `c549ef8e7bca004c42e29ffe29de7c49f74cc52d`. Features follow the role and project permissions of the signed-in user.

| Segue-Project feature | Mobile entry point |
| --- | --- |
| Sign-in, remember-me, required authenticator setup and verification, recovery codes, password reset instructions, invitation acceptance | Workspace sign-in, invitation link, Profile and security |
| Home, personal counts, recent projects, upcoming tasks and milestones, activity summaries | Native Home and full workspace dashboard |
| Portfolio, project search and favorites, status, owner, budget, timeline, color, archive and restore | Native Projects and project details, full portfolio for project management |
| Project overview, status and priority distribution, budget burn, team and milestones | Project → Overview |
| Main table, editable and collapsible groups, group summaries, quick task creation, task search and filters | Native grouped task list and creation, Project → Main table for editing and summaries |
| Tasks, subtasks, assignees, dependencies, estimates, dates, priority, progress, custom columns and time | Native task details and status changes, task details and updates for full editing |
| My Work, date buckets, task status, issues and personal calendar | Native My Work and Calendar and issues |
| Status columns, Kanban drag-and-drop and ordering | Project → Board |
| Gantt zoom, dependencies, date rescheduling and milestones | Project → Gantt |
| Global and project calendars, unscheduled tasks, meeting visibility and meeting links | More → Calendar and meetings, Project → Calendar |
| Direct messages, editing and deletion, images, unread status | More → Messages |
| Milestones, date tracking and task-based progress | Project → Milestones |
| Issues, status, severity, priority, assignment and due dates | Project → Issues and My Work |
| Time logging and billable flag, task and issue entries, approvals and daily charts | Native Timesheets for general time entries, Approvals and charts, Project → Timesheets |
| Daily goals checklist and end-of-day update, history, user and date filters | Native Daily goals, History and team goals, full platform workspace for root users |
| People, details, project roles, membership and project leadership | More → People, Project → Project settings |
| Workload, capacity and underlying tasks | Project → Workload |
| Custom text, number, choice, checkbox, date, link, tags and rating fields | Project → Main table and Project settings |
| Automation triggers, actions, recipes and enable/disable settings | Project → Automations |
| Reports, CSV share, portfolio health, time and issue trends | More → Reports and CSV export |
| Comments, mentions, attachments, attachment removal and deleted updates | Task details and updates or the issue details drawer |
| Activity and notification feed, read state, clearing and linked items | Project → Activity and native Notifications |
| Organization profile and branding, working time, workflows, users, invitations and access resets | More → Organization, Users and invitations, Workflow |
| Root platform console, organizations, coordinators, root admins and feedback inbox | More → Platform console |
| Submit feedback, including the character limit | Feedback action in the full workspace |
| Global search and appearance preferences | Full workspace search and Appearance |

The native interface follows the device light or dark appearance. The workspace retains its own style, accent, font and density preferences. Notification delivery is in-app, matching the source product.

## Development builds

Requires Node.js 22 or newer and npm. Android uses the Android SDK, Android Studio or an attached device, and JDK 17 or newer. For iOS, use macOS, Xcode 26.3 as configured in CI, and CocoaPods.

```sh
npm ci
npm run typecheck
npm run android
npm run ios
```

Expo generates `android/` and `ios/` from `app.config.js`. For a workspace other than production, copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_SEGUE_URL` to its HTTPS origin. The origin must serve the web UI and its proxied API under `/api`. Local debug builds can use `SEGUE_LOCAL_HTTP=1` with an HTTP origin. The Android Emulator reaches a host service at `10.0.2.2`, and the iOS Simulator can use `localhost`.

```sh
npm run bundle
```

The GitHub Actions workflow builds an internal Android test APK and an iOS Simulator app. Its `device_smoke` option builds both apps against a local test workspace and exercises sign-in, task creation and status, web navigation, and sign-out on simulators. The names of these artifacts contain `fixture` so they can be distinguished from builds targeting the Segue workspace.

The test workspace runs entirely on the CI runner. Mobile builds and fixture tests can run while the deployed database is unavailable. The mobile app connects to Segue's HTTP API, so a database migration can be handled by the backend while keeping the deployed API origin and contract.

Store builds require organization-owned signing credentials. The proposed app identifiers are `com.segueit.projects` for both platforms. The custom scheme works through paths such as `segueproject://invite/<token>`. To open existing HTTPS invitation links in the installed app, the workspace origin must serve the Apple App Site Association and Android Digital Asset Links files for the signing identity.

## Session and data

Sign-in and account recovery run in the workspace's WebView. Native screens make same-origin requests from that WebView and reuse its HTTP-only cookies, refresh tokens, and workspace selection. The app does not copy session cookies to JavaScript or a separate credential store. API permissions still apply to every native request. Sign out from **More** to end the current session on this device. Links outside the configured origin open through the device.

Read [verification.md](verification.md) for the role and workflow checks to use on devices.
