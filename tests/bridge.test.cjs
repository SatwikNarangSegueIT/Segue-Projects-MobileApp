const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { chromium } = require('playwright-core');
const { transpile, ModuleKind, ScriptTarget } = require('typescript');
const { createWorkspaceFixture } = require('./workspace-fixture.cjs');

function loadSource(filename, modules = {}) {
  const exports = {};
  const source = readFileSync(join(__dirname, '..', 'src', filename), 'utf8');
  const code = transpile(source, {
    module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, esModuleInterop: true,
  });
  vm.runInNewContext(code, { exports, URLSearchParams, require: (name) => modules[name] });
  return exports;
}

const { bootstrapScript, apiPath } = loadSource('bridge.ts');

test('workspace URLs and API paths stay on the intended origin', () => {
  const { origin, incomingPath, workspacePath, isPublicPage } = loadSource('links.ts', {
    'expo-constants': {}, 'react-native-url-polyfill': require('whatwg-url-without-unicode'),
  });
  assert.equal(incomingPath('segueproject://invite/abcd?source=email'), '/invite/abcd?source=email');
  assert.equal(incomingPath(origin + '/projects/abc?taskId=123'), '/projects/abc?taskId=123');
  assert.equal(workspacePath('/projects/abc#detail'), '/projects/abc#detail');
  assert.equal(workspacePath('//example.com'), null);
  assert.equal(incomingPath('https://projects.segueit.com@example.com/invite/a'), null);
  assert.equal(incomingPath('segueproject://user@invite/abc'), null);
  assert(isPublicPage('/forgot-password'));
  assert(isPublicPage('/invite/abc?source=email'));
  assert(!isPublicPage('/projects/abc'));
  assert.equal(apiPath('/tasks', { mine: true, search: 'A+B / C', page: 2 }), '/api/tasks?mine=true&search=A%2BB+%2F+C&page=2');
  assert.throws(() => apiPath('//example.com'));
  assert.throws(() => apiPath('/../auth'));
});

test('WebView bridge signs in, shares refresh, saves work, exports CSV, and signs out', async (t) => {
  const { server, state } = createWorkspaceFixture();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.SEGUE_CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(origin);
  await page.getByRole('button', { name: 'Sign in to test workspace' }).click();
  await page.waitForURL(origin + '/home');
  await page.evaluate(() => {
    window.received = [];
    window.ReactNativeWebView = { postMessage: (message) => window.received.push(JSON.parse(message)) };
  });
  await page.evaluate(bootstrapScript(origin, 'smoke'));

  const webRefresh = await page.evaluate(async () => {
    const [, , , refresh] = await Promise.all([
      window.__segueMobileRequest('me', '/api/auth/me', 'GET'),
      window.__segueMobileRequest('tasks', '/api/tasks?mine=true', 'GET'),
      window.__segueMobileRequest('dash', '/api/dashboard', 'GET'),
      fetch(new Request('/api/auth/refresh', { method: 'POST' })).then((response) => response.json()),
    ]);
    return refresh;
  });
  assert.deepEqual(webRefresh, { success: true });
  assert.equal(state.refreshes, 1);
  assert.equal(await page.evaluate(() => document.cookie), '');
  const api = await page.evaluate(() => window.received.filter((entry) => entry.type === 'response'));
  assert.equal(api.length, 3);
  assert(api.every((entry) => entry.status === 200 && entry.channel === 'smoke'));
  assert.equal(api.find((entry) => entry.id === 'tasks').data.mine, 'true');

  await page.evaluate(async () => {
    history.pushState({}, '', '/projects/demo/board');
    await window.__segueMobileRequest('create', '/api/tasks', 'POST', { projectId: 'demo', title: 'Smoke test task' });
    await window.__segueMobileRequest('status', '/api/tasks/task-1', 'PATCH', { statusId: 'done' });
    await window.__segueMobileRequest('favorite', '/api/projects/demo/favorite', 'PUT');
    await window.__segueMobileRequest('time', '/api/time-entries', 'POST', { projectId: 'demo', isBillable: true, minutes: 30 });
    await window.__segueMobileRequest('goals', '/api/daily-goals/mine', 'PUT', { goals: [{ text: 'Verify mobile' }] });
    const blob = URL.createObjectURL(new Blob(['name,health\nRoadmap,On track'], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: blob, download: 'portfolio.csv' });
    link.click();
    URL.revokeObjectURL(blob);
    await window.__segueMobileRequest('signout', '/api/auth/logout', 'POST');
    await window.__segueMobileRequest('after-signout', '/api/auth/me', 'GET');
  });
  await page.waitForFunction(() => window.received.some((entry) => entry.type === 'download'));
  const events = await page.evaluate(() => window.received);
  assert.equal(state.tasks[0].title, 'Smoke test task');
  assert.equal(state.tasks[0].status.id, 'done');
  assert.equal(state.timeEntries[0].minutes, 30);
  assert.equal(state.goals.goals[0].text, 'Verify mobile');
  assert(events.some((entry) => entry.type === 'route' && entry.href === origin + '/projects/demo/board'));
  assert(events.some((entry) => entry.id === 'favorite' && entry.status === 204));
  assert(events.some((entry) => entry.id === 'signout' && entry.status === 204));
  assert(events.some((entry) => entry.id === 'after-signout' && entry.status === 401));
  const download = events.find((entry) => entry.type === 'download');
  assert.equal(download.name, 'portfolio.csv');
  assert.equal(Buffer.from(download.data.split(',')[1], 'base64').toString(), 'name,health\nRoadmap,On track');
});
