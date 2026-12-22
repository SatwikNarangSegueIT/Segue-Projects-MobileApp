const url = new URL(process.env.EXPO_PUBLIC_SEGUE_URL || 'https://projects.segueit.com');
const localHttp = url.protocol === 'http:';
const owner = process.env.EXPO_OWNER?.trim();
const projectId = process.env.EAS_PROJECT_ID?.trim();
if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (url.protocol !== 'https:' && !(localHttp && process.env.SEGUE_LOCAL_HTTP === '1'))) {
  throw new Error('EXPO_PUBLIC_SEGUE_URL must be a Segue Project HTTPS origin. Use SEGUE_LOCAL_HTTP=1 for a local debug build.');
}

export default {
  name: 'Segue Project',
  slug: 'segue-project-mobile',
  ...(owner ? { owner } : {}),
  version: '1.0.0',
  platforms: ['android', 'ios'],
  scheme: 'segueproject',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'com.segueit.projects',
    supportsTablet: true,
    ...(localHttp
      ? { infoPlist: { NSAppTransportSecurity: { NSAllowsArbitraryLoadsInWebContent: true } } }
      : { associatedDomains: [`applinks:${url.hostname}`] }),
  },
  android: {
    package: 'com.segueit.projects',
    adaptiveIcon: { foregroundImage: './assets/adaptive.png', backgroundColor: '#102b48' },
    ...(localHttp ? {} : {
      intentFilters: [{
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: url.hostname, pathPrefix: '/' }],
        category: ['BROWSABLE', 'DEFAULT'],
      }],
    }),
  },
  plugins: [
    ['expo-image-picker', { photosPermission: 'Segue Project uses your photo library for profile photos and attachments.', cameraPermission: false, microphonePermission: false }],
    ...(localHttp ? [['expo-build-properties', { android: { usesCleartextTraffic: true } }]] : []),
  ],
  extra: { segueOrigin: url.origin, ...(projectId ? { eas: { projectId } } : {}) },
};
