import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { Request } from './api';
import { RecoveryCodes, SetupDetails, type Setup } from './auth';
import { useData } from './data';
import { origin } from './links';
import { dateKey, type Query } from './model';
import { Actions, Collection, choice, entries, idOf, labelize, line, person, prop, showDate, val, type Action, type Entry, type FieldSpec } from './native-data';
import type { Context } from './planning';
import { Scroll } from './screens';
import { Button, Card, Field, Heading, Info, Loading, Row, styles } from './ui';

export async function selectPhoto() {
  const image = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
  if (image.canceled) return;
  const asset = image.assets[0];
  const blob = await (await fetch(asset.uri)).blob();
  if (blob.size > 5 * 1024 * 1024) throw new Error('Choose an image under 5 MB.');
  const type = asset.mimeType || blob.type;
  if (!/^image\//.test(type)) throw new Error('Choose a supported image file.');
  return blob.slice(0, blob.size, type);
}

export function Messages({ request, go }: Context) {
  return <Collection title="Messages" request={request} path="/messages/conversations"
    itemTitle={(item) => person(item.other)}
    itemSummary={(item) => line(val(item, 'lastMessage.body'), item.unread ? `${item.unread} unread` : '')}
    open={(item) => go(`/messages/${idOf(item)}?name=${encodeURIComponent(person(item.other))}`)}
    actions={[{
      label: 'New message', path: '/messages/conversations',
      fields: [{ key: 'userId', label: 'Recipient', required: true, source: { path: '/messages/contacts' } }],
      success: (item) => go(`/messages/${idOf(item)}?name=${encodeURIComponent(person(prop(item, 'other')))}`),
    }]} />;
}

export function Discussion({ request, user, target, id, name }: Context & {
  target: 'task' | 'issue' | 'conversation'; id: string; name?: string;
}) {
  const chat = target === 'conversation';
  const resource = chat ? '/messages' : '/comments';
  const conversation = `/messages/conversations/${id}`;
  const path = chat ? conversation + '/messages' : '/comments';
  const query: Query = chat ? { conversationId: id } : { [target === 'task' ? 'taskId' : 'issueId']: id };
  const result = useData<unknown>(request, path, chat ? undefined : query);
  const [earlier, setEarlier] = useState<Entry[]>([]);
  const [hasMore, setHasMore] = useState<boolean>();
  const [body, setBody] = useState('');
  const subject = useData<Entry>(request, `/${target === 'task' ? 'tasks' : 'issues'}/${id}`, undefined, !chat);
  const projectId = val(subject.data, 'projectId');
  const team = useData<Entry[]>(request, `/projects/${encodeURIComponent(projectId)}/members`, undefined, !!projectId && !chat);
  const mentionQuery = /(^|\s)@([\p{L}\p{N}'.-]*(?: [\p{L}\p{N}'.-]*)?)$/u.exec(body);
  const mentionMatches = mentionQuery ? entries(team.data).map((row) => person(row.user)).filter((name) =>
    name && name.toLowerCase().includes(mentionQuery[2].toLowerCase())).slice(0, 6) : [];
  const [attachments, setAttachments] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = [...new Map([...earlier, ...entries(result.data)].map((row) => [val(row, 'id'), row])).values()];

  useEffect(() => {
    if (!chat) return;
    const read = () => { void request(conversation + '/read', 'POST').catch(() => undefined); };
    read();
    const timer = setInterval(() => { result.reload(); read(); }, 12000);
    return () => clearInterval(timer);
  }, [chat, conversation, request, result.reload]);

  async function perform(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <Scroll refresh={result.reload} refreshing={result.loading && !!result.data}>
    <Heading>{name || (chat ? 'Conversation' : 'Comments')}</Heading>
    {result.loading && !result.data && <Loading />}
    {result.error && <Info error text={result.error} retry={result.reload} />}
    {chat && (hasMore ?? prop(result.data, 'hasMore')) ? <Button label="Load earlier messages" disabled={busy} onPress={() => void perform(async () => {
      const response = await request<{ data: Entry[]; hasMore: boolean }>(path, 'GET', undefined, { before: val(rows[0], 'id') });
      setEarlier((previous) => [...response.data, ...previous]);
      setHasMore(response.hasMore);
    })} /> : null}
    {rows.map((item) => {
      const recordId = idOf(item);
      const own = chat ? item.senderId === user.id : val(item, 'author.id') === user.id;
      const itemPath = path + '/' + recordId;
      return <Card key={recordId}>
        <Row title={chat ? own ? 'You' : name || 'Message' : person(item.author)}
          subtitle={line(showDate(item, 'createdAt'), item.deletedAt ? 'Removed' : val(item, 'body'))} />
        {!item.deletedAt && entries(item.attachments).map((image) => <View key={idOf(image)} style={{ padding: 12 }}>
          <Image source={{ uri: origin + '/api' + resource + '/images/' + idOf(image) }} resizeMode="contain"
            accessibilityLabel="Attached image" style={{ height: 180, width: '100%' }} />
          {!chat && own && <Actions request={request} reload={result.reload} actions={[{
            label: 'Remove image', path: itemPath + '/images/' + idOf(image), method: 'DELETE', danger: true,
          }]} />}
        </View>)}
        {own && !item.deletedAt && <View style={{ padding: 10 }}><Actions request={request} reload={result.reload} actions={[
          { label: 'Edit', path: itemPath, method: 'PATCH', fields: [{ key: 'body', label: 'Text', kind: 'detail', required: true }], values: item },
          { label: 'Remove', path: itemPath, method: 'DELETE', danger: true },
        ]} /></View>}
      </Card>;
    })}
    {error && <Info text={error} error />}
    <Field label={chat ? 'Message' : 'Comment'} value={body} onChangeText={setBody} multiline />
    {!!mentionMatches.length && mentionQuery && <View style={styles.buttons}>{[...new Set(mentionMatches)].map((member) =>
      <Button key={member} label={`@${member}`} onPress={() => setBody(body.slice(0, mentionQuery.index) + mentionQuery[1] + '@' + member + ' ')} />)}
    </View>}
    <View style={styles.buttons}>
      <Button label="Attach photo" disabled={busy || attachments.length >= 4} onPress={() => void perform(async () => {
        const image = await selectPhoto();
        if (!image) return;
        const uploaded = await request<{ id: string }>(resource + '/images', 'POST', image, query);
        setAttachments((current) => [...current, uploaded.id]);
      })} />
      <Button label={busy ? 'Working…' : 'Send'} primary disabled={busy || (!body.trim() && !attachments.length)} onPress={() => void perform(async () => {
        await request(path, 'POST', { ...(chat ? {} : query), body: body.trim(), attachmentIds: attachments });
        setBody('');
        setAttachments([]);
        result.reload();
      })} />
    </View>
    {attachments.map((attachment, index) => <Button key={attachment} label={`Remove photo ${index + 1}`} disabled={busy}
      onPress={() => void perform(async () => {
        await request(resource + '/images/' + encodeURIComponent(attachment), 'DELETE');
        setAttachments((current) => current.filter((key) => key !== attachment));
      })} />)}
  </Scroll>;
}

const nameFields: FieldSpec[] = [{ key: 'firstName', label: 'First name', required: true },
  { key: 'lastName', label: 'Last name', required: true }, { key: 'jobTitle', label: 'Job title', nullable: true }];

export function Profile({ request, user, sessionChanged }: Context) {
  const personData = useData<Entry>(request, '/auth/me');
  const status = useData<Entry>(request, '/auth/two-factor');
  const [setup, setSetup] = useState<Setup>();
  const [codes, setCodes] = useState<string[]>();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Scroll refresh={() => { personData.reload(); status.reload(); }} refreshing={personData.loading}>
    <Heading>Profile and security</Heading>
    <Card><Row title={person(personData.data ?? user)} subtitle={user.email} /></Card>
    {error && <Info error text={error} />}
    <Actions request={request} reload={personData.reload} actions={[
      { label: 'Edit profile', path: '/users/me', method: 'PATCH', fields: nameFields, values: personData.data ?? objectUser(user) },
      { label: 'Change password', path: '/users/me/password', fields: [
        { key: 'currentPassword', label: 'Current password', kind: 'password', required: true },
        { key: 'newPassword', label: 'New password', kind: 'password', required: true },
      ] },
      { label: 'Remove profile photo', path: '/users/me/photo', method: 'DELETE', danger: true },
    ]} />
    <Button label="Change profile photo" disabled={busy} onPress={() => void run(async () => {
      const photo = await selectPhoto();
      if (photo) await request('/users/me/photo', 'POST', photo);
    })} />
    <Heading>Two-factor authentication</Heading>
    {status.error && <Info text={status.error} error retry={status.reload} />}
    {status.loading && <Loading />}
    {codes ? <RecoveryCodes codes={codes} done={() => { setCodes(undefined); status.reload(); }} /> : setup ? <>
      <SetupDetails setup={setup} />
      <Field label="Authenticator code" value={code} onChangeText={setCode} keyboardType="number-pad" />
      <Button label="Enable" disabled={busy || !code.trim()} onPress={() => void run(async () => {
        const response = await request<{ recoveryCodes: string[] }>('/auth/two-factor/enable/confirm', 'POST', { code: code.trim() });
        setSetup(undefined); setCode(''); setCodes(response.recoveryCodes);
      })} />
    </> : status.data && <>
      <Info text={status.data.enabled ? 'Two-factor authentication is enabled.' : 'Two-factor authentication is disabled.'} />
      {status.data.enabled ? <Actions request={request} reload={status.reload} actions={[
        { label: 'Regenerate recovery codes', path: '/auth/two-factor/recovery-codes',
          fields: [{ key: 'code', label: 'Authenticator code', required: true }],
          success: (item) => setCodes((prop(item, 'recoveryCodes') ?? []) as string[]) },
        ...(!status.data.required ? [{ label: 'Disable two-factor authentication', path: '/auth/two-factor/disable',
          fields: [{ key: 'code', label: 'Authenticator code', required: true }] }] : []),
      ]} /> : <Button label="Set up an authenticator" disabled={busy} onPress={() => void run(async () => {
        setSetup(await request<Setup>('/auth/two-factor/enable', 'POST'));
      })} />}
    </>}
    <Button label="Refresh account" onPress={() => void run(sessionChanged)} />
  </Scroll>;
}

function objectUser(user: Context['user']): Entry { return { ...user }; }

const userRoles = ['MEMBER', 'VIEWER'];
const inviteFields: FieldSpec[] = [{ key: 'email', label: 'Email', required: true },
  { key: 'firstName', label: 'First name' }, { key: 'lastName', label: 'Last name' },
  { key: 'jobTitle', label: 'Job title' }, choice('role', 'Role', userRoles)];

export function People({ request, user, go, settings }: Context & { settings?: boolean }) {
  const manage = user.permissions.includes('users:manage');
  const fields = [...nameFields, choice('role', 'Role', userRoles), { key: 'isActive', label: 'Active account', kind: 'boolean' as const }];
  return <Collection title={settings ? 'Users' : 'People'} request={request} path="/users" paged searchable
    itemTitle={person} itemSummary={(row) => line(val(row, 'jobTitle'), labelize(val(row, 'role')), row.isActive === false ? 'Inactive' : '')}
    open={(row) => go('/people/' + idOf(row))}
    actions={settings && user.permissions.includes('users:invite') ? [
      { label: 'Invite someone', path: '/invitations', fields: inviteFields, values: { role: 'MEMBER' } },
      { label: 'Invitations', open: () => go('/settings/invitations') },
    ] : []}
    rowActions={settings && manage ? (row) => [
      { label: 'Edit account', path: '/users/' + idOf(row), method: 'PATCH', fields: row.role === 'PROJECT_COORDINATOR'
        ? fields.filter((field) => field.key !== 'role') : fields, values: row },
      { label: 'Reset password', path: '/users/' + idOf(row) + '/reset-password', fields: [{ key: 'password', label: 'New password', kind: 'password', required: true }] },
      { label: 'Reset two-factor authentication', path: '/users/' + idOf(row) + '/reset-two-factor', danger: true },
      ...(row.id !== user.id && row.role !== 'PROJECT_COORDINATOR' ? [{
        label: 'Remove account', path: '/users/' + idOf(row), method: 'DELETE' as const, danger: true,
        fields: [{ key: 'transferTo', label: 'Transfer assigned work to', source: { path: '/users', query: { isActive: true, limit: 100 } } }],
      }] : []),
    ] : undefined} />;
}

export function PersonDetails({ request, id }: Context & { id: string }) {
  const result = useData<Entry>(request, '/users/' + id + '/details');
  const item = result.data;
  return <Scroll refresh={result.reload} refreshing={result.loading && !!item}>
    {result.loading && <Loading />}
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {item && <>
      <Heading>{person(item.user ?? item)}</Heading>
      <Info text={line(val(item, 'user.jobTitle'), val(item, 'user.email'), labelize(val(item, 'user.role'))) || 'Team member'} />
      {['projects', 'tasks', 'issues', 'activities', 'recentTasks', 'recentIssues', 'recentActivity'].map((key) => {
        const rows = entries(item[key]);
        return rows.length ? <View key={key} style={styles.section}>
          <Heading>{labelize(key.replace(/[A-Z]/g, (letter) => ' ' + letter))}</Heading>
          <Card>{rows.map((row, index) => <Row key={idOf(row) || index}
            title={val(row, 'name') || val(row, 'title') || val(row, 'description') || val(row, 'action')}
            subtitle={line(val(row, 'status.name'), showDate(row, 'dueDate'))} />)}</Card>
        </View> : null;
      })}
    </>}
  </Scroll>;
}

export function Invitations({ request, user }: Context) {
  const root = user.role === 'ROOT' && !user.organization;
  const path = root ? '/platform/invitations' : '/invitations';
  const [status, setStatus] = useState('pending');
  return <Collection title="Invitations" request={request} path={path} query={{ status }} paged
    itemTitle={(row) => val(row, 'email')} itemSummary={(row) => line(val(row, 'status'), val(row, 'organization.name'), showDate(row, 'expiresAt'))}
    actions={[...['pending', 'accepted', 'revoked', 'all'].map((value) => ({ label: labelize(value), open: () => setStatus(value) })),
      ...(!root ? [{ label: 'Invite someone', path, fields: inviteFields, values: { role: 'MEMBER' } }] : [])]}
    rowActions={(row) => row.status === 'pending' ? [
      { label: 'Resend', path: `${path}/${idOf(row)}/resend` }, { label: 'Cancel invitation', path: path + '/' + idOf(row), method: 'DELETE', danger: true },
    ] : []} />;
}

export function GoalHistory({ request, user }: Context) {
  const [date, setDate] = useState('');
  const [applied, setApplied] = useState('');
  return <Collection title="Daily goal history" request={request} path="/daily-goals" query={{ date: applied }} paged
    itemTitle={(row) => person(row.user) || row.date as string}
    itemSummary={(row) => line(showDate(row, 'date'), entries(row.goals).map((goal) => `${goal.done ? '✓ ' : ''}${goal.text}`).join(', '), val(row, 'update'))}
    header={<Field label="Filter date (YYYY-MM-DD)" value={date} maxLength={10} onChangeText={setDate} />}
    actions={[{ label: 'Apply date', open: () => setApplied(date) },
      { label: 'Today', open: () => { const today = dateKey(new Date(), user.organization?.timezone); setDate(today); setApplied(today); } },
      { label: 'All days', open: () => { setDate(''); setApplied(''); } }]} />;
}

export function TimeReview({ request, user, projectId, go }: Context) {
  const approver = user.permissions.includes('timesheets:approve');
  const [filter, setFilter] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [dates, setDates] = useState({ from: '', to: '' });
  const totals = useData<Entry>(request, '/time-entries/summary', { projectId, mine: !approver, ...(filter ? { approvalStatus: filter } : {}), ...range });
  const fields: FieldSpec[] = [
    { key: 'date', kind: 'date', label: 'Date', required: true }, { key: 'minutes', kind: 'number', label: 'Minutes', required: true },
    { key: 'notes', kind: 'detail', label: 'Notes', nullable: true }, { key: 'isBillable', kind: 'boolean', label: 'Billable' },
  ];
  return <Collection title={`Time entries · ${val(totals.data, 'totalMinutes') || '0'} min`} request={request} path="/time-entries" paged
    query={{ projectId, mine: !approver, ...(filter ? { approvalStatus: filter } : {}), ...range }}
    header={<View style={styles.section}>
      <Field label="From date (YYYY-MM-DD)" value={dates.from} maxLength={10} onChangeText={(from) => setDates({ ...dates, from })} />
      <Field label="To date (YYYY-MM-DD)" value={dates.to} maxLength={10} onChangeText={(to) => setDates({ ...dates, to })} />
      <Button label="Apply date range" onPress={() => setRange(dates)} />
    </View>}
    itemTitle={(row) => val(row, 'task.title') || val(row, 'issue.title') || val(row, 'project.name')}
    itemSummary={(row) => line(showDate(row, 'date'), person(row.user), `${val(row, 'minutes')} min`, labelize(val(row, 'approvalStatus')), row.isBillable ? 'Billable' : '', val(row, 'notes'))}
    actions={[
      ...['', 'PENDING', 'APPROVED', 'REJECTED'].map((value) => ({ label: labelize(value) || 'All entries', open: () => setFilter(value) })),
      { label: 'My timesheet', open: () => go('/timesheets/mine') },
      { label: 'Clear date range', open: () => setRange({ from: '', to: '' }) },
    ]}
    rowActions={(row) => [
      ...(approver && row.approvalStatus === 'PENDING' ? ['APPROVED', 'REJECTED'].map((status) => ({
        label: status === 'APPROVED' ? 'Approve' : 'Reject', path: `/time-entries/${idOf(row)}/review`, body: { status },
      })) : []),
      ...(val(row, 'userId') === user.id && row.approvalStatus !== 'APPROVED' ? [
        { label: 'Edit entry', path: `/time-entries/${idOf(row)}`, method: 'PATCH' as const, fields, values: row, success: totals.reload },
        { label: 'Delete entry', path: `/time-entries/${idOf(row)}`, method: 'DELETE' as const, danger: true, success: totals.reload },
      ] : []),
    ]} />;
}

export function WorkspaceSearch({ request, user, go }: Context) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const projects = useData<unknown>(request, '/projects', { search: term, limit: 15 }, !!term);
  const tasks = useData<unknown>(request, '/tasks', { search: term, limit: 15 }, !!term && user.role !== 'VIEWER');
  const issues = useData<unknown>(request, '/issues', { search: term, limit: 15 }, !!term && user.role !== 'VIEWER');
  const groups = [
    { title: 'Projects', result: projects, open: (item: Entry) => go('/projects/' + idOf(item)) },
    { title: 'Tasks', result: tasks, open: (item: Entry) => go('/projects/' + val(item, 'projectId') + '?taskId=' + idOf(item)) },
    { title: 'Issues', result: issues, open: (item: Entry) => go('/issues/' + idOf(item)) },
  ];
  return <Scroll>
    <Heading>Search workspace</Heading>
    <Field label="Project, task, or issue" value={search} onChangeText={setSearch}
      onSubmitEditing={() => setTerm(search.trim())} returnKeyType="search" />
    <Button label="Search" primary disabled={!search.trim()} onPress={() => setTerm(search.trim())} />
    {groups.map((group) => {
      const rows = entries(group.result.data);
      return <View key={group.title} style={styles.section}>
        {group.result.loading && <Loading />}
        {group.result.error && <Info text={group.result.error} error retry={group.result.reload} />}
        {!!group.result.data && <>
          <Heading>{group.title}</Heading>
          {rows.length ? <Card>{rows.map((row) => <Row key={idOf(row)} title={val(row, 'title') || val(row, 'name')}
            subtitle={line(val(row, 'project.name'), val(row, 'status.name'))} onPress={() => group.open(row)} />)}</Card> :
            <Info text="No matches." />}
        </>}
      </View>;
    })}
  </Scroll>;
}
