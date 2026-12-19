import { useState } from 'react';
import { Appearance, View } from 'react-native';
import { useData } from './data';
import { projectPath } from './links';
import { Actions, Collection, choice, entries, idOf, labelize, line, lookup, person, prop, showDate, val,
  type Action, type Entry, type FieldSpec } from './native-data';
import type { Context } from './planning';
import { Scroll } from './screens';
import { Button, Card, Heading, Info, Loading, Row, styles } from './ui';

export function Organization({ request, user }: Context) {
  const data = useData<Entry>(request, '/organization');
  const fields: FieldSpec[] = [{ key: 'name', label: 'Organization name', required: true },
    { key: 'logoUrl', label: 'Logo URL', nullable: true }, { key: 'primaryColor', label: 'Primary color', nullable: true },
    { key: 'timezone', label: 'Time zone' }, { key: 'weekStartsOn', label: 'Week start (0–6)', kind: 'number' },
    { key: 'workingHoursPerDay', label: 'Hours per workday', kind: 'number' }];
  return <Scroll refresh={data.reload} refreshing={data.loading && !!data.data}>
    <Heading>Organization</Heading>
    {data.loading && <Loading />}
    {data.error && <Info text={data.error} error retry={data.reload} />}
    {data.data && <>
      <Card><Row title={val(data.data, 'name')} subtitle={line(val(data.data, 'timezone'), `${val(data.data, 'workingHoursPerDay')} hours per workday`)} /></Card>
      {user.permissions.includes('org:manage') && <Actions request={request} reload={data.reload} actions={[
        { label: 'Edit organization', path: '/organization', method: 'PATCH', fields, values: data.data },
      ]} />}
    </>}
  </Scroll>;
}

const lookupTypes = ['PROJECT_STATUS', 'TASK_STATUS', 'ISSUE_STATUS', 'PRIORITY', 'ISSUE_SEVERITY'];
export function Workflow({ request, user }: Context) {
  const [type, setType] = useState(lookupTypes[1]);
  const lookupData = useData<Entry[]>(request, '/lookups', { type });
  const edit = user.permissions.includes('lookups:manage');
  const fields: FieldSpec[] = [{ key: 'name', label: 'Name', required: true }, { key: 'color', label: 'Hex color', required: true },
    ...(type.endsWith('_STATUS') ? [choice('category', 'Category', ['OPEN', 'IN_PROGRESS', 'CLOSED'])] : []),
    { key: 'isDefault', label: 'Default option', kind: 'boolean' }];
  function move(row: Entry, delta: number) {
    const ids = (lookupData.data ?? []).map((item) => String(item.id));
    const index = ids.indexOf(String(row.id));
    if (index + delta < 0 || index + delta >= ids.length) return;
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    void request('/lookups/reorder', 'PATCH', { type, ids }).then(lookupData.reload);
  }
  return <Collection key={type + JSON.stringify(lookupData.data?.map((row) => row.id))} title="Workflow" request={request} path="/lookups"
    query={{ type }} itemTitle={(row) => val(row, 'name')} itemSummary={(row) => line(labelize(val(row, 'category')), row.isDefault ? 'Default' : '')}
    actions={[...lookupTypes.map((key) => ({ label: labelize(key), open: () => setType(key) })),
      ...(edit ? [{ label: 'Add option', path: '/lookups', fields, body: { type }, success: lookupData.reload }] : [])]}
    rowActions={edit ? (row) => [
      { label: 'Edit', path: `/lookups/${idOf(row)}`, method: 'PATCH', fields, values: row },
      { label: 'Move up', open: () => move(row, -1) }, { label: 'Move down', open: () => move(row, 1) },
      { label: 'Delete option', path: `/lookups/${idOf(row)}`, method: 'DELETE', danger: true, success: lookupData.reload },
    ] : undefined} />;
}

const adminFields: FieldSpec[] = [
  { key: 'firstName', label: 'First name', required: true }, { key: 'lastName', label: 'Last name', required: true },
  { key: 'email', label: 'Email', required: true },
];

export function PlatformOverview({ request, go, user, sessionChanged }: Context) {
  const summary = useData<Entry>(request, '/platform/overview');
  const settings = useData<Entry>(request, '/platform/settings');
  return <Scroll refresh={() => { summary.reload(); settings.reload(); }} refreshing={summary.loading}>
    <Heading>Platform console</Heading>
    {summary.loading && <Loading />}
    {summary.error && <Info text={summary.error} error retry={summary.reload} />}
    <Card>{Object.entries(summary.data ?? {}).filter(([, value]) => typeof value === 'number').map(([key, value]) =>
      <Row key={key} title={labelize(key.replace(/[A-Z]/g, (letter) => ' ' + letter))} subtitle={String(value)} />)}</Card>
    <Actions request={request} reload={settings.reload} actions={[
      { label: 'Organizations', open: () => go('/platform/organizations') }, { label: 'Root admins', open: () => go('/platform/admins') },
      { label: 'Feedback', open: () => go('/platform/feedback') }, { label: 'Invitations', open: () => go('/platform/invitations') },
      ...(user.organization ? [{ label: 'Leave organization workspace', path: '/platform/workspace', method: 'DELETE' as const,
        success: () => { void sessionChanged(); } }] : []),
      ...(settings.data ? [{ label: 'Authentication settings', path: '/platform/settings', method: 'PATCH' as const,
        fields: [{ key: 'twoFactorRequired', label: 'Require two-factor authentication', kind: 'boolean' as const }], values: settings.data }] : []),
    ]} />
  </Scroll>;
}

export function Organizations({ request, go }: Context) {
  return <Collection title="Organizations" request={request} path="/platform/organizations" paged searchable
    itemTitle={(row) => val(row, 'name')} itemSummary={(row) => line(row.isActive ? 'Active' : 'Inactive', `${val(row, '_count.users')} people`, `${val(row, '_count.projects')} projects`)}
    open={(row) => go('/platform/organizations/' + idOf(row))}
    actions={[{
      label: 'Create organization', path: '/platform/organizations',
      fields: [{ key: 'name', label: 'Organization name', required: true }, ...adminFields],
      transform: ({ name, ...coordinator }) => ({ name, coordinator }),
    }]} />;
}

export function PlatformOrganization({ request, id, sessionChanged, go }: Context & { id: string }) {
  const path = '/platform/organizations/' + id;
  const result = useData<Entry>(request, path);
  const data = result.data;
  return <Scroll refresh={result.reload} refreshing={result.loading && !!data}>
    {result.loading && !data && <Loading />}
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {data && <>
      <Heading>{val(data, 'name')}</Heading>
      <Actions request={request} reload={result.reload} actions={[
        { label: 'Open workspace', path: '/platform/workspace/' + id, success: () => { void sessionChanged(); } },
        { label: 'Edit organization', path, method: 'PATCH', fields: [{ key: 'name', label: 'Name', required: true },
          { key: 'isActive', label: 'Active', kind: 'boolean' }], values: data },
        { label: 'Invite coordinator', path: path + '/coordinators', fields: adminFields },
        { label: 'Delete organization', path, method: 'DELETE', danger: true, success: () => go('/platform/organizations') },
      ]} />
      <Heading>People</Heading>
      {entries(data.people).map((row) => <Card key={idOf(row)}>
        <Row title={person(row)} subtitle={line(labelize(val(row, 'role')), val(row, 'email'))} />
        <View style={{ padding: 10 }}><Actions request={request} reload={result.reload} actions={[
          { label: 'Change role', path: `${path}/users/${idOf(row)}/role`, method: 'PATCH',
            fields: [choice('role', 'Role', ['PROJECT_COORDINATOR', 'MEMBER', 'VIEWER'])], values: row },
          { label: 'Reset password', path: `${path}/users/${idOf(row)}/reset-password`,
            fields: [{ key: 'password', label: 'New password', kind: 'password', required: true }] },
          { label: 'Reset two-factor authentication', path: `${path}/users/${idOf(row)}/reset-two-factor`, danger: true },
        ]} /></View>
      </Card>)}
    </>}
  </Scroll>;
}

export function PlatformAdmins({ request }: Context) {
  const path = '/platform/admins';
  return <Collection title="Root admins" request={request} path={path} itemTitle={person}
    itemSummary={(row) => line(val(row, 'email'), row.isActive ? 'Active' : 'Inactive')}
    actions={[{ label: 'Invite administrator', path, fields: adminFields }]}
    rowActions={(row) => [
      { label: row.isActive ? 'Deactivate' : 'Activate', path: path + '/' + idOf(row), method: 'PATCH', body: { isActive: !row.isActive }, danger: Boolean(row.isActive) },
      { label: 'Reset password', path: `${path}/${idOf(row)}/reset-password`, fields: [{ key: 'password', label: 'New password', kind: 'password', required: true }] },
      { label: 'Reset two-factor authentication', path: `${path}/${idOf(row)}/reset-two-factor`, danger: true },
    ]} />;
}

export function Feedback({ request, admin }: Context & { admin?: boolean }) {
  const path = '/platform/feedback';
  const [status, setStatus] = useState('open');
  const [sent, setSent] = useState(false);
  if (!admin) return <Scroll>
    <Heading>Feedback</Heading>
    {sent && <Info text="Your feedback was sent." />}
    <Actions request={request} actions={[{ label: 'Send feedback', path: '/feedback',
      fields: [{ key: 'body', label: 'Feedback', kind: 'detail', required: true, maxLength: 1000 }], success: () => setSent(true) }]} />
  </Scroll>;
  return <Collection title="Feedback inbox" request={request} path={path} paged query={{ status }}
    itemTitle={(row) => val(row, 'body')} itemSummary={(row) => line(person(row.author), showDate(row, 'createdAt'))}
    actions={['open', 'resolved', 'all'].map((value) => ({ label: labelize(value), open: () => setStatus(value) }))}
    rowActions={(row) => [
      { label: row.resolvedAt ? 'Reopen' : 'Resolve', path: path + '/' + idOf(row), method: 'PATCH', body: { resolved: !row.resolvedAt } },
      { label: 'Remove feedback', path: path + '/' + idOf(row), method: 'DELETE', danger: true },
    ]} />;
}

export function AppearanceSettings() {
  const [theme, setTheme] = useState<'light' | 'dark' | 'auto'>('auto');
  return <Scroll><Heading>Appearance</Heading><View style={styles.buttons}>
    {(['auto', 'light', 'dark'] as const).map((mode) => <Button key={mode} label={mode === 'auto' ? 'System' : labelize(mode)}
      primary={theme === mode} onPress={() => { setTheme(mode); Appearance.setColorScheme(mode === 'auto' ? 'unspecified' : mode); }} />)}
  </View></Scroll>;
}

const lookupAction: Record<string, string> = { SET_STATUS: 'TASK_STATUS', SET_PRIORITY: 'PRIORITY', STATUS_CHANGED: 'TASK_STATUS', PRIORITY_CHANGED: 'PRIORITY' };
const automationActions = ['SET_STATUS', 'SET_PRIORITY', 'ASSIGN_USER', 'MOVE_TO_GROUP', 'SET_DUE_IN_DAYS', 'NOTIFY_USER', 'NOTIFY_ASSIGNEES', 'NOTIFY_CREATOR'];
const triggers = ['ITEM_CREATED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'ASSIGNEE_ADDED'];

export function Automations({ request, projectId }: Context) {
  const [trigger, setTrigger] = useState(triggers[0]);
  const [action, setAction] = useState(automationActions[0]);
  const path = projectPath(projectId!, 'automations');
  function parameter(type: string, key: string, required: boolean): FieldSpec[] {
    const label = required ? 'Action value' : 'Trigger value (optional)';
    if (lookupAction[type]) return [{ ...lookup(key, label, lookupAction[type]), required, nullable: !required }];
    if (['ASSIGN_USER', 'NOTIFY_USER', 'ASSIGNEE_ADDED'].includes(type)) return [{
      key, label, required, nullable: !required, source: {
        path: projectPath(projectId!, 'members'), name: (row) => person(row.user), value: (row) => val(row, 'user.id'),
      },
    }];
    if (type === 'MOVE_TO_GROUP') return [{ key, label, required, source: { path: '/task-lists', query: { projectId } } }];
    if (type === 'SET_DUE_IN_DAYS') return [{ key, label: 'Days from today', required: true }];
    return [];
  }
  return <Collection title="Automations" request={request} path={path} itemTitle={(row) => val(row, 'name')}
    itemSummary={(row) => line(labelize(val(row, 'trigger')), labelize(val(row, 'action')), row.isActive ? 'On' : 'Off')}
    header={<View style={styles.section}>
      <Heading>When</Heading><View style={styles.buttons}>{triggers.map((item) => <Button key={item}
        label={labelize(item)} primary={trigger === item} onPress={() => setTrigger(item)} />)}</View>
      <Heading>Then</Heading><View style={styles.buttons}>{automationActions.map((item) => <Button key={item}
        label={labelize(item)} primary={action === item} onPress={() => setAction(item)} />)}</View>
    </View>}
    actions={[{ label: 'Create rule', path, body: { trigger, action, isActive: true },
      fields: [{ key: 'name', label: 'Rule name', required: true }, ...parameter(trigger, 'triggerValue', false), ...parameter(action, 'actionValue', true)] }]}
    rowActions={(row) => [
      { label: 'Edit rule', path: `/automations/${idOf(row)}`, method: 'PATCH',
        fields: [{ key: 'name', label: 'Rule name', required: true }, ...parameter(val(row, 'trigger'), 'triggerValue', false),
          ...parameter(val(row, 'action'), 'actionValue', true)], values: row },
      { label: row.isActive ? 'Turn off' : 'Turn on', path: `/automations/${idOf(row)}`, method: 'PATCH', body: { isActive: !row.isActive } },
      { label: 'Delete rule', path: `/automations/${idOf(row)}`, method: 'DELETE', danger: true },
    ]} />;
}

const customTypes = ['TEXT', 'NUMBER', 'DROPDOWN', 'CHECKBOX', 'DATE', 'LINK', 'TAGS', 'RATING'];
const customFields = [{ key: 'name', label: 'Field name', required: true }, choice('type', 'Type', customTypes),
  { key: 'choices', label: 'Dropdown choices (one per line)', kind: 'detail' as const }];
function fieldChoices(value: unknown) {
  return String(value ?? '').split('\n').map((label) => label.trim()).filter(Boolean).map((label) => ({ label, color: '#075CB8' }));
}

export function CustomFields({ request, projectId, taskId }: Context & { taskId?: string }) {
  const path = projectPath(projectId!, 'custom-fields');
  const task = useData<Entry>(request, taskId ? '/tasks/' + taskId : projectPath(projectId!));
  const valueFor = (row: Entry): unknown => {
    const current = entries(task.data?.customValues).find((item) => item.fieldId === row.id);
    const value = current?.value;
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return value; }
  };
  const fieldActions = (row: Entry): Action[] => {
    if (!taskId) return prop(task.data, 'access.canManage') ? [
      { label: 'Rename', path: `/custom-fields/${idOf(row)}`, method: 'PATCH', fields: customFields.slice(0, 1), values: row },
      { label: 'Delete field', path: `/custom-fields/${idOf(row)}`, method: 'DELETE', danger: true },
    ] : [];
    if (!task.data?.canEdit) return [];
    const type = val(row, 'type');
    const options = type === 'DROPDOWN' ? entries(row.options).map((item) => ({ id: String(item.id), label: val(item, 'label') })) : undefined;
    const kind = type === 'NUMBER' || type === 'RATING' ? 'number' : type === 'DATE' ? 'date' : type === 'CHECKBOX' ? 'boolean' : undefined;
    const current = valueFor(row);
    return [{
      label: 'Set value', path: `/tasks/${taskId}/custom-fields/${idOf(row)}`, method: 'PUT',
      fields: [{ key: 'value', label: val(row, 'name'), kind, nullable: true, options }],
      values: { value: Array.isArray(current) ? current.join(', ') : current },
      transform: ({ value }) => ({ value: type === 'TAGS' && typeof value === 'string'
        ? value.split(',').map((tag) => tag.trim()).filter(Boolean) : value }),
      success: task.reload,
    }];
  };
  return <Collection title="Custom fields" request={request} path={path} itemTitle={(row) => val(row, 'name')}
    itemSummary={(row) => {
      const value = valueFor(row);
      return line(labelize(val(row, 'type')), row.type === 'DROPDOWN'
        ? val(entries(row.options).find((option) => option.id === value), 'label')
        : Array.isArray(value) ? value.join(', ') : value);
    }}
    actions={!taskId && prop(task.data, 'access.canManage') ? [{ label: 'Add field', path, fields: customFields,
      values: { type: 'TEXT' }, transform: ({ choices, ...body }) => body.type === 'DROPDOWN'
        ? { ...body, options: fieldChoices(choices) } : body }] : []}
    rowActions={fieldActions} />;
}
