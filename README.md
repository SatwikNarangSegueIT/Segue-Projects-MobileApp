# Segue Project Mobile

A React Native and Expo app for Android and iOS. It uses the existing [Segue Project API](https://projects.segueit.com), including account sessions, permissions, and project data.

## Mobile screens

| Area | Native workflows |
| --- | --- |
| Accounts | Sign in, remember session, set up or verify two-factor authentication, use recovery codes, accept invitations, manage profile and password |
| Projects | Portfolio, search, favorites, settings, project membership, task groups, milestones and custom fields |
| Tasks and issues | Create and edit work items, assignments, priorities, dates, subtasks, dependencies, comments, photo attachments and activity |
| Planning | Kanban columns and card moves, Gantt timeline, calendar, meetings, workload and project automations |
| Team | Messages, daily goals and history, people, notifications, feedback and global search |
| Time and reporting | Personal time entry, approval and rejection, project workload, portfolio CSV and issue trends |
| Administration | Organization settings, workflow options, users, invitations and the root platform console |

Features follow the permissions of the active user and organization. Native lists, forms and controls are laid out for touch and can present the same data differently from the desktop website.

## Development

Use Node.js 22 or newer and npm. For Android use JDK 17 and the Android SDK. For iOS use macOS, Xcode 26.3 and CocoaPods.

```sh
npm ci
npm run typecheck
npm test
npm run android
npm run ios
```

Expo generates both native projects from `app.config.js`. To use another Segue deployment, set `EXPO_PUBLIC_SEGUE_URL` to its HTTPS origin. The app calls the deployed `/api` endpoint directly. Sign-in uses the existing HTTP-only cookie session with native networking. Organization selection for a platform administrator uses the same session cookie mechanism.

The production database runs behind the API. A change of database provider can be handled server-side if the API origin and contract remain compatible.

## Test and distribution

**Native builds** on GitHub Actions builds an Android test APK and an iOS Simulator app. Its `device_smoke` option builds with a loopback test API and exercises native sign-in, session refresh, task creation, status changes, task details and sign-out. Those artifacts have `fixture` in the name. Fixture tests and native compilation can run independently of the deployed database.

For local fixture work, run `node tests/workspace-fixture.cjs`, set `SEGUE_LOCAL_HTTP=1`, and set `EXPO_PUBLIC_SEGUE_URL` to `http://10.0.2.2:8123` for the Android emulator or `http://127.0.0.1:8123` for the iOS Simulator. The test credentials are `tester@example.test` and `fixture-test-password`.

Store distribution requires release signing. App identifiers default to `com.segueit.projects`. The custom link scheme is `segueproject://`. Existing HTTPS invitation links require the website's Apple App Site Association and Android Digital Asset Links files for the deployed signing identities.

[Device verification checklist](verification.md)
