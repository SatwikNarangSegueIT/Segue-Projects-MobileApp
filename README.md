# Segue Project Mobile

An Android and iOS Expo app that opens the [Segue Projects website](https://projects.segueit.com) in a native WebView. The website supplies each page, its responsive layout, sign-in, organization branding, and feature permissions.

## Development

Use Node.js 22 or newer and npm. For Android use JDK 17 and the Android SDK. For iOS use macOS, Xcode 26.3 and CocoaPods.

For Expo Go, run `npm start -- --go` and scan the QR code from a phone on the same network.

```sh
npm ci
npm run typecheck
npm test
npm run android
npm run ios
```

Expo generates both native projects from `app.config.js`. To use another Segue deployment, set `EXPO_PUBLIC_SEGUE_URL` to its HTTPS origin. The WebView maintains the website's cookie session. External links open in the system browser or their registered app. A sign-in provider that requires a system browser can require separate mobile integration.

The production database runs behind the API. A change of database provider can be handled server-side if the API origin and contract remain compatible.

## Test and distribution

**Native builds** on GitHub Actions builds an Android test APK and an iOS Simulator app. Its `device_smoke` option builds with a loopback test website and exercises rendering, cookie-backed sign-in, project navigation and sign-out. Those artifacts have `fixture` in the name. Fixture tests and native compilation can run independently of the deployed database.

For local fixture work, run `node tests/workspace-fixture.cjs`, set `SEGUE_LOCAL_HTTP=1`, and set `EXPO_PUBLIC_SEGUE_URL` to `http://10.0.2.2:8123` for the Android emulator or `http://127.0.0.1:8123` for the iOS Simulator. Select **Sign in to test workspace** to start a local browser session.

Store distribution requires release signing. App identifiers default to `com.segueit.projects`. The custom link scheme is `segueproject://`. Existing HTTPS invitation links require the website's Apple App Site Association and Android Digital Asset Links files for the deployed signing identities.

[Device verification checklist](verification.md)
