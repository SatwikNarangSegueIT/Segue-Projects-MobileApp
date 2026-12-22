import Constants from 'expo-constants';
import { URL } from 'react-native-url-polyfill';

export const origin: string = Constants.expoConfig?.extra?.segueOrigin ?? 'https://projects.segueit.com';

export function workspacePath(input: string): string | null {
  try {
    const target = new URL(input, origin);
    return target.origin === origin && !target.username && !target.password
      ? target.pathname + target.search + target.hash
      : null;
  } catch {
    return null;
  }
}

export function incomingPath(input: string): string | null {
  const valid = workspacePath(input);
  if (valid) return valid;
  try {
    const target = new URL(input);
    if (target.protocol !== 'segueproject:' || target.username || target.password || target.port) return null;
    if (!target.hostname || !target.pathname.startsWith('/')) return null;
    return workspacePath('/' + target.hostname + target.pathname + target.search + target.hash);
  } catch {
    return null;
  }
}

export function externalWorkspaceLink(input: string): boolean {
  try {
    const target = new URL(input);
    if (target.username || target.password) return false;
    return target.protocol === 'https:' || target.protocol === 'mailto:' || target.protocol === 'tel:' ||
      (target.protocol === 'otpauth:' && target.hostname === 'totp');
  } catch {
    return false;
  }
}

export const projectPath = (id: string, section = '') =>
  `/projects/${encodeURIComponent(id)}${section ? '/' + section : ''}`;

export const isPublicPage = (path: string) => /^\/(?:login|forgot-password|invite)(?:[/?#]|$)/.test(path);
