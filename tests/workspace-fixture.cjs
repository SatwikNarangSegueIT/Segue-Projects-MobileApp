const { createServer } = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');

const statuses = [
  { id: 'todo', name: 'To do', color: '#294fa3', type: 'TASK_STATUS', category: 'OPEN' },
  { id: 'done', name: 'Done', color: '#2c7457', type: 'TASK_STATUS', category: 'CLOSED' },
];
const priority = { id: 'normal', name: 'Normal', color: '#44566d', type: 'PRIORITY' };
const projectRef = { id: 'demo', key: 'DEMO', name: 'Mobile demo project', color: '#294fa3' };
const sampleUser = {
  id: 'user-demo', firstName: 'Mobile', lastName: 'Tester', email: 'tester@example.test',
  role: 'PROJECT_COORDINATOR',
  organization: { id: 'org-demo', name: 'Mobile test workspace', timezone: 'UTC', weekStartsOn: 1 },
  permissions: ['projects:create', 'reports:view'],
};

const pageOf = (data) => ({ data, meta: { page: 1, totalPages: 1, total: data.length } });
const cookie = (name, value) => name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax';
const expiredCookie = (name) => cookie(name, '') + '; Max-Age=0';

function json(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(data === undefined ? undefined : JSON.stringify(data));
}

function html(res, content) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Segue test workspace</title></head><body>' + content + '</body></html>');
}

function redirect(res, destination, cookies) {
  const headers = { Location: destination };
  if (cookies) headers['Set-Cookie'] = cookies;
  res.writeHead(303, headers);
  res.end();
}

async function bodyOf(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

function createWorkspaceFixture() {
  const state = { tasks: [], favorites: false, refreshes: 0, goals: null, timeEntries: [], signedOut: false };
  const web = { visitedBoard: false, signedOut: false };
  const today = new Date().toISOString().slice(0, 10);
  const project = () => ({
    ...projectRef, description: null, status: { name: 'Active' }, endDate: null, isArchived: false,
    isFavorite: state.favorites, access: { canManage: true, canEdit: true },
    stats: { progress: 0, openTasks: state.tasks.length, overdueTasks: 0, totalTasks: state.tasks.length },
  });
  const server = createServer(async (req, res) => {
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      const method = req.method;
      const session = req.headers.cookie ?? '';
      if (process.env.SEGUE_FIXTURE_TRACE === '1') console.log(method + ' ' + pathname);
      if (pathname === '/__fixture/health') return json(res, 200, { status: 'ok' });
      if (pathname === '/__fixture/web-verify') {
        return json(res, web.visitedBoard && web.signedOut ? 200 : 409, web);
      }
      if (method === 'GET' && pathname === '/login') {
        return html(res, '<h1>Test workspace sign-in</h1><form method="post" action="/sign-in"><button>Sign in to test workspace</button></form>');
      }
      if (method === 'POST' && pathname === '/sign-in') {
        web.visitedBoard = false;
        web.signedOut = false;
        return redirect(res, '/home', cookie('web-session', 'valid'));
      }
      if (pathname === '/' || pathname === '/home' || pathname === '/projects/demo/board' ||
          (method === 'POST' && pathname === '/sign-out')) {
        if (!session.includes('web-session=valid')) return redirect(res, '/login');
        if (pathname === '/sign-out') {
          web.signedOut = true;
          return redirect(res, '/login', expiredCookie('web-session'));
        }
        if (pathname === '/projects/demo/board') {
          web.visitedBoard = true;
          return html(res, '<h1>Test project board</h1><form method="post" action="/sign-out"><button>Sign out</button></form>');
        }
        return html(res, '<h1>Test workspace home</h1><nav><a href="/projects/demo/board">Open test board</a></nav>');
      }
      if (method === 'POST' && pathname === '/api/auth/login') {
        const login = await bodyOf(req);
        if (login.email !== 'tester@example.test' || login.password !== 'fixture-test-password') {
          return json(res, 401, { message: 'Incorrect fixture credentials' });
        }
        state.refreshes = 0;
        state.signedOut = false;
        return json(res, 200, { status: 'ok' }, { 'Set-Cookie': [cookie('refresh', 'valid'), expiredCookie('access')] });
      }
      if (method === 'GET' && pathname === '/__fixture/verify') {
        const taskUpdated = state.tasks.some(({ title, status }) => title === 'Native smoke task' && status.id === 'done');
        const verified = state.refreshes > 0 && taskUpdated && state.signedOut;
        return json(res, verified ? 200 : 409, { refreshed: state.refreshes > 0, taskUpdated, signedOut: state.signedOut });
      }
      if (pathname === '/api/auth/refresh' && method === 'POST') {
        if (!session.includes('refresh=valid')) return json(res, 401, { message: 'Sign-in required' });
        state.refreshes++;
        await delay(70);
        return json(res, 200, { success: true }, { 'Set-Cookie': cookie('access', 'valid') });
      }
      if (pathname === '/api/auth/logout' && method === 'POST') {
        state.signedOut = true;
        return json(res, 204, undefined, { 'Set-Cookie': [expiredCookie('access'), expiredCookie('refresh')] });
      }
      if (!session.includes('access=valid')) {
        await delay(pathname === '/api/dashboard' ? 145 : 10);
        return json(res, 401, { message: 'Expired' });
      }

      if (pathname === '/api/auth/me') return json(res, 200, sampleUser);
      if (pathname === '/api/dashboard') {
        return json(res, 200, {
          counts: { activeProjects: 1, myOpenTasks: state.tasks.length, overdueTasks: 0, completedThisWeek: 0 },
          myTasks: state.tasks, projects: [project()], upcomingMilestones: [],
        });
      }
      if (pathname === '/api/projects/demo/members') return json(res, 200, []);
      if (pathname === '/api/projects/navigation') return json(res, 200, [project()]);
      if (pathname === '/api/projects') return json(res, 200, pageOf([project()]));
      if (pathname === '/api/projects/demo') return json(res, 200, project());
      if (pathname === '/api/projects/demo/favorite') {
        state.favorites = method === 'PUT';
        return json(res, 204);
      }
      if (pathname === '/api/lookups') return json(res, 200, [...statuses, priority]);
      if (pathname === '/api/tasks' && method === 'GET') return json(res, 200, { ...pageOf(state.tasks), mine: searchParams.get('mine') });
      if (pathname === '/api/tasks' && method === 'POST') {
        const input = await bodyOf(req);
        const task = {
          id: 'task-' + (state.tasks.length + 1), projectId: projectRef.id, project: projectRef,
          title: input.title, description: input.description ?? null, status: statuses[0], priority, taskList: null,
          dueDate: null, startDate: null, estimatedHours: null, assignees: [], progress: 0, loggedMinutes: 0, canEdit: true,
        };
        state.tasks.push(task);
        return json(res, 201, task);
      }
      if (pathname.startsWith('/api/tasks/')) {
        const task = state.tasks.find(({ id }) => pathname === '/api/tasks/' + id);
        if (!task) return json(res, 404, { message: 'Task not found' });
        if (method === 'PATCH') {
          const { statusId } = await bodyOf(req);
          task.status = statuses.find(({ id }) => id === statusId) ?? task.status;
        }
        return json(res, 200, task);
      }
      if (pathname === '/api/daily-goals/today') return json(res, 200, { date: today });
      if (pathname === '/api/daily-goals/mine' && method === 'PUT') {
        state.goals = await bodyOf(req);
        return json(res, 200, state.goals);
      }
      if (pathname === '/api/daily-goals/mine') return json(res, 200, state.goals);
      if (pathname === '/api/time-entries/summary') {
        return json(res, 200, {
          totalMinutes: state.timeEntries.reduce((total, entry) => total + entry.minutes, 0),
          billableMinutes: state.timeEntries.reduce((total, entry) => total + (entry.isBillable ? entry.minutes : 0), 0),
          entries: state.timeEntries.length,
        });
      }
      if (pathname === '/api/time-entries' && method === 'POST') {
        const input = await bodyOf(req);
        const entry = { ...input, id: 'entry-' + (state.timeEntries.length + 1), project: projectRef, approvalStatus: 'PENDING' };
        state.timeEntries.push(entry);
        return json(res, 201, entry);
      }
      if (pathname === '/api/time-entries') return json(res, 200, pageOf(state.timeEntries));
      if (pathname === '/api/notifications') return json(res, 200, pageOf([]));
      return json(res, 404, { message: 'Unknown test workspace endpoint' });
    } catch {
      json(res, 500, { message: 'Test fixture request failed' });
    }
  });
  return { server, state };
}

if (require.main === module) {
  const { server } = createWorkspaceFixture();
  server.listen(8123, '127.0.0.1', () => console.log('Test workspace listening on http://127.0.0.1:8123'));
}

module.exports = { createWorkspaceFixture };
