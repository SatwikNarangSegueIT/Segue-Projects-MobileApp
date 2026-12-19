import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, createApi } from './src/api';
import { SignIn } from './src/auth';
import { incomingPath, origin, workspacePath } from './src/links';
import type { User } from './src/model';
import { Goals, Timesheets } from './src/productivity';
import { Home, Menu, NewTask, Notifications, Projects, ProjectScreen, TaskScreen, viewer, Work, type Screen } from './src/screens';
import { Workspace } from './src/workspace';
import { Icon, IconButton, Info, Loading, styles, usePalette, type IconName } from './src/ui';

type Route = Screen | { kind: 'workspace'; path: string };
const initialRoute = (user: User): Route => ({ kind: user.role === 'ROOT' && !user.organization ? 'menu' : viewer(user) ? 'projects' : 'home' });

function MobileApp() {
  const p = usePalette();
  const [user, setUser] = useState<User>();
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState<string>();
  const [stack, setStack] = useState<Route[]>([{ kind: 'home' }]);
  const account = useRef<User | undefined>(undefined);
  const pendingLink = useRef<string | undefined>(undefined);

  const expire = useCallback(() => {
    account.current = undefined;
    setUser(undefined);
    setStack([{ kind: 'home' }]);
  }, []);
  const { request, publicRequest } = useMemo(() => createApi(origin, expire), [expire]);

  const push = useCallback((route: Route) => setStack((current) => [...current, route]), []);
  const navigate = useCallback((next: Screen) => setStack((current) => {
    if (['home', 'work', 'projects', 'menu', 'notifications'].includes(next.kind)) return [next];
    if (current.at(-1)?.kind === 'newTask' && next.kind === 'task') return [...current.slice(0, -1), next];
    return [...current, next];
  }), []);

  const go = useCallback((input: string) => {
    const path = workspacePath(input);
    if (path) push({ kind: 'workspace', path });
  }, [push]);

  const authenticate = useCallback(async () => {
    const next = await request<User>('/auth/me');
    account.current = next;
    setUser(next);
    setError('');
    setStack([initialRoute(next)]);
    if (pendingLink.current) {
      go(pendingLink.current);
      pendingLink.current = undefined;
    }
  }, [request, go]);

  const restore = useCallback(async () => {
    setStarting(true);
    setError('');
    try {
      await authenticate();
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 401)) setError((cause as Error).message);
    } finally {
      setStarting(false);
    }
  }, [authenticate]);

  useEffect(() => { void restore(); }, [restore]);
  useEffect(() => {
    const receive = ({ url }: { url: string }) => {
      const path = incomingPath(url);
      if (!path) return;
      const token = /^\/invite\/([^/?#]+)/.exec(path);
      if (token) {
        setInvite(token[1]);
      } else if (account.current) {
        go(path);
      } else {
        pendingLink.current = path;
      }
    };
    const subscription = Linking.addEventListener('url', receive);
    void Linking.getInitialURL().then((url) => { if (url) receive({ url }); });
    return () => subscription.remove();
  }, [go]);

  const back = useCallback(() => {
    if (stack.length < 2) return false;
    setStack((current) => current.slice(0, -1));
    return true;
  }, [stack.length]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back]);

  const signOut = useCallback(async () => {
    await publicRequest('/auth/logout', 'POST');
    expire();
  }, [publicRequest, expire]);

  const screen = stack.at(-1)!;
  const props = user && { user, request, open: navigate, go };
  const platform = user?.role === 'ROOT' && !user.organization;
  const tabs: { kind: 'home' | 'work' | 'projects' | 'menu'; title: string; icon: IconName; show: boolean }[] = [
    { kind: 'home', title: 'Home', icon: 'home-outline', show: !!user && !platform && !viewer(user) },
    { kind: 'projects', title: 'Projects', icon: 'folder-outline', show: !!user && !platform },
    { kind: 'work', title: 'My work', icon: 'checkbox-outline', show: !!user && !platform && !viewer(user) },
    { kind: 'menu', title: 'More', icon: 'grid-outline', show: !!user },
  ];
  const heading = {
    home: 'Segue Project', projects: 'Projects', work: 'My work', menu: platform ? 'Platform' : 'Workspace',
    notifications: 'Notifications', goals: 'Daily goals', timesheets: 'Timesheets',
    project: 'Project', task: 'Task', newTask: 'New task', workspace: 'Segue Project',
  }[screen.kind];

  let content;
  if (props) {
    switch (screen.kind) {
      case 'home': content = <Home {...props} />; break;
      case 'projects': content = <Projects {...props} />; break;
      case 'work': content = <Work {...props} />; break;
      case 'menu': content = <Menu {...props} signOut={signOut} />; break;
      case 'notifications': content = <Notifications {...props} />; break;
      case 'goals': content = <Goals {...props} />; break;
      case 'timesheets': content = <Timesheets {...props} />; break;
      case 'project': content = <ProjectScreen key={screen.id} {...props} id={screen.id} />; break;
      case 'task': content = <TaskScreen key={screen.id} {...props} id={screen.id} projectId={screen.projectId} />; break;
      case 'newTask': content = <NewTask {...props} projectId={screen.projectId} />; break;
      case 'workspace': content = <Workspace key={screen.path} {...props} path={screen.path} sessionChanged={authenticate} />; break;
    }
  }

  return <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]}>
    <StatusBar style={p.bg === '#0b1724' ? 'light' : 'dark'} />
    {starting ? <Loading /> : props && !invite ? <>
      <View style={[local.toolbar, { borderColor: p.line, backgroundColor: p.surface }]}>
        {stack.length > 1 && <IconButton name="arrow-back" label="Back" onPress={back} />}
        <Text accessibilityRole="header" style={[local.toolbarTitle, { color: p.ink }]}>{heading}</Text>
        {!platform && screen.kind !== 'notifications' && <IconButton name="notifications-outline" label="Notifications"
          onPress={() => push({ kind: 'notifications' })} />}
      </View>
      <View style={styles.fill}>{content}</View>
      <View style={[local.tabs, { backgroundColor: p.surface, borderColor: p.line }]}>
        {tabs.filter((tab) => tab.show).map((tab) => <Pressable key={tab.kind} testID={`tab-${tab.kind}`} accessibilityRole="tab"
          accessibilityState={{ selected: stack[0].kind === tab.kind }} onPress={() => navigate({ kind: tab.kind })}
          style={[local.tab, stack[0].kind === tab.kind && { backgroundColor: p.soft }]}>
          <Icon name={tab.icon} color={stack[0].kind === tab.kind ? p.brand : p.muted} />
          <Text style={[local.tabLabel, { color: stack[0].kind === tab.kind ? p.brand : p.muted }]}>{tab.title}</Text>
        </Pressable>)}
      </View>
    </> : <>
      {error ? <Info text={error} retry={() => void restore()} error /> : null}
      <SignIn request={publicRequest} complete={authenticate} invite={invite} dismissInvite={() => setInvite(undefined)} />
    </>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><MobileApp /></SafeAreaProvider>;
}

const local = StyleSheet.create({
  toolbar: { minHeight: 61, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderBottomWidth: 1 },
  toolbarTitle: { flex: 1, fontSize: 20, fontWeight: '800' },
  tabs: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 5, gap: 5, borderTopWidth: 1 },
  tab: { flex: 1, borderRadius: 12, minHeight: 49, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabLabel: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
