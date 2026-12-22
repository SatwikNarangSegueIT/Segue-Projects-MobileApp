const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { transpile, ModuleKind, ScriptTarget } = require('typescript');
const { createWorkspaceFixture } = require('./workspace-fixture.cjs');

function loadSource(filename, modules = {}) {
  const exports = {};
  const source = readFileSync(join(__dirname, '..', 'src', filename), 'utf8');
  const code = transpile(source, {
    module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, esModuleInterop: true,
  });
  vm.runInNewContext(code, {
    exports, URLSearchParams, AbortController, Blob, setTimeout, clearTimeout, fetch,
    require: (name) => modules[name],
  });
  return exports;
}

const { createApi, apiPath } = loadSource('api.ts');

test('workspace links and native API paths are restricted to their expected origins', () => {
  const { origin, incomingPath, workspacePath, isPublicPage, externalWorkspaceLink } = loadSource('links.ts', {
    'expo-constants': {}, 'react-native-url-polyfill': require('whatwg-url-without-unicode'),
  });
  assert.equal(incomingPath('segueproject://invite/abcd?source=email'), '/invite/abcd?source=email');
  assert.equal(incomingPath(origin + '/projects/abc?taskId=123'), '/projects/abc?taskId=123');
  assert.equal(workspacePath('/projects/abc#detail'), '/projects/abc#detail');
  assert.equal(workspacePath('//example.com'), null);
  assert.equal(incomingPath('https://projects.segueit.com@example.com/invite/a'), null);
  assert(isPublicPage('/invite/abc?source=email'));
  assert(!isPublicPage('/projects/abc'));
  assert(externalWorkspaceLink('https://example.com/meeting'));
  assert(externalWorkspaceLink('mailto:help@example.com'));
  assert(externalWorkspaceLink('otpauth://totp/Segue'));
  assert(!externalWorkspaceLink('file:///private/example'));
  assert(!externalWorkspaceLink('javascript:alert(1)'));
  assert(!externalWorkspaceLink('https://user:password@example.com'));
  assert.equal(apiPath('/tasks', { mine: true, search: 'A+B / C', page: 2 }), '/api/tasks?mine=true&search=A%2BB+%2F+C&page=2');
  assert.throws(() => apiPath('//example.com'));
  assert.throws(() => apiPath('/../auth'));
});

test('native API client keeps the session, runs workflow mutations, and expires sign-out', async (t) => {
  const { server, state } = createWorkspaceFixture();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const cookies = new Map();
  const fetchWithTestCookies = async (url, options) => {
    assert.equal(options.credentials, 'include');
    const cookie = [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
    const response = await fetch(url, { ...options, headers: { ...options.headers, cookie } });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [key, value] = pair.split('=');
      if (line.includes('Max-Age=0')) cookies.delete(key);
      else cookies.set(key, value);
    }
    return response;
  };
  let expired = 0;
  const { request, publicRequest } = createApi(origin, () => { expired++; }, fetchWithTestCookies);

  const session = await publicRequest('/auth/login', 'POST', { email: 'tester@example.test', password: 'fixture-test-password' });
  assert.equal(session.status, 'ok');
  const [user, tasks] = await Promise.all([
    request('/auth/me'),
    request('/tasks', 'GET', undefined, { mine: true }),
    request('/dashboard'),
  ]);
  assert.equal(user.id, 'user-demo');
  assert.equal(tasks.mine, 'true');
  assert.equal(state.refreshes, 1);
  const task = await request('/tasks', 'POST', { projectId: 'demo', title: 'Native smoke task' });
  await request('/tasks/' + task.id, 'PATCH', { statusId: 'done' });
  await request('/projects/demo/favorite', 'PUT');
  await request('/time-entries', 'POST', { projectId: 'demo', isBillable: true, minutes: 30 });
  await request('/daily-goals/mine', 'PUT', { goals: [{ text: 'Verify mobile' }] });
  assert.equal(state.tasks[0].status.id, 'done');
  assert.equal(state.timeEntries[0].minutes, 30);
  assert.equal(state.goals.goals[0].text, 'Verify mobile');
  assert.equal(await publicRequest('/auth/logout', 'POST'), null);
  assert.equal((await fetch(origin + '/__fixture/verify')).status, 200);
  await assert.rejects(request('/auth/me'), (error) => error.status === 401);
  assert.equal(expired, 1);
});
