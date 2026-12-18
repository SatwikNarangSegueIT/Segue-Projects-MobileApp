# Device verification

Run the automated workspace bridge test with Playwright's Chromium or a locally installed Chromium:

```sh
npm ci
npx playwright-core install chromium
npm test
```

Set `SEGUE_CHROMIUM_PATH` to use an installed Chromium executable. The test uses a loopback-only test server. It covers links, sign-in, shared session refresh, the task and time mutations, daily goals, CSV export, and sign-out. Run **Native builds** with `device_smoke` enabled to also exercise the installed apps on simulators against that test workspace.

## Segue-Project deployment

Use a test deployment of Segue-Project and devices or simulators for both platforms. Prepare a root admin, a coordinator, a project leader, a member who does not lead the project, and a client viewer. Use distinct tenants and leave production data untouched.

1. Accept an invitation, sign in, enroll an authenticator, and save the recovery codes. Retry sign-in with both the authenticator and a recovery code. Confirm the app restores a remembered session, refreshes an expired access token, and returns to sign-in after logout or account reset.
2. As a member, find an active project, favorite it, open the grouped task list, create a task, change its status, and verify the change in the workspace and My Work. Add a subtask, dependency, custom value and comment with an image or mention. Verify cross-account notifications, image removal and deletion placeholders.
3. Move tasks between board columns and positions, reschedule from Calendar and Gantt, and refresh to check persistence. Exercise milestones, issues, workload, automations and team settings according to permission. Use a large data set to check pagination and empty states.
4. Log time from the native app, log against a task and an issue in the workspace, and approve and reject an entry as a different reviewer. Add and complete daily goals, save an end-of-day update, and review goal history as a coordinator.
5. Start a direct message, attach and remove an image, and confirm read state. Schedule internal and client meetings for a project and an organization. Confirm external meeting links open and that client visibility matches the web workspace.
6. Use People, Workload and Reports as a coordinator. Export a portfolio CSV through the native share sheet and verify its name and contents. Submit and resolve feedback, configure lookup statuses and manage invitations.
7. As root, create a test organization, invite its coordinator, enter that workspace, exit it, and verify user and project data stay associated with the active tenant. As a viewer, check that portfolio, overview, board, Gantt, permitted meetings and messages are accessible.
8. Test the on-screen back control, Android hardware back, system light/dark appearance, native text sizing, Safe Areas, file and photo pickers, connection loss and reconnect. Confirm registered invitation links arrive at the same workspace route from outside the app.
