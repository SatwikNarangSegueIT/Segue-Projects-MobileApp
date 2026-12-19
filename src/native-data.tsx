import { useState, type ReactNode } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import type { Request } from './api';
import { useData, useDebounced } from './data';
import { displayDate, type Page, type Query, type RequestMethod } from './model';
import { Pager, Scroll } from './screens';
import { Button, Card, Field, Heading, Info, Loading, Row, styles, usePalette } from './ui';

export type Entry = Record<string, unknown>;
export const object = (value: unknown): Entry => value && typeof value === 'object' && !Array.isArray(value) ? value as Entry : {};
export const entries = (value: unknown): Entry[] => {
  const rows = Array.isArray(value) ? value : object(value).data;
  return Array.isArray(rows) ? rows.map(object) : [];
};
export const prop = (value: unknown, path: string): unknown => path.split('.').reduce((current: unknown, key) => object(current)[key], value);
export const val = (value: unknown, path: string): string => {
  const current = prop(value, path);
  return typeof current === 'string' || typeof current === 'number' ? String(current) : '';
};
export const person = (entry: unknown) => [val(entry, 'firstName'), val(entry, 'lastName')].filter(Boolean).join(' ') || val(entry, 'email');
export const labelize = (name: string) => name.toLowerCase().replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase());
export const idOf = (item: unknown) => encodeURIComponent(val(item, 'id'));
export const line = (...parts: unknown[]) => parts.filter((part) => part !== undefined && part !== null && part !== '' && part !== false).join(' · ');
export const dateField = (value: unknown, key: string) => val(value, key).slice(0, 10);
export const showDate = (value: unknown, key: string) => val(value, key) ? displayDate(val(value, key)) : '';

export type Option = { id: string; label: string };
export type FieldSpec = {
  key: string;
  label: string;
  kind?: 'number' | 'boolean' | 'detail' | 'date' | 'password' | 'datetime';
  required?: boolean;
  nullable?: boolean;
  maxLength?: number;
  options?: Option[];
  source?: { path: string; query?: Query; name?: (item: Entry) => string; value?: (item: Entry) => string };
  multiple?: boolean;
};
export type Action = {
  label: string;
  path?: string;
  method?: RequestMethod;
  fields?: FieldSpec[];
  values?: Entry;
  body?: Entry;
  query?: Query;
  danger?: boolean;
  open?: () => void;
  success?: (result: unknown) => void;
  transform?: (values: Entry) => Entry;
};
export const options = (...names: string[]): Option[] => names.map((id) => ({ id, label: labelize(id) }));
export const choice = (key: string, label: string, values: string[], required = true): FieldSpec =>
  ({ key, label, options: options(...values), required });
export const lookup = (key: string, label: string, type: string): FieldSpec =>
  ({ key, label, source: { path: '/lookups', query: { type } } });

function inputValue(spec: FieldSpec, values: Entry) {
  const raw = values[spec.key];
  if (spec.kind === 'boolean') return Boolean(raw);
  if (spec.multiple) return Array.isArray(raw) ? raw : [];
  if (spec.kind === 'date' && typeof raw === 'string') return raw.slice(0, 10);
  return raw === undefined || raw === null ? '' : String(raw);
}

function formBody(fields: FieldSpec[], values: Entry): Entry {
  const body: Entry = {};
  for (const field of fields) {
    const input = values[field.key];
    const value = typeof input === 'string' && field.kind !== 'password' ? input.trim() : input;
    if (value === '') {
      if (field.required) throw new Error(`Enter ${field.label.toLowerCase()}.`);
      if (field.nullable) body[field.key] = null;
    } else if (field.kind === 'number') {
      if (!Number.isFinite(Number(value))) throw new Error(`Enter a valid number for ${field.label.toLowerCase()}.`);
      body[field.key] = Number(value);
    } else if (field.kind === 'date' || field.kind === 'datetime') {
      const date = new Date(String(value));
      if (Number.isNaN(date.getTime())) throw new Error(`Enter a valid ${field.label.toLowerCase()}.`);
      if (field.kind === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || date.toISOString().slice(0, 10) !== value)) {
        throw new Error('Use YYYY-MM-DD for dates.');
      }
      body[field.key] = field.kind === 'datetime' ? date.toISOString() : value;
    } else {
      body[field.key] = value;
    }
  }
  return body;
}

function Picker({ field, value, change, data }: {
  field: FieldSpec; value: unknown; change: (value: unknown) => void; data: Option[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');
  const selected = (item: Option) => field.multiple ? Array.isArray(value) && value.includes(item.id) : value === item.id;
  const current = data.filter(selected).map((item) => item.label).join(', ');
  const filtered = data.filter((item) => item.label.toLowerCase().includes(search.trim().toLowerCase()));
  return <View style={styles.section}>
    <Row title={field.label} subtitle={current || 'Choose'} onPress={() => setExpanded(!expanded)} />
    {expanded && <>
      {data.length > 9 && <Field label={`Search ${field.label.toLowerCase()}`} value={search} onChangeText={setSearch} />}
      <Card>
        {!field.required && !field.multiple && <Row title="Clear selection" onPress={() => { change(''); setExpanded(false); }} />}
        {filtered.map((item) => <Row key={item.id} title={item.label} subtitle={selected(item) ? 'Selected' : undefined}
          onPress={() => {
            if (field.multiple) {
              const previous = Array.isArray(value) ? value : [];
              change(selected(item) ? previous.filter((id) => id !== item.id) : [...previous, item.id]);
            } else {
              change(item.id);
              setExpanded(false);
            }
          }} />)}
      </Card>
      {!filtered.length && <Info text="No matching options." />}
    </>}
  </View>;
}

function RemotePicker({ request, field, value, change }: {
  request: Request; field: FieldSpec & { source: NonNullable<FieldSpec['source']> }; value: unknown; change: (value: unknown) => void;
}) {
  const { source } = field;
  const result = useData<unknown>(request, source.path, source.query);
  if (result.loading && !result.data) return <Loading />;
  if (result.error) return <Info text={result.error} error retry={result.reload} />;
  const data = entries(result.data).map((item) => ({
    id: source.value?.(item) ?? val(item, 'id'),
    label: source.name?.(item) ?? (val(item, 'name') || val(item, 'title') || person(item)),
  })).filter((item) => item.id && item.label);
  return <Picker field={field} value={value} change={change} data={data} />;
}

export function Editor({ request, action, close, changed }: {
  request: Request; action: Action; close: () => void; changed?: () => void;
}) {
  const fields = action.fields ?? [];
  const [values, setValues] = useState<Entry>(() => Object.fromEntries(fields.map((field) => [field.key, inputValue(field, action.values ?? {})])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const p = usePalette();
  async function save() {
    if (!action.path || busy) return;
    setBusy(true);
    setError('');
    try {
      const input = formBody(fields, values);
      const payload = { ...action.body, ...(action.transform ? action.transform(input) : input) };
      const result = action.method === 'DELETE'
        ? await request(action.path, 'DELETE', undefined, { ...action.query, ...payload } as Query)
        : await request(action.path, action.method ?? 'POST', payload, action.query);
      close();
      changed?.();
      action.success?.(result);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <View style={styles.section}>
    <Heading>{action.label}</Heading>
    {fields.map((field) => {
      const value = values[field.key];
      const change = (next: unknown) => setValues((previous) => ({ ...previous, [field.key]: next }));
      if (field.source) return <RemotePicker key={field.key} request={request}
        field={{ ...field, source: field.source }} value={value} change={change} />;
      if (field.options) return <Picker key={field.key} field={field} value={value} change={change} data={field.options} />;
      if (field.kind === 'boolean') return <View key={field.key} style={styles.buttons}>
        <Switch accessibilityLabel={field.label} value={Boolean(value)} onValueChange={change} />
        <Text style={[styles.body, { color: p.ink }]}>{field.label}</Text>
      </View>;
      return <Field key={field.key} label={field.label} value={String(value ?? '')} onChangeText={change}
        multiline={field.kind === 'detail'} keyboardType={field.kind === 'number' ? 'decimal-pad' : 'default'}
        secureTextEntry={field.kind === 'password'} maxLength={field.maxLength}
        placeholder={field.kind === 'date' ? 'YYYY-MM-DD' : field.kind === 'datetime' ? 'YYYY-MM-DDTHH:MM' : undefined} />;
    })}
    {error ? <Info text={error} error /> : null}
    <View style={styles.buttons}>
      <Button label={busy ? 'Saving…' : 'Save'} primary disabled={busy} onPress={() => void save()} />
      <Button label="Cancel" disabled={busy} onPress={close} />
    </View>
  </View>;
}

export function Actions({ actions, request, reload }: { actions: Action[]; request: Request; reload?: () => void }) {
  const [editor, setEditor] = useState<Action>();
  const [busy, setBusy] = useState(false);
  async function run(action: Action) {
    if (!action.path || busy) return;
    setBusy(true);
    try {
      const result = await request(action.path, action.method ?? 'POST', action.body, action.query);
      reload?.();
      action.success?.(result);
    } catch (error) {
      Alert.alert('Could not complete action', (error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function act(action: Action) {
    if (action.open) action.open();
    else if (action.fields?.length) setEditor(action);
    else if (action.danger) Alert.alert(action.label, 'Confirm this action.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Confirm', style: 'destructive', onPress: () => void run(action) },
    ]);
    else void run(action);
  }
  if (!actions.length) return null;
  if (editor) return <Editor request={request} action={editor} close={() => setEditor(undefined)} changed={reload} />;
  return <View style={styles.buttons}>{actions.map((action, index) => <Button key={index} label={action.label}
    danger={action.danger} disabled={busy} onPress={() => act(action)} />)}</View>;
}

export type CollectionProps = {
  title: string;
  request: Request;
  path: string;
  query?: Query;
  paged?: boolean;
  searchable?: boolean;
  itemTitle: (item: Entry) => string;
  itemSummary?: (item: Entry) => string;
  open?: (item: Entry) => void;
  actions?: Action[];
  rowActions?: (item: Entry) => Action[];
  filter?: (item: Entry) => boolean;
  header?: ReactNode;
};

export function Collection({ title, request, path, query, paged, searchable, itemTitle, itemSummary, open, actions, rowActions, filter, header }: CollectionProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const result = useData<Page<Entry> | Entry[]>(request, path, paged ? { ...query, page, limit: 30, search: searchable ? term : undefined } : query);
  const rows = entries(result.data).filter((item) => (!filter || filter(item)) &&
    (paged || !searchable || itemTitle(item).toLowerCase().includes(term.toLowerCase())));
  return <Scroll refresh={result.reload} refreshing={result.loading && !!result.data}>
    <Heading>{title}</Heading>
    {header}
    {actions && <Actions actions={actions} request={request} reload={result.reload} />}
    {searchable && <Field label={`Search ${title.toLowerCase()}`} value={search}
      onChangeText={(value) => { setSearch(value); setPage(1); }} />}
    {result.loading && !result.data && <Loading />}
    {result.error && <Info text={result.error} error retry={result.reload} />}
    {result.data && !rows.length && <Info text="No items to display." />}
    {rows.map((item, index) => <Card key={val(item, 'id') || index}>
      <Row title={itemTitle(item)} subtitle={itemSummary?.(item)} onPress={open ? () => open(item) : undefined} />
      {rowActions && <View style={{ padding: 10 }}><Actions actions={rowActions(item)} request={request} reload={result.reload} /></View>}
    </Card>)}
    {paged && result.data && !Array.isArray(result.data) && <Pager meta={result.data.meta} setPage={setPage} />}
  </Scroll>;
}
