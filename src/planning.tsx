import { useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useData } from './data';
import { dateKey, displayDate, type Lookup, type Page } from './model';
import {
  Actions, Collection, choice, dateField, entries, idOf, labelize, line, lookup, object,
  person, prop, showDate, val, type Action, type Entry, type FieldSpec,
} from './native-data';
import { Scroll, type ScreenProps } from './screens';
import { Button, Card, Field, Heading, Info, Loading, Row, styles, usePalette } from './ui';
import { projectPath } from './links';

export type Context = ScreenProps & { projectId?: string; mine?: boolean; sessionChanged: () => Promise<void> };
const name = (item: Entry) => val(item, 'name');
const title = (item: Entry) => val(item, 'title');
const date = (key: string, label: string, required = false): FieldSpec => ({ key, label, kind: 'date', required, nullable: !required });
const description: FieldSpec = { key: 'description', label: 'Description', kind: 'detail', nullable: true };
const projectPicker: FieldSpec = { key: 'projectId', label: 'Project', required: true, source: { path: '/projects/navigation' } };
const projectMembers = (id: string, multiple = false): FieldSpec => ({
  key: multiple ? 'assigneeIds' : 'assigneeId', label: multiple ? 'Assignees' : 'Assignee', multiple, nullable: !multiple,
  source: { path: projectPath(id, 'members'), name: (item) => person(item.user), value: (item) => val(item, 'user.id') },
});

export function ProjectsEditor({ request, go, user }: Context) {
  const fields: FieldSpec[] = [
    { key: 'name', label: 'Project name', required: true }, { key: 'key', label: 'Project key', required: true },
    description, { key: 'color', label: 'Color' }, lookup('statusId', 'Status', 'PROJECT_STATUS'),
    date('startDate', 'Start date'), date('endDate', 'End date'),
    { key: 'budgetHours', label: 'Budget hours', kind: 'number', nullable: true },
  ];
  return <Collection title="Project portfolio" request={request} path="/projects" paged searchable
    itemTitle={name} itemSummary={(item) => line(val(item, 'key'), val(item, 'status.name'), showDate(item, 'endDate'))}
    open={(item) => go(projectPath(idOf(item)))}
    actions={user.permissions.includes('projects:create') ? [{ label: 'New project', path: '/projects', fields }] : []} />;
}

export function ProjectSettings({ request, projectId, go }: Context) {
  const path = projectPath(projectId!);
  const result = useData<Entry>(request, path);
  const item = result.data;
  const canManage = Boolean(prop(item, 'access.canManage'));
  const fields: FieldSpec[] = [
    { key: 'name', label: 'Project name', required: true }, { key: 'key', label: 'Project key', required: true }, description,
    { key: 'color', label: 'Color', nullable: true }, lookup('statusId', 'Status', 'PROJECT_STATUS'),
    { key: 'ownerId', label: 'Owner', source: { path: path + '/member-candidates' } },
    date('startDate', 'Start date'), date('endDate', 'End date'), { key: 'budgetHours', label: 'Budget hours', kind: 'number', nullable: true },
  ];
  const actions: Action[] = item && canManage ? [
    { label: 'Edit project', path, method: 'PATCH', fields, values: item },
    { label: item.isArchived ? 'Restore project' : 'Archive project', path, method: 'PATCH', body: { isArchived: !item.isArchived }, danger: !item.isArchived },
    { label: 'Delete project', path, method: 'DELETE', danger: true, success: () => go('/projects') },
  ] : [];
  return <Collection title="Project settings" request={request} path={path + '/members'} itemTitle={(row) => person(row.user)}
    itemSummary={(row) => labelize(val(row, 'role'))}
    actions={[
      ...actions,
      { label: 'Task groups', open: () => go(path + '/groups') },
      { label: 'Custom fields', open: () => go(path + '/custom-fields') },
      ...(canManage ? [{
        label: 'Add team members', path: path + '/members', fields: [{
          key: 'userIds', label: 'People', multiple: true, source: { path: path + '/member-candidates' },
        }],
      }] : []),
    ]}
    rowActions={canManage ? (row) => [
      { label: 'Change role', path: `${path}/members/${val(row, 'user.id')}`, method: 'PATCH', fields: [choice('role', 'Role', ['LEADER', 'MEMBER'])], values: row },
      { label: 'Remove team member', path: `${path}/members/${val(row, 'user.id')}`, method: 'DELETE', danger: true },
    ] : undefined} />;
}

export function TaskGroups({ request, projectId }: Context) {
  const fields: FieldSpec[] = [{ key: 'name', label: 'Group name', required: true }, { key: 'color', label: 'Color' },
    { key: 'milestoneId', label: 'Milestone', nullable: true, source: { path: '/milestones', query: { projectId } } }];
  const result = useData<Entry>(request, projectPath(projectId!));
  const manage = Boolean(prop(result.data, 'access.canManage'));
  return <Collection title="Task groups" request={request} path="/task-lists" query={{ projectId }}
    itemTitle={name} itemSummary={(item) => line(val(item, 'milestone.name'), val(item, '_count.tasks') && `${val(item, '_count.tasks')} tasks`)}
    actions={manage ? [{ label: 'New group', path: '/task-lists', fields, body: { projectId } }] : []}
    rowActions={manage ? (item) => [
      { label: 'Edit group', path: `/task-lists/${idOf(item)}`, method: 'PATCH', fields, values: item },
      { label: 'Delete group', path: `/task-lists/${idOf(item)}`, method: 'DELETE', danger: true },
    ] : undefined} />;
}

export function Issues({ request, projectId, mine, go, user }: Context) {
  const viewOnly = user.role === 'VIEWER';
  const fields: FieldSpec[] = [{ key: 'title', label: 'Issue title', required: true }, description,
    lookup('statusId', 'Status', 'ISSUE_STATUS'), lookup('priorityId', 'Priority', 'PRIORITY'), lookup('severityId', 'Severity', 'ISSUE_SEVERITY'),
    date('dueDate', 'Due date'), ...(projectId ? [projectMembers(projectId)] : [])];
  return <Collection title={mine ? 'My issues' : 'Issues'} request={request} path="/issues" paged searchable query={{ projectId, mine }}
    itemTitle={title} itemSummary={(item) => line(val(item, 'status.name'), val(item, 'severity.name'), showDate(item, 'dueDate'))}
    open={(item) => go(`/issues/${idOf(item)}`)}
    actions={viewOnly ? [] : [{
      label: 'New issue', path: '/issues', fields: projectId ? fields : [projectPicker, ...fields], body: projectId ? { projectId } : {},
    }]} />;
}

export function IssueDetails({ request, issueId, go, user }: Context & { issueId: string }) {
  const path = '/issues/' + issueId;
  const result = useData<Entry>(request, path);
  const item = result.data;
  const project = useData<Entry>(request, projectPath(String(item?.projectId ?? '')), undefined, !!item?.projectId);
  const canEdit = !!prop(project.data, 'access.canManage') || (user.role !== 'VIEWER'
    && (item?.reporterId === user.id || item?.assigneeId === user.id) && !!prop(project.data, 'access.canEdit'));
  const fields: FieldSpec[] = [{ key: 'title', label: 'Issue title', required: true }, description,
    lookup('statusId', 'Status', 'ISSUE_STATUS'), lookup('priorityId', 'Priority', 'PRIORITY'), lookup('severityId', 'Severity', 'ISSUE_SEVERITY'),
    date('dueDate', 'Due date'), ...(val(item, 'projectId') ? [projectMembers(val(item, 'projectId'))] : [])];
  return <Scroll refreshing={result.loading && !!item} refresh={result.reload}>
    {result.loading && !item && <Loading />}
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {item && <>
      <Heading>{title(item)}</Heading>
      <Card><Row title={line(val(item, 'status.name'), val(item, 'severity.name'), val(item, 'priority.name'))}
        subtitle={line(person(item.assignee), showDate(item, 'dueDate'), val(item, 'description'))} /></Card>
      <Actions request={request} reload={result.reload} actions={[
        ...(canEdit ? [{ label: 'Edit issue', path, method: 'PATCH' as const, fields, values: item },
          { label: 'Delete issue', path, method: 'DELETE' as const, danger: true, success: () => go(projectPath(val(item, 'projectId'), 'issues')) }] : []),
        { label: 'Comments', open: () => go(path + '/comments') },
      ]} />
    </>}
  </Scroll>;
}

export function Milestones({ request, projectId, user }: Context) {
  const fields = [{ key: 'name', label: 'Milestone name', required: true }, description,
    date('startDate', 'Start date'), date('dueDate', 'Due date', true),
    { key: 'ownerId', label: 'Owner', nullable: true, source: { path: projectPath(projectId!, 'members'),
      name: (row: Entry) => person(row.user), value: (row: Entry) => val(row, 'user.id') } }];
  const access = useData<Entry>(request, projectPath(projectId!));
  const editable = user.role !== 'VIEWER' && !!prop(access.data, 'access.canManage');
  return <Collection title="Milestones" request={request} path="/milestones" query={{ projectId }} itemTitle={name}
    itemSummary={(item) => line(showDate(item, 'dueDate'), item.completedAt ? 'Complete' : 'Open', person(item.owner), val(item, 'description'))}
    actions={editable ? [{ label: 'Add milestone', path: '/milestones', body: { projectId }, fields }] : []}
    rowActions={editable ? (item) => [
      { label: item.completedAt ? 'Reopen' : 'Mark complete', path: `/milestones/${idOf(item)}`, method: 'PATCH', body: { completed: !item.completedAt } },
      { label: 'Edit', path: `/milestones/${idOf(item)}`, method: 'PATCH', fields, values: item },
      { label: 'Delete', path: `/milestones/${idOf(item)}`, method: 'DELETE', danger: true },
    ] : undefined} />;
}

export function Board({ request, projectId, open }: Context) {
  const [selected, setSelected] = useState('');
  const [page, setPage] = useState(1);
  const statuses = useData<Lookup[]>(request, '/lookups', { type: 'TASK_STATUS' });
  const status = selected || statuses.data?.[0]?.id;
  const tasks = useData<Page<Entry>>(request, '/tasks', { projectId, statusId: status, rootOnly: true, sortBy: 'position', page, limit: 30 });
  const columns = statuses.data ?? [];
  return <Scroll refresh={tasks.reload} refreshing={tasks.loading && !!tasks.data}>
    <Heading>Kanban board</Heading>
    {statuses.error && <Info error text={statuses.error} retry={statuses.reload} />}
    <View style={styles.buttons}>{columns.map((item) => <Button key={item.id} label={item.name} primary={item.id === status}
      onPress={() => { setSelected(item.id); setPage(1); }} />)}</View>
    {tasks.loading && <Loading />}
    {tasks.error && <Info error text={tasks.error} retry={tasks.reload} />}
    {tasks.data?.data.map((item) => <Card key={idOf(item)}>
      <Row title={title(item)} subtitle={line(val(item, 'priority.name'), showDate(item, 'dueDate'))}
        onPress={() => open({ kind: 'task', projectId: projectId!, id: val(item, 'id') })} />
      {!!item.canEdit && <View style={{ padding: 10 }}><Actions request={request} reload={tasks.reload} actions={[{
        label: 'Move card', path: `/tasks/${idOf(item)}/move`, method: 'PATCH', values: { statusId: status, position: item.position ?? 0 },
        fields: [{ key: 'statusId', label: 'Column', options: columns.map(({ id, name }) => ({ id, label: name })), required: true },
          { key: 'position', label: 'Position', kind: 'number', required: true }],
      }]} /></View>}
    </Card>)}
    {tasks.data && !tasks.data.data.length && <Info text="This column has no tasks." />}
    {(tasks.data?.meta.totalPages ?? 0) > 1 && <View style={styles.buttons}>
      <Button label="Previous" disabled={page === 1} onPress={() => setPage(page - 1)} />
      <Button label="Next" disabled={page === tasks.data?.meta.totalPages} onPress={() => setPage(page + 1)} />
    </View>}
  </Scroll>;
}

const dayMs = 86400000;
export function Gantt({ request, projectId, open }: Context) {
  const result = useData<Entry>(request, '/tasks/gantt', { projectId });
  const tasks = entries(result.data?.tasks);
  const milestones = entries(result.data?.milestones);
  const dependencies = entries(result.data?.dependencies);
  const timeline = [...tasks, ...milestones].map((item) => ({
    item, start: Date.parse(val(item, 'startDate') || val(item, 'dueDate')),
    end: Date.parse(val(item, 'dueDate') || val(item, 'startDate')),
  })).filter(({ start, end }) => Number.isFinite(start) && Number.isFinite(end));
  const start = timeline.length ? Math.min(...timeline.map((item) => item.start)) : Date.now();
  const span = Math.max(dayMs, ...timeline.map((item) => item.end - start));
  const p = usePalette();
  return <Scroll refresh={result.reload} refreshing={result.loading && !!result.data}>
    <Heading>Gantt schedule</Heading>
    {result.loading && <Loading />}
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {result.data && <Info text={timeline.length ? `${displayDate(new Date(start).toISOString())} – ${displayDate(new Date(start + span).toISOString())}` : 'No scheduled work.'} />}
    {timeline.map(({ item, start: from, end }) => {
      const offset = Math.max(0, Math.min(98, (from - start) / span * 100));
      const width = Math.min(100 - offset, Math.max(2, (end - from) / span * 100));
      const before = dependencies.filter((edge) => edge.successorId === item.id).map((edge) =>
        title(tasks.find((task) => task.id === edge.predecessorId) ?? {}) || 'Linked task');
      return <Card key={(item.title ? 'task-' : 'milestone-') + idOf(item)}>
        <Row title={title(item) || name(item)} subtitle={line(showDate(item, 'startDate'), showDate(item, 'dueDate'), before.length > 0 && `After ${before.join(', ')}`)}
          onPress={item.title ? () => open({ kind: 'task', projectId: projectId!, id: val(item, 'id') }) : undefined} />
        <View style={{ backgroundColor: p.line, margin: 10, height: 8, borderRadius: 5 }}>
          <View style={{ backgroundColor: val(item, 'status.color') || p.brand, height: 8, borderRadius: 5,
            marginLeft: `${offset}%`, width: `${width}%` }} />
        </View>
      </Card>;
    })}
    {tasks.filter((item) => !item.startDate && !item.dueDate).map((item) => <Row key={idOf(item)} title={title(item)} subtitle="Unscheduled"
      onPress={() => open({ kind: 'task', projectId: projectId!, id: val(item, 'id') })} />)}
  </Scroll>;
}

export function Calendar({ request, projectId, mine, user, open, initialDate }: Context & { initialDate?: string }) {
  const today = dateKey(new Date(), user.organization?.timezone);
  const [year, month] = today.split('-').map(Number);
  const validDay = /^\d{4}-\d{2}-\d{2}$/.test(initialDate ?? '') && !Number.isNaN(Date.parse(initialDate!));
  const [initialYear, initialMonth] = validDay ? initialDate!.split('-').map(Number) : [year, month];
  const [offset, setOffset] = useState((initialYear - year) * 12 + initialMonth - month);
  const [selected, setSelected] = useState(validDay ? initialDate! : '');
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(year, month + offset, 0));
  const from = first.toISOString().slice(0, 10);
  const to = last.toISOString().slice(0, 10);
  const meeting = useData<Entry[]>(request, '/meetings', { from, to, projectId });
  const tasks = useData<Page<Entry>>(request, '/tasks', { projectId, mine, dueFrom: from, dueTo: to, sortBy: 'dueDate', limit: 100 }, user.role !== 'VIEWER');
  const meetingFields: FieldSpec[] = [{ key: 'title', label: 'Meeting title', required: true }, description,
    choice('type', 'Audience', ['INTERNAL', 'CLIENT']), { key: 'link', label: 'Meeting URL', required: true },
    { key: 'startsAt', label: 'Start time', kind: 'datetime', required: true },
    { key: 'endsAt', label: 'End time', kind: 'datetime', required: true },
    ...(!projectId ? [{ ...projectPicker, required: false, nullable: true }] : [])];
  const manage = user.permissions.includes('meetings:manage');
  const rowTasks = entries(tasks.data).filter((item) => user.role !== 'VIEWER' && (!selected || dateField(item, 'dueDate') === selected));
  const rowMeetings = entries(meeting.data).filter((item) => !selected || dateField(item, 'startsAt') === selected);
  function move(months: number) {
    setOffset(offset + months);
    setSelected('');
  }
  return <Scroll refresh={() => { meeting.reload(); tasks.reload(); }} refreshing={meeting.loading}>
    <Heading>Calendar</Heading>
    <View style={styles.buttons}>
      <Button label="Previous" onPress={() => move(-1)} />
      <Button label="Next" onPress={() => move(1)} />
      <Button label="Today" onPress={() => { setOffset(0); setSelected(today); }} />
    </View>
    <Heading>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</Heading>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.buttons}>
      <Button label="All days" primary={!selected} onPress={() => setSelected('')} />
      {Array.from({ length: last.getUTCDate() }, (_, index) => {
        const day = from.slice(0, 8) + String(index + 1).padStart(2, '0');
        return <Button key={day} label={String(index + 1)} primary={selected === day} onPress={() => setSelected(day)} />;
      })}
    </ScrollView>
    {manage && <Actions request={request} reload={meeting.reload} actions={[
      { label: 'Schedule meeting', path: '/meetings', fields: meetingFields, body: projectId ? { projectId } : {} },
    ]} />}
    {meeting.error && <Info error text={meeting.error} retry={meeting.reload} />}
    {user.role !== 'VIEWER' && tasks.error && <Info error text={tasks.error} retry={tasks.reload} />}
    {!rowTasks.length && !rowMeetings.length && !meeting.loading && <Info text="No events in this period." />}
    {rowMeetings.map((item) => <Card key={idOf(item)}>
      <Row title={title(item)} subtitle={line(showDate(item, 'startsAt'), val(item, 'startsAt') && new Date(val(item, 'startsAt')).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), val(item, 'description'))} />
      <View style={{ padding: 10 }}><Actions request={request} reload={meeting.reload} actions={[
        ...( /^https?:\/\//i.test(val(item, 'link')) ? [{ label: 'Join meeting', open: () => void Linking.openURL(val(item, 'link')) }] : []),
        ...(manage ? [{ label: 'Edit meeting', path: `/meetings/${idOf(item)}`, method: 'PATCH' as const, fields: meetingFields, values: item },
          { label: 'Remove meeting', path: `/meetings/${idOf(item)}`, method: 'DELETE' as const, danger: true }] : []),
      ]} /></View>
    </Card>)}
    {rowTasks.map((item) => <Card key={idOf(item)}><Row title={title(item)} subtitle={line(showDate(item, 'dueDate'), val(item, 'project.name'), val(item, 'status.name'))}
      onPress={() => open({ kind: 'task', id: val(item, 'id'), projectId: val(item, 'projectId') || projectId! })} /></Card>)}
  </Scroll>;
}

export function Summary({ request, projectId, user }: Context) {
  const result = useData<Entry>(request, projectId ? `/dashboard/projects/${projectId}` : '/dashboard');
  const item = result.data;
  const counters = object(item?.stats ?? item?.counts);
  const sections = [
    ['Task status', 'tasksByStatus'], ['Task priority', 'tasksByPriority'], ['Issue status', 'issuesByStatus'],
    ['Issue severity', 'issuesBySeverity'], ['Workload', 'workload'], ['Team', 'team'],
  ];
  return <Scroll refresh={result.reload} refreshing={result.loading && !!item}>
    <Heading>{val(item, 'project.name') || 'Workspace overview'}</Heading>
    {result.loading && <Loading />}
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {item && <>
      <Card>{Object.entries(counters).filter(([, number]) => typeof number === 'number').map(([key, number]) =>
        <Row key={key} title={key.replace(/([A-Z])/g, ' $1').replace(/^./, (first) => first.toUpperCase())} subtitle={String(number)} />)}
        {user.role !== 'VIEWER' && projectId && <Row title="Time logged" subtitle={`${val(item, 'loggedMinutes') || '0'} minutes`} />}
      </Card>
      {sections.map(([header, key]) => {
        const rows = entries(item[key]);
        return rows.length ? <View style={styles.section} key={key}><Heading>{header}</Heading><Card>
          {rows.map((row, index) => <Row key={idOf(row) || index} title={name(row) || person(row.user)}
            indicator={val(row, 'color')} subtitle={line(val(row, 'count'), val(row, 'openTasks') && `${val(row, 'openTasks')} open`, val(row, 'overdueTasks') && `${val(row, 'overdueTasks')} overdue`)} />)}
        </Card></View> : null;
      })}
    </>}
  </Scroll>;
}

export function Reports({ request, projectId, go, user }: Context) {
  const [report, setReport] = useState(projectId ? 'workload' : 'projects');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [error, setError] = useState('');
  const allowed = user.permissions.includes('reports:view');
  const result = useData<unknown>(request, allowed ? '/reports/' + report : `/dashboard/projects/${projectId}`, allowed ? { projectId, ...range } : undefined);
  const rows = report === 'projects' ? entries(result.data) :
    report === 'workload' ? entries(prop(result.data, allowed ? 'rows' : 'workload')) : entries(prop(result.data, 'trend'));
  async function csv() {
    try {
      if (!await isAvailableAsync()) throw new Error('Sharing is unavailable on this device.');
      const file = new File(Paths.cache, `segue-project-report-${Date.now()}.csv`);
      const escape = (data: unknown) => {
        const text = String(data ?? '');
        return '"' + (/^[\s]*[=+@\-]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
      };
      file.write(['Project,Status,Health,Open tasks,Logged minutes',
        ...rows.map((item) => [item.name, val(item, 'status.name'), item.health, val(item, 'stats.openTasks'), item.loggedMinutes].map(escape).join(',')),
      ].join('\n'));
      try { await shareAsync(file.uri, { mimeType: 'text/csv' }); } finally { if (file.exists) file.delete(); }
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return <Scroll refresh={result.reload} refreshing={result.loading && !!result.data}>
    <Heading>{projectId ? 'Project workload' : 'Reports'}</Heading>
    {!projectId && <View style={styles.buttons}>{['projects', 'workload', 'issues'].map((key) => <Button key={key}
      label={labelize(key)} primary={report === key} onPress={() => setReport(key)} />)}</View>}
    {report !== 'projects' && allowed && <>
      <Field label="From date (YYYY-MM-DD)" value={from} onChangeText={setFrom} />
      <Field label="To date (YYYY-MM-DD)" value={to} onChangeText={setTo} />
      <Button label="Apply date range" onPress={() => setRange({ from, to })} />
    </>}
    {report === 'projects' && !!rows.length && <Button label="Share CSV" onPress={() => void csv()} />}
    {result.loading && <Loading />}
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {error && <Info text={error} error />}
    {!!result.data && !rows.length && <Info text="No report rows for this period." />}
    <Card>{rows.map((item, index) => <Row key={idOf(item) || index}
      title={name(item) || person(item.user) || showDate(item, 'week') || showDate(item, 'date') || 'Weekly issues'}
      subtitle={line(val(item, 'status.name'), labelize(val(item, 'health')),
        item.openTasks !== undefined && `${item.openTasks} open tasks`,
        item.loggedMinutes !== undefined && `${item.loggedMinutes} minutes logged`,
        item.utilization !== undefined && `${item.utilization}% utilization`,
        item.created !== undefined && `${item.created} created, ${item.resolved} resolved`)}
      onPress={item.id && report === 'projects' ? () => go(projectPath(idOf(item), 'overview')) : undefined} />)}</Card>
  </Scroll>;
}

export function TaskEditor({ request, user, taskId, projectId, go }: Context & { taskId: string }) {
  const path = `/tasks/${taskId}`;
  const result = useData<Entry>(request, path);
  const item = result.data;
  const fields: FieldSpec[] = [{ key: 'title', label: 'Task title', required: true }, description,
    lookup('statusId', 'Status', 'TASK_STATUS'), lookup('priorityId', 'Priority', 'PRIORITY'),
    date('startDate', 'Start date'), date('dueDate', 'Due date'), { key: 'estimatedHours', label: 'Estimated hours', kind: 'number', nullable: true },
    { key: 'progress', label: 'Progress percent', kind: 'number' }, projectMembers(projectId!, true),
    { key: 'taskListId', label: 'Group', nullable: true, source: { path: '/task-lists', query: { projectId } } },
    { key: 'milestoneId', label: 'Milestone', nullable: true, source: { path: '/milestones', query: { projectId } } }];
  const related = entries(item?.subtasks);
  const dependencies = entries(item?.predecessors);
  const taskOption: FieldSpec = { key: 'predecessorId', label: 'Predecessor', required: true, source: { path: '/tasks', query: { projectId, limit: 100 } } };
  return <Scroll refresh={result.reload} refreshing={result.loading && !!item}>
    {result.loading && !item && <Loading />}
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {item && <>
      <Heading>{title(item)}</Heading>
      <Card><Row title={line(val(item, 'status.name'), val(item, 'priority.name'))}
        subtitle={line(val(item, 'description'), entries(item.assignees).map(person).join(', '), showDate(item, 'dueDate'))} /></Card>
      <Actions request={request} reload={result.reload} actions={[
        ...(item.canEdit ? [
          { label: 'Edit task', path, method: 'PATCH' as const, fields, values: { ...item, assigneeIds: entries(item.assignees).map((row) => row.id) } },
          { label: 'Add subtask', path: '/tasks', fields: fields.slice(0, 2), body: { projectId, parentId: taskId } },
          { label: 'Add dependency', path: path + '/dependencies', fields: [taskOption, choice('type', 'Type', ['FS', 'SS', 'FF', 'SF'])], values: { type: 'FS' } },
          { label: 'Delete task', path, method: 'DELETE' as const, danger: true, success: () => go(projectPath(projectId!)) },
        ] : []),
        { label: 'Comments', open: () => go(path + '/comments') },
        ...(user.role !== 'VIEWER' ? [{ label: 'Custom fields', open: () => go(path + '/custom-fields?projectId=' + projectId) }] : []),
      ]} />
      {!!related.length && <><Heading>Subtasks</Heading><Card>{related.map((row) => <Row key={idOf(row)}
        title={title(row)} subtitle={val(row, 'status.name')} onPress={() => go(projectPath(projectId!) + '?taskId=' + idOf(row))} />)}</Card></>}
      {!!dependencies.length && <><Heading>Dependencies</Heading>{dependencies.map((row) => <Card key={idOf(row)}>
        <Row title={val(row, 'predecessor.title')} subtitle={val(row, 'type')} />
        {!!item.canEdit && <Actions request={request} reload={result.reload} actions={[{
          label: 'Remove dependency', path: path + '/dependencies/' + idOf(row), method: 'DELETE', danger: true,
        }]} />}
      </Card>)}</>}
    </>}
  </Scroll>;
}
