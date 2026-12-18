import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Request } from './bridge';
import { useData, useDebounced } from './data';
import { projectPath } from './links';
import { dateKey, displayDate, workBucket, workBuckets, type Dashboard, type Lookup, type Notice, type Page, type Project, type ProjectRef, type Task, type TaskPreview, type User } from './model';
import { Button, Card, Field, Heading, Icon, Info, Loading, Row, styles, usePalette, type IconName } from './ui';

export type Screen =
  | { kind: 'home' | 'projects' | 'work' | 'menu' | 'notifications' | 'goals' | 'timesheets' }
  | { kind: 'project'; id: string }
  | { kind: 'task'; id: string; projectId: string }
  | { kind: 'newTask'; projectId: string };

export interface ScreenProps {
  user: User;
  request: Request;
  open: (screen: Screen) => void;
  web: (path: string) => void;
}

export const viewer = (user: User) => user.role === 'VIEWER';
const can = (user: User, permission: string) => user.permissions.includes(permission);
const humanDuration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

export function Scroll({ children, refreshing, refresh }: React.PropsWithChildren<{ refreshing?: boolean; refresh?: () => void }>) {
  const p = usePalette();
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
    refreshControl={refresh ? <RefreshControl refreshing={!!refreshing} onRefresh={refresh} tintColor={p.brand} colors={[p.brand]} /> : undefined}>
    {children}
  </ScrollView>;
}

function TaskRow({ task, open, showProject }: { task: TaskPreview; open: ScreenProps['open']; showProject?: boolean }) {
  return <Row title={task.title} subtitle={[showProject && task.project?.name, displayDate(task.dueDate), task.status.name].filter(Boolean).join(' · ')}
    indicator={task.status.color} onPress={() => open({ kind: 'task', id: task.id, projectId: task.projectId })} />;
}

function ProjectRow({ project, open }: { project: Project; open: ScreenProps['open'] }) {
  return <Row testID={`project-${project.id}`} title={project.name} icon="folder-open-outline" subtitle={`${project.key} · ${project.status.name} · ${project.stats.progress}% complete`}
    onPress={() => open({ kind: 'project', id: project.id })} />;
}

export function Pager({ meta, setPage }: { meta?: Page<unknown>['meta']; setPage: (page: number) => void }) {
  const p = usePalette();
  if (!meta || meta.totalPages < 2) return null;
  return <View style={styles.buttons}>
    <Button label="Previous" disabled={meta.page <= 1} onPress={() => setPage(meta.page - 1)} />
    <Text style={[styles.body, { color: p.muted }]}>{meta.page} / {meta.totalPages}</Text>
    <Button label="Next" disabled={meta.page >= meta.totalPages} onPress={() => setPage(meta.page + 1)} />
  </View>;
}

export function Home({ request, user, open, web }: ScreenProps) {
  const result = useData<Dashboard>(request, '/dashboard');
  const p = usePalette();
  const dashboard = result.data;
  return <Scroll refreshing={result.loading && !!dashboard} refresh={result.reload}>
    <View style={[local.hero, { backgroundColor: p.hero }]}>
      <View style={styles.heading}>
        <Text style={[local.heroMeta, { color: p.onHero }]}>{user.organization?.name ?? 'Segue Project'}</Text>
        <Icon name="briefcase-outline" size={25} color="#a6cbff" />
      </View>
      <Text accessibilityRole="header" style={local.heroTitle}>Hello, {user.firstName}</Text>
      <Text style={[styles.body, { color: p.onHero }]}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      {dashboard && <View style={local.metrics}>
        {[
          { label: 'My open tasks', value: dashboard.counts.myOpenTasks },
          { label: 'Active projects', value: dashboard.counts.activeProjects },
          { label: 'Overdue tasks', value: dashboard.counts.overdueTasks },
        ].map(({ label, value }) => <View key={label} style={[local.metric, { backgroundColor: p.heroTint }]}>
          <Text style={local.metricValue}>{value}</Text>
          <Text style={[local.metricLabel, { color: p.onHero }]}>{label}</Text>
        </View>)}
      </View>}
    </View>
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {!dashboard && result.loading && <Loading />}
    {dashboard && <>
      <View style={styles.section}>
        <Heading action={<Button label="My work" onPress={() => open({ kind: 'work' })} />}>Upcoming work</Heading>
        {dashboard.myTasks.length ? <Card>{dashboard.myTasks.slice(0, 5).map((task) => <TaskRow key={task.id} task={task} open={open} showProject />)}</Card>
          : <Info text="You have no upcoming tasks." />}
      </View>
      <View style={styles.section}>
        <Heading action={<Button label="All projects" onPress={() => open({ kind: 'projects' })} />}>Recent projects</Heading>
        {dashboard.projects.length ? <Card>{dashboard.projects.slice(0, 5).map((project) => <ProjectRow key={project.id} project={project} open={open} />)}</Card>
          : <Info text="No projects are available yet." />}
      </View>
      {!!dashboard.upcomingMilestones.length && <View style={styles.section}>
        <Heading>Upcoming milestones</Heading>
        <Card>{dashboard.upcomingMilestones.map((milestone) => <Row key={milestone.id} title={milestone.name} icon="flag-outline"
          subtitle={`${milestone.project.name} · ${displayDate(milestone.dueDate)}`} onPress={() => web(projectPath(milestone.project.id, 'milestones'))} />)}</Card>
      </View>}
    </>}
    <Button label="Open workspace dashboard" icon="open-outline" onPress={() => web('/home')} />
  </Scroll>;
}

export function Projects({ request, user, open, web }: ScreenProps) {
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'active' | 'favorites' | 'archived'>('active');
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const favorites = useData<(ProjectRef & { isFavorite: boolean })[]>(request, '/projects/navigation');
  const result = useData<Page<Project>>(request, '/projects', { search: term, archived: mode === 'archived', page, limit: 20 });
  const source = mode === 'favorites' ? favorites : result;
  const stars = (favorites.data ?? []).filter((item) => item.isFavorite && item.name.toLowerCase().includes(term.toLowerCase()));
  return <Scroll refreshing={source.loading && !!source.data} refresh={source.reload}>
    <View style={styles.buttons}>
      <Button label="Active" primary={mode === 'active'} onPress={() => { setMode('active'); setPage(1); }} />
      <Button label="Favorites" primary={mode === 'favorites'} onPress={() => { setMode('favorites'); setPage(1); }} />
      {!viewer(user) && <Button label="Archived" primary={mode === 'archived'} onPress={() => { setMode('archived'); setPage(1); }} />}
    </View>
    <Field label="Search projects" placeholder="Project name or key" maxLength={200} value={search} onChangeText={(value) => { setSearch(value); setPage(1); }} />
    {source.error && <Info text={source.error} error retry={source.reload} />}
    {source.loading && !source.data && <Loading />}
    {mode === 'favorites' && favorites.data && (stars.length
      ? <Card>{stars.map((project) => <Row key={project.id} title={project.name} subtitle={project.key} icon="star-outline"
        onPress={() => open({ kind: 'project', id: project.id })} />)}</Card>
      : <Info text="No matching favorites." />)}
    {mode !== 'favorites' && result.data && (result.data.data.length
      ? <Card>{result.data.data.map((project) => <ProjectRow key={project.id} project={project} open={open} />)}</Card>
      : <Info text="No matching projects." />)}
    {mode !== 'favorites' && <Pager meta={result.data?.meta} setPage={setPage} />}
    <Button label={can(user, 'projects:create') ? 'Portfolio and new project' : 'Open project portfolio'}
      icon="open-outline" onPress={() => web('/projects')} />
  </Scroll>;
}

const projectLinks: { section: string; title: string; icon: IconName; client?: boolean }[] = [
  { section: 'overview', title: 'Overview', icon: 'pie-chart-outline', client: true },
  { section: '', title: 'Main table', icon: 'list-outline' },
  { section: 'board', title: 'Board', icon: 'albums-outline', client: true },
  { section: 'gantt', title: 'Gantt', icon: 'git-network-outline', client: true },
  { section: 'calendar', title: 'Calendar', icon: 'calendar-outline' },
  { section: 'workload', title: 'Workload', icon: 'people-outline' },
  { section: 'milestones', title: 'Milestones', icon: 'flag-outline' },
  { section: 'issues', title: 'Issues', icon: 'bug-outline' },
  { section: 'timesheets', title: 'Timesheets', icon: 'time-outline' },
  { section: 'activity', title: 'Activity', icon: 'pulse-outline' },
  { section: 'automations', title: 'Automations', icon: 'flash-outline' },
  { section: 'settings', title: 'Project settings', icon: 'settings-outline' },
];

export function ProjectScreen({ id, request, open, web, user }: ScreenProps & { id: string }) {
  const project = useData<Project>(request, projectPath(id));
  const [saving, setSaving] = useState(false);
  const p = usePalette();
  const isClient = viewer(user);
  const data = project.data;
  async function toggleFavorite() {
    if (!data || saving) return;
    setSaving(true);
    try {
      await request(`${projectPath(id)}/favorite`, data.isFavorite ? 'DELETE' : 'PUT');
      project.reload();
    } catch (error) {
      Alert.alert('Could not update favorite', (error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return <Scroll refreshing={project.loading && !!data} refresh={project.reload}>
    {project.error && <Info error text={project.error} retry={project.reload} />}
    {!data && project.loading && <Loading />}
    {data && <>
      <View style={[local.hero, { backgroundColor: p.hero }]}>
        <Text style={[local.heroMeta, { color: p.onHero }]}>{data.key} · {data.status.name}</Text>
        <Text accessibilityRole="header" style={local.heroTitle}>{data.name}</Text>
        <Text style={[styles.body, { color: p.onHero }]}>{data.stats.progress}% complete · {data.stats.openTasks} open tasks{data.endDate ? ` · Due ${displayDate(data.endDate)}` : ''}</Text>
      </View>
      <View style={styles.buttons}>
        <Button label={data.isFavorite ? 'Remove favorite' : 'Add favorite'} icon={data.isFavorite ? 'star' : 'star-outline'}
          disabled={saving || project.loading} onPress={toggleFavorite} />
      </View>
      {!isClient && <ProjectTasks id={id} open={open} request={request} allowCreate={!!data.access?.canEdit && !data.isArchived} />}
      <Heading>Project views</Heading>
      <Card>{projectLinks.filter((link) => (!isClient || link.client) &&
        (link.section !== 'automations' || data.access?.canManage)).map((link) => <Row key={link.section}
        title={link.title} icon={link.icon} onPress={() => web(projectPath(id, link.section))} />)}</Card>
    </>}
  </Scroll>;
}

function ProjectTasks({ id, request, open, allowCreate }: Pick<ScreenProps, 'open' | 'request'> & { id: string; allowCreate: boolean }) {
  const [page, setPage] = useState(1);
  const result = useData<Page<Task>>(request, '/tasks', { projectId: id, rootOnly: true, page, limit: 20, sortBy: 'position' });
  const groups = new Map<string, { name: string; color: string | null; rows: Task[] }>();
  for (const task of result.data?.data ?? []) {
    const key = task.taskList?.id ?? '';
    const group = groups.get(key) ?? { name: task.taskList?.name ?? 'Ungrouped', color: task.taskList?.color ?? null, rows: [] };
    group.rows.push(task);
    groups.set(key, group);
  }
  return <View style={styles.section}>
    <Heading action={allowCreate && <Button label="New task" icon="add" onPress={() => open({ kind: 'newTask', projectId: id })} />}>Tasks</Heading>
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {result.loading && <Loading />}
    {result.data && !groups.size && <Info text="This project has no tasks." />}
    {Array.from(groups, ([key, group]) => <Card key={key}>
      <Row title={group.name} indicator={group.color} />
      {group.rows.map((task) => <TaskRow key={task.id} task={task} open={open} />)}
    </Card>)}
    <Pager meta={result.data?.meta} setPage={setPage} />
  </View>;
}

export function Work({ request, user, open, web }: ScreenProps) {
  const [completed, setCompleted] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const result = useData<Page<Task>>(request, '/tasks', {
    mine: true, sortBy: 'dueDate', search: term, page, limit: 40, ...(completed ? { statusCategory: 'CLOSED' } : {}),
  });
  const today = dateKey(new Date(), user.organization?.timezone);
  const rows = (result.data?.data ?? []).filter((task) => completed || task.status.category !== 'CLOSED');
  return <Scroll refreshing={result.loading && !!result.data} refresh={result.reload}>
    <Field label="Search my tasks" placeholder="Task title" maxLength={200} value={search} onChangeText={(value) => { setSearch(value); setPage(1); }} />
    <View style={styles.buttons}>
      <Button label="Open" primary={!completed} onPress={() => { setCompleted(false); setPage(1); }} />
      <Button label="Completed" primary={completed} onPress={() => { setCompleted(true); setPage(1); }} />
      <Button label="Calendar and issues" icon="open-outline" onPress={() => web('/my-work')} />
    </View>
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {!result.data && result.loading && <Loading />}
    {result.data && !rows.length && <Info text={result.data.meta.totalPages > 1 ? 'No matching tasks on this page.' : 'No matching tasks.'} />}
    {workBuckets.map((bucket) => {
      const tasks = rows.filter((task) => workBucket(task.dueDate, today, user.organization?.weekStartsOn ?? 1) === bucket);
      return tasks.length > 0 && <View key={bucket} style={styles.section}>
        <Heading>{bucket}</Heading>
        <Card>{tasks.map((task) => <TaskRow key={task.id} task={task} open={open} showProject />)}</Card>
      </View>;
    })}
    <Pager meta={result.data?.meta} setPage={setPage} />
  </Scroll>;
}

export function TaskScreen({ id, projectId, request, web }: ScreenProps & { id: string; projectId: string }) {
  const result = useData<Task & { loggedMinutes: number }>(request, `/tasks/${encodeURIComponent(id)}`);
  const lookups = useData<Lookup[]>(request, '/lookups');
  const [editStatus, setEditStatus] = useState(false);
  const [saving, setSaving] = useState(false);
  const data = result.data;
  const p = usePalette();
  async function changeStatus(statusId: string) {
    setSaving(true);
    try {
      await request(`/tasks/${encodeURIComponent(id)}`, 'PATCH', { statusId });
      result.reload();
      setEditStatus(false);
    } catch (error) {
      Alert.alert('Could not change status', (error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return <Scroll refreshing={result.loading && !!data} refresh={result.reload}>
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {!data && result.loading && <Loading />}
    {data && <>
      <View style={[local.hero, { backgroundColor: p.hero }]}>
        <Text style={[local.heroMeta, { color: p.onHero }]}>{data.project.name}</Text>
        <Text accessibilityRole="header" style={local.heroTitle}>{data.title}</Text>
      </View>
      <Card>
        <Row testID="task-status" title="Status" subtitle={data.status.name} indicator={data.status.color}
          onPress={data.canEdit ? () => setEditStatus(!editStatus) : undefined} />
        <Row title="Priority" subtitle={data.priority.name} indicator={data.priority.color} />
        <Row title="Schedule" subtitle={`${displayDate(data.startDate)} → ${displayDate(data.dueDate)}`} icon="calendar-outline" />
        <Row title="Progress" subtitle={`${data.progress}% · ${humanDuration(data.loggedMinutes)} logged`} icon="pie-chart-outline" />
        <Row title="Assignees" subtitle={data.assignees.map((person) => person.firstName + ' ' + person.lastName).join(', ') || 'Unassigned'} icon="people-outline" />
      </Card>
      {editStatus && <>
        <Heading>Change status</Heading>
        {lookups.loading && <Loading />}
        {lookups.error && <Info error text={lookups.error} retry={lookups.reload} />}
        <View style={styles.buttons}>{lookups.data?.filter((item) => item.type === 'TASK_STATUS').map((item) => <Button
          key={item.id} label={item.name} primary={item.id === data.status.id} disabled={saving || item.id === data.status.id} onPress={() => changeStatus(item.id)} />)}</View>
      </>}
      <Button label="Open task details and updates" icon="open-outline"
        onPress={() => web(`${projectPath(projectId)}?taskId=${encodeURIComponent(id)}`)} />
    </>}
  </Scroll>;
}

export function NewTask({ projectId, request, open }: ScreenProps & { projectId: string }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  async function save() {
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const task = await request<Task>('/tasks', 'POST', { projectId, title: title.trim(), description: description.trim() || null });
      open({ kind: 'task', id: task.id, projectId });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return <Scroll>
    <Field testID="task-title" value={title} onChangeText={setTitle} label="Task title" maxLength={250} autoFocus />
    <Field value={description} onChangeText={setDescription} label="Description" maxLength={20000} multiline />
    {error && <Info error text={error} />}
    <Button label={saving ? 'Creating…' : 'Create task'} primary disabled={saving || !title.trim()} onPress={save} />
  </Scroll>;
}

export function Notifications({ request, web }: ScreenProps) {
  const [page, setPage] = useState(1);
  const result = useData<Page<Notice>>(request, '/notifications', { page, limit: 20 });
  const [busy, setBusy] = useState(false);
  async function change(path: string, method: 'PATCH' | 'DELETE', after?: () => void) {
    if (busy) return;
    setBusy(true);
    try {
      await request(path, method);
      after?.();
      result.reload();
    } catch (error) {
      Alert.alert('Could not update notifications', (error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Scroll refreshing={result.loading && !!result.data} refresh={result.reload}>
    <View style={styles.buttons}>
      <Button label="Mark all read" disabled={busy} onPress={() => change('/notifications/read-all', 'PATCH')} />
      <Button label="Clear" danger disabled={busy} onPress={() => Alert.alert('Clear notifications?', 'This removes all your notifications.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: () => change('/notifications', 'DELETE', () => setPage(1)) },
      ])} />
    </View>
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {result.loading && !result.data && <Loading />}
    {result.data && !result.data.data.length && <Info text="No notifications on this page." />}
    {result.data?.data.map((notice) => <Card key={notice.id}>
      <Row title={notice.title} subtitle={[notice.body, displayDate(notice.createdAt), !notice.readAt && 'Unread'].filter(Boolean).join(' · ')}
        icon={notice.readAt ? 'notifications-outline' : 'notifications'}
        onPress={notice.link ? () => {
          if (!notice.readAt) void change(`/notifications/${encodeURIComponent(notice.id)}/read`, 'PATCH', () => web(notice.link!));
          else if (notice.link) web(notice.link);
        } : undefined} />
      <View style={[styles.buttons, local.cardActions]}>
        {!notice.readAt && <Button label="Mark read" disabled={busy} onPress={() => change(`/notifications/${encodeURIComponent(notice.id)}/read`, 'PATCH')} />}
        <Button label="Remove" disabled={busy} onPress={() => change(`/notifications/${encodeURIComponent(notice.id)}`, 'DELETE')} />
      </View>
    </Card>)}
    <Pager meta={result.data?.meta} setPage={setPage} />
  </Scroll>;
}

export function Menu({ user, web, open, signOut }: ScreenProps & { signOut: () => Promise<void> }) {
  const root = user.role === 'ROOT' && !user.organization;
  const [signingOut, setSigningOut] = useState(false);
  async function finishSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      Alert.alert('Could not sign out', error instanceof Error ? error.message : 'Try again.');
      setSigningOut(false);
    }
  }
  const entries: { path: string; title: string; icon: IconName; show: boolean; native?: Screen }[] = [
    { path: '/daily-goals', title: 'Daily goals', icon: 'checkbox-outline', show: !viewer(user) && !root, native: { kind: 'goals' } },
    { path: '/my-work', title: 'My work · Calendar and issues', icon: 'today-outline', show: !viewer(user) && !root },
    { path: '/calendar', title: 'Calendar and meetings', icon: 'calendar-outline', show: !root },
    { path: '/messages', title: 'Messages', icon: 'chatbubbles-outline', show: !root },
    { path: '/people', title: 'People', icon: 'people-outline', show: !root && can(user, 'users:manage') },
    { path: '/timesheets', title: 'Timesheets', icon: 'time-outline', show: !viewer(user) && !root, native: { kind: 'timesheets' } },
    { path: '/reports', title: 'Reports and CSV export', icon: 'bar-chart-outline', show: !root && can(user, 'reports:view') },
    { path: '/settings/organization', title: 'Organization', icon: 'business-outline', show: !root && can(user, 'users:view') },
    { path: '/settings/users', title: 'Users and invitations', icon: 'person-add-outline', show: !root && can(user, 'users:view') },
    { path: '/settings/workflow', title: 'Workflow', icon: 'git-branch-outline', show: !root && can(user, 'users:view') },
    { path: root ? '/platform/profile' : '/profile', title: 'Profile and security', icon: 'person-circle-outline', show: true },
    { path: root ? '/platform/appearance' : '/settings/appearance', title: 'Appearance', icon: 'color-palette-outline', show: true },
    { path: '/platform', title: 'Platform console', icon: 'shield-checkmark-outline', show: user.role === 'ROOT' },
    { path: '/platform/organizations', title: 'Organizations', icon: 'business-outline', show: root },
    { path: '/platform/admins', title: 'Root admins', icon: 'people-outline', show: root },
    { path: '/platform/feedback', title: 'Feedback inbox', icon: 'chatbox-outline', show: root },
    { path: root ? '/platform' : viewer(user) ? '/projects' : '/home', title: 'Open full workspace', icon: 'open-outline', show: true },
  ];
  return <Scroll>
    <Card><Row title={`${user.firstName} ${user.lastName}`} subtitle={user.organization?.name ?? user.email} icon="person-outline" /></Card>
    <Card>{entries.filter((entry) => entry.show).map((entry) => <Row key={entry.title} title={entry.title}
      icon={entry.icon} onPress={() => entry.native ? open(entry.native) : web(entry.path)} />)}</Card>
    <Button label={signingOut ? 'Signing out…' : 'Sign out'} icon="log-out-outline" disabled={signingOut}
      onPress={() => Alert.alert('Sign out?', 'Sign out of Segue Project on this device.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void finishSignOut() },
      ])} />
  </Scroll>;
}

const local = StyleSheet.create({
  hero: { borderRadius: 22, padding: 17, gap: 8 },
  heroMeta: { fontSize: 14, fontWeight: '700' },
  heroTitle: { color: '#ffffff', fontSize: 29, fontWeight: '800' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 },
  metric: { flexGrow: 1, flexBasis: 90, borderRadius: 13, padding: 9, gap: 3 },
  metricValue: { color: '#ffffff', fontSize: 23, fontWeight: '800' },
  metricLabel: { fontSize: 12, fontWeight: '600' },
  cardActions: { padding: 10 },
});
