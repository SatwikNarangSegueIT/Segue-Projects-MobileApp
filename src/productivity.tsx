import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useData } from './data';
import { dateKey, displayDate, type Page, type ProjectRef } from './model';
import { Pager, Scroll, type ScreenProps } from './screens';
import { Button, Card, Field, Heading, Info, Loading, Row, styles, usePalette } from './ui';

interface GoalItem {
  id?: string;
  text: string;
  done: boolean;
}

interface GoalEntry {
  goals: GoalItem[];
  update: string | null;
}

export function Goals(props: ScreenProps) {
  const { request, web } = props;
  const today = useData<{ date: string }>(request, '/daily-goals/today');
  return <Scroll>
    <Button label="History and team goals" icon="open-outline" onPress={() => web('/daily-goals')} />
    {today.loading && !today.data && <Loading />}
    {today.error && <Info text={today.error} error retry={today.reload} />}
    {today.data && <GoalsForDate key={today.data.date} date={today.data.date} request={request} />}
  </Scroll>;
}

function GoalsForDate({ date, request }: Pick<ScreenProps, 'request'> & { date: string }) {
  const entry = useData<GoalEntry | null>(request, '/daily-goals/mine', { date });
  const [draft, setDraft] = useState<GoalEntry>();
  const [newGoal, setNewGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const value = draft ?? entry.data ?? { goals: [], update: null };
  const p = usePalette();

  function change(next: GoalEntry) {
    setSaved(false);
    setDraft(next);
  }

  function add() {
    if (!newGoal.trim() || value.goals.length >= 20) return;
    change({ ...value, goals: [...value.goals, { text: newGoal.trim(), done: false }] });
    setNewGoal('');
  }

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await request<GoalEntry>('/daily-goals/mine', 'PUT', { date, ...draft });
      setDraft(next);
      setSaved(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (entry.loading && entry.data === undefined) return <Loading />;
  if (entry.error) return <Info text={entry.error} error retry={entry.reload} />;
  return <View style={styles.section}>
    <Heading>Today · {displayDate(date)}</Heading>
    {value.goals.length > 0 && <Card>{value.goals.map((goal, index) => <Row key={goal.id ?? index}
      title={goal.text} trailing={<View style={styles.buttons}>
        <Switch accessibilityLabel={`Complete ${goal.text}`} value={goal.done} disabled={busy}
          onValueChange={(done) => change({ ...value, goals: value.goals.map((item, at) => at === index ? { ...item, done } : item) })} />
        <Button label="Remove" danger disabled={busy} onPress={() => change({ ...value, goals: value.goals.filter((_, at) => at !== index) })} />
      </View>} />)}</Card>}
    <Field label="New goal" value={newGoal} maxLength={300} onChangeText={setNewGoal}
      editable={!busy && value.goals.length < 20} onSubmitEditing={add} />
    <View style={styles.buttons}>
      <Button label="Add goal" icon="add" disabled={busy || !newGoal.trim() || value.goals.length >= 20} onPress={add} />
      <Text style={[styles.body, { color: p.muted }]}>{value.goals.length} / 20</Text>
    </View>
    <Field label="End-of-day update" value={value.update ?? ''} maxLength={5000} multiline editable={!busy}
      onChangeText={(update) => change({ ...value, update: update || null })} />
    {error && <Info text={error} error />}
    {saved && <Info text="Daily goals saved." />}
    <Button label={busy ? 'Saving…' : 'Save daily goals'} disabled={!draft || saved || busy} primary onPress={save} />
  </View>;
}

type TimeEntry = {
  id: string;
  date: string;
  project: ProjectRef;
  task: { title: string } | null;
  issue: { title: string } | null;
  notes: string | null;
  approvalStatus: string;
  minutes: number;
  isBillable: boolean;
};

export function Timesheets({ user, request, web }: ScreenProps) {
  const p = usePalette();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const list = useData<Page<TimeEntry>>(request, '/time-entries', { mine: true, page, limit: 20 });
  const summary = useData<{ totalMinutes: number; billableMinutes: number; entries: number }>(request, '/time-entries/summary', { mine: true });
  const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  function reload() {
    list.reload();
    summary.reload();
  }
  return <Scroll refreshing={list.loading && !!list.data} refresh={reload}>
    <View style={styles.buttons}>
      <Button label={editing ? 'Close form' : 'Log time'} icon={editing ? 'close-outline' : 'add'} primary onPress={() => setEditing(!editing)} />
      <Button label="Approvals and charts" icon="open-outline" onPress={() => web('/timesheets')} />
    </View>
    {editing && <LogTime user={user} request={request} saved={() => { setEditing(false); setPage(1); reload(); }} />}
    {summary.data && <Info text={`${duration(summary.data.totalMinutes)} logged · ${duration(summary.data.billableMinutes)} billable · ${summary.data.entries} entries`} />}
    <Heading>My entries</Heading>
    {list.loading && !list.data && <Loading />}
    {list.error && <Info text={list.error} error retry={list.reload} />}
    {list.data && !list.data.data.length && <Info text="You have no time entries on this page." />}
    {!!list.data?.data.length && <Card>{list.data.data.map((entry) => <Row key={entry.id}
      title={entry.task?.title ?? entry.issue?.title ?? entry.project.name} icon="time-outline"
      subtitle={[entry.task || entry.issue ? entry.project.name : '', displayDate(entry.date), entry.approvalStatus.toLowerCase(), entry.notes].filter(Boolean).join(' · ')}
      trailing={<Text style={[styles.action, { color: p.ink }]}>{duration(entry.minutes)}</Text>} />)}</Card>}
    <Pager meta={list.data?.meta} setPage={setPage} />
  </Scroll>;
}

function LogTime({ user, request, saved }: Pick<ScreenProps, 'user' | 'request'> & { saved: () => void }) {
  const projects = useData<ProjectRef[]>(request, '/projects/navigation');
  const [projectId, setProjectId] = useState('');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(dateKey(new Date(), user.organization?.timezone));
  const [minutes, setMinutes] = useState('');
  const [notes, setNotes] = useState('');
  const [isBillable, setBillable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const eligible = projects.data?.filter((project) => project.name.toLowerCase().includes(search.trim().toLowerCase())) ?? [];
  const selected = projects.data?.find((project) => project.id === projectId);
  const p = usePalette();

  async function submit() {
    if (!projectId || busy) return;
    const quantity = Number(minutes);
    const parsed = new Date(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      setError('Enter a valid date in YYYY-MM-DD format.');
      return;
    }
    if (!/^\d+$/.test(minutes) || quantity < 1 || quantity > 1440) {
      setError('Enter a duration between 1 and 1440 minutes.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await request('/time-entries', 'POST', { projectId, date, minutes: quantity, notes: notes.trim() || null, isBillable });
      saved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <View style={styles.section}>
    <Heading>New time entry</Heading>
    {projects.loading && <Loading />}
    {projects.error && <Info text={projects.error} error retry={projects.reload} />}
    {selected ? <Card><Row title={selected.name} subtitle="Selected project" onPress={busy ? undefined : () => setProjectId('')} /></Card> :
      <>
        <Field label="Find a project" value={search} onChangeText={setSearch} />
        {!projects.loading && !eligible.length && <Info text="No matching active projects." />}
        {!!eligible.length && <Card>{eligible.slice(0, 12).map((project) =>
          <Row key={project.id} title={project.name} subtitle={project.key} onPress={() => setProjectId(project.id)} />)}</Card>}
        {eligible.length > 12 && <Info text="Search to find more projects." />}
      </>}
    <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} editable={!busy} maxLength={10} />
    <Field label="Duration in minutes" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" editable={!busy} maxLength={4} />
    <Field label="Notes" value={notes} onChangeText={setNotes} multiline editable={!busy} maxLength={2000} />
    <View style={styles.buttons}>
      <Switch accessibilityLabel="Billable" value={isBillable} onValueChange={setBillable} disabled={busy} />
      <Text style={[styles.body, { color: p.ink }]}>Billable</Text>
    </View>
    {error && <Info text={error} error />}
    <Button label={busy ? 'Saving…' : 'Save time entry'} disabled={!projectId || busy} primary onPress={submit} />
  </View>;
}
