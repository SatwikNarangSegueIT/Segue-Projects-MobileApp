import { StatusBar } from 'expo-status-bar';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { ApiError, apiPath, bootstrapScript, type Request } from './src/bridge';
import { Goals, Timesheets } from './src/productivity';
import { incomingPath, isPublicPage, origin, workspacePath } from './src/links';
import type { User } from './src/model';
import { Home, Menu, NewTask, Notifications, Projects, ProjectScreen, TaskScreen, viewer, Work, type Screen } from './src/screens';
import { Icon, IconButton, Info, styles, usePalette, type IconName } from './src/ui';

type Pending = {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

function openExternal(url: string) {
  if (!/^(https:\/\/|mailto:|tel:)/i.test(url)) return;
  void Linking.openURL(url).catch(() => Alert.alert('Could not open this link'));
}

async function shareDownload(name: string, data: string) {
  const content = /^data:([\w./+-]+)(?:;charset=[\w-]+)?;base64,([\w+/=]+)$/i.exec(data);
  if (!content || content[2].length > 7_000_000) throw new Error('The download could not be read.');
  if (!await isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
  const filename = name.replace(/[^\w.-]/g, '_').replace(/^\.+/, '').slice(0, 100) || 'segue-download';
  const directory = Paths.cache;
  const file = new File(directory, `${Date.now()}-${filename}`);
  try {
    file.write(content[2], { encoding: 'base64' });
    await shareAsync(file.uri, { mimeType: content[1], dialogTitle: 'Share ' + filename });
  } finally {
    if (file.exists) file.delete();
  }
}

function MobileApp() {
  const p = usePalette();
  const browser = useRef<WebView>(null);
  const channel = useRef(`segue-${Date.now()}-${Math.random().toString(36).slice(2)}`).current;
  const ready = useRef(false);
  const pending = useRef(new Map<string, Pending>());
  const sequence = useRef(0);
  const userRef = useRef<User | undefined>(undefined);
  const latestRoute = useRef('/');
  const sessionRequest = useRef(0);
  const preferWeb = useRef(false);
  const [source, setSource] = useState<{ uri: string }>();
  const [browserEpoch, setBrowserEpoch] = useState(0);
  const [user, setUser] = useState<User>();
  const [webVisible, setWebVisible] = useState(true);
  const [webBack, setWebBack] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [stack, setStack] = useState<Screen[]>([{ kind: 'home' }]);
  const script = useMemo(() => bootstrapScript(origin, channel), [channel]);

  const cancelRequests = useCallback(() => {
    for (const item of pending.current.values()) {
      clearTimeout(item.timeout);
      item.reject(new Error('The workspace page changed. Try again.'));
    }
    pending.current.clear();
  }, []);

  const goWeb = useCallback((input: string, keepWorkspace = true) => {
    const path = workspacePath(input);
    if (!path) return;
    preferWeb.current = keepWorkspace;
    setWebVisible(true);
    setLoadError('');
    const url = origin + path;
    if (ready.current && browser.current) {
      browser.current.injectJavaScript(`if (location.origin === ${JSON.stringify(origin)}) location.assign(${JSON.stringify(url)}); true;`);
    } else {
      setSource({ uri: url });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const path = incomingPath(url);
      if (path) goWeb(path);
    });
    Linking.getInitialURL().then((url) => {
      if (!active) return;
      const path = url && incomingPath(url);
      if (path) preferWeb.current = true;
      setSource((current) => current ?? { uri: origin + (path || '/') });
    }).catch(() => active && setSource((current) => current ?? { uri: origin + '/' }));
    return () => {
      active = false;
      subscription.remove();
      cancelRequests();
    };
  }, [cancelRequests, goWeb]);

  const request: Request = useCallback((path, method = 'GET', body, query) => {
    if (!ready.current || !browser.current) return Promise.reject(new Error('The workspace is still connecting.'));
    const url = apiPath(path, query);
    const id = `${channel}-${++sequence.current}`;
    const args = [id, url, method, body].map((value) => JSON.stringify(value) ?? 'undefined').join(',');
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.current.delete(id);
        reject(new Error('The workspace did not respond. Check your connection and try again.'));
      }, 18000);
      pending.current.set(id, { timeout, reject, resolve: (data) => resolve(data as never) });
      browser.current?.injectJavaScript(`
        if (location.origin === ${JSON.stringify(origin)} && window.__segueMobileChannel === ${JSON.stringify(channel)}) {
          window.__segueMobileRequest(${args});
        }
        true;
      `);
    });
  }, [channel]);

  const clearUser = useCallback(() => {
    userRef.current = undefined;
    setUser(undefined);
    setWebVisible(true);
    setStack([{ kind: 'home' }]);
  }, []);

  const signOut = useCallback(async () => {
    await request<void>('/auth/logout', 'POST');
    ready.current = false;
    ++sessionRequest.current;
    cancelRequests();
    preferWeb.current = false;
    clearUser();
    setWebBack(false);
    setSource({ uri: origin + '/login' });
    setBrowserEpoch((current) => current + 1);
  }, [cancelRequests, clearUser, request]);

  const onRoute = useCallback((path: string) => {
    ready.current = true;
    latestRoute.current = path;
    const attempt = ++sessionRequest.current;
    if (isPublicPage(path)) {
      clearUser();
      return;
    }
    void request<User>('/auth/me').then((next) => {
      if (attempt !== sessionRequest.current) return;
      const previous = userRef.current;
      userRef.current = next;
      setUser(next);
      const tenantChanged = previous && (previous.id !== next.id || previous.organization?.id !== next.organization?.id);
      if (!previous || tenantChanged) {
        const rootPlatform = next.role === 'ROOT' && !next.organization;
        setStack([{ kind: rootPlatform ? 'menu' : viewer(next) ? 'projects' : 'home' }]);
        if (!preferWeb.current && !rootPlatform) setWebVisible(false);
      }
    }).catch((error: Error) => {
      if (attempt !== sessionRequest.current) return;
      if (error instanceof ApiError && error.status === 401) {
        clearUser();
        goWeb('/login?next=' + encodeURIComponent(path), preferWeb.current);
      } else if (!userRef.current) {
        setLoadError(error.message || 'Could not verify the workspace session.');
      }
    });
  }, [clearUser, goWeb, request]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    if (!event.nativeEvent.url || workspacePath(event.nativeEvent.url) === null) return;
    try {
      const message = JSON.parse(event.nativeEvent.data);
      if (message?.channel !== channel) return;
      if (message.type === 'route' && typeof message.href === 'string') {
        const path = workspacePath(message.href);
        if (path) onRoute(path);
      }
      if (message.type === 'response' && typeof message.status === 'number') {
        const item = pending.current.get(message.id);
        if (!item) return;
        clearTimeout(item.timeout);
        pending.current.delete(message.id);
        if (message.status >= 200 && message.status < 300) {
          item.resolve(message.data);
        } else {
          const cause = message.data?.message;
          item.reject(new ApiError(message.status, Array.isArray(cause) ? cause.join('. ') :
            typeof cause === 'string' ? cause : 'The workspace could not complete this request.'));
          if (message.status === 401 && !isPublicPage(latestRoute.current)) {
            clearUser();
            goWeb('/login?next=' + encodeURIComponent(latestRoute.current), preferWeb.current);
          }
        }
      }
      if (message.type === 'download' && typeof message.name === 'string' && typeof message.data === 'string') {
        void shareDownload(message.name, message.data).catch((error: Error) => Alert.alert('Download failed', error.message));
      }
      if (message.type === 'downloadError') Alert.alert('Download failed', String(message.message));
    } catch {
      // Ignore messages that do not match the workspace bridge protocol.
    }
  }, [channel, clearUser, goWeb, onRoute]);

  const goNative = useCallback(() => {
    if (!userRef.current || !ready.current) return;
    preferWeb.current = false;
    setWebVisible(false);
  }, []);

  const back = useCallback(() => {
    if (webVisible) {
      if (webBack) {
        browser.current?.goBack();
        return true;
      }
      if (user) {
        goNative();
        return true;
      }
    } else if (stack.length > 1) {
      setStack((current) => current.slice(0, -1));
      return true;
    }
    return false;
  }, [goNative, stack.length, user, webBack, webVisible]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back]);

  const navigationState = (state: WebViewNavigation) => {
    if (workspacePath(state.url) !== null) setWebBack(state.canGoBack);
  };
  const navigate = useCallback((next: Screen) => setStack((current) => {
    if (['home', 'work', 'projects', 'menu', 'notifications'].includes(next.kind)) return [next];
    if (current.at(-1)?.kind === 'newTask' && next.kind === 'task') return [...current.slice(0, -1), next];
    return [...current, next];
  }), []);

  const screen = stack[stack.length - 1];
  const props = user && { user, request, open: navigate, web: goWeb };
  let content;
  if (props && !webVisible) {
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
    }
  }
  const platform = user?.role === 'ROOT' && !user.organization;
  const tabs: { kind: 'home' | 'work' | 'projects' | 'menu'; title: string; icon: IconName; show: boolean }[] = [
    { kind: 'home', title: 'Home', icon: 'home-outline', show: !!user && !platform && !viewer(user) },
    { kind: 'projects', title: 'Projects', icon: 'folder-outline', show: !!user && !platform },
    { kind: 'work', title: 'My work', icon: 'checkbox-outline', show: !!user && !platform && !viewer(user) },
    { kind: 'menu', title: 'More', icon: 'grid-outline', show: !!user },
  ];
  const heading = {
    home: 'Segue Project', projects: 'Projects', work: 'My work', menu: platform ? 'Platform' : 'Workspace',
    notifications: 'Notifications', goals: 'Daily goals', timesheets: 'Timesheets', project: 'Project', task: 'Task', newTask: 'New task',
  }[screen.kind];
  const activeTab = stack[0].kind;

  return <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]}>
    <StatusBar style={p.bg === '#0b1724' ? 'light' : 'dark'} />
    {webVisible && user && <View style={[local.toolbar, { borderColor: p.line, backgroundColor: p.surface }]}>
      <IconButton name="arrow-back" label="Back" onPress={back} />
      <Text accessibilityRole="header" numberOfLines={1} style={[local.toolbarTitle, { color: p.ink }]}>Workspace</Text>
      <IconButton name="phone-portrait-outline" label="Return to mobile screens" onPress={goNative} />
    </View>}
    <View style={styles.fill}>
      {source && <View style={[StyleSheet.absoluteFill, !webVisible && local.backgroundBrowser]}
        pointerEvents={webVisible ? 'auto' : 'none'} accessibilityElementsHidden={!webVisible}
        importantForAccessibility={webVisible ? 'auto' : 'no-hide-descendants'}>
        <WebView
          key={browserEpoch}
          ref={browser}
          source={source}
          originWhitelist={['*']}
          applicationNameForUserAgent="SegueProjectMobile/1.0"
          setSupportMultipleWindows={false}
          allowsBackForwardNavigationGestures
          allowsInlineMediaPlayback
          mixedContentMode="never"
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          thirdPartyCookiesEnabled={false}
          onMessage={onMessage}
          onNavigationStateChange={navigationState}
          onLoadStart={() => {
            ready.current = false;
            ++sessionRequest.current;
            cancelRequests();
            setLoadError('');
          }}
          onLoad={(event) => {
            if (workspacePath(event.nativeEvent.url) !== null) browser.current?.injectJavaScript(script);
          }}
          onShouldStartLoadWithRequest={(event) => {
            if (event.isTopFrame === false) return true;
            if (workspacePath(event.url) !== null) return true;
            openExternal(event.url);
            return false;
          }}
          onOpenWindow={(event) => {
            const path = workspacePath(event.nativeEvent.targetUrl);
            if (path) goWeb(path);
            else openExternal(event.nativeEvent.targetUrl);
          }}
          onError={({ nativeEvent }) => setLoadError(nativeEvent.description || 'Could not connect to the workspace.')}
          onHttpError={({ nativeEvent }) => {
            if (nativeEvent.statusCode >= 400 && workspacePath(nativeEvent.url) === latestRoute.current) {
              setLoadError(`The workspace returned HTTP ${nativeEvent.statusCode}.`);
            }
          }}
          onContentProcessDidTerminate={() => browser.current?.reload()}
          onRenderProcessGone={() => {
            setSource(undefined);
            setTimeout(() => setSource({ uri: origin + latestRoute.current }), 0);
          }}
        />
        {!!loadError && webVisible && <View style={[local.webError, { backgroundColor: p.bg }]}>
          <Info text={loadError} error retry={() => { setLoadError(''); browser.current?.reload(); }} />
        </View>}
      </View>}
      {props && !webVisible && <View style={[styles.fill, { backgroundColor: p.bg }]}>
        <View style={[local.toolbar, { borderColor: p.line, backgroundColor: p.surface }]}>
          {stack.length > 1 && <IconButton name="arrow-back" label="Back" onPress={back} />}
          <Text accessibilityRole="header" numberOfLines={1} style={[local.toolbarTitle, { color: p.ink }]}>{heading}</Text>
          {!platform && screen.kind !== 'notifications' && <IconButton name="notifications-outline" label="Notifications"
            onPress={() => navigate({ kind: 'notifications' })} />}
        </View>
        <View style={styles.fill}>{content}</View>
        <View style={[local.tabs, { backgroundColor: p.surface, borderColor: p.line }]}>
          {tabs.filter((tab) => tab.show).map((tab) => <Pressable key={tab.kind} testID={`tab-${tab.kind}`} accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab.kind }} onPress={() => navigate({ kind: tab.kind })}
            style={[local.tab, activeTab === tab.kind && { backgroundColor: p.soft }]}>
            <Icon name={tab.icon} color={activeTab === tab.kind ? p.brand : p.muted} />
            <Text style={[local.tabLabel, { color: activeTab === tab.kind ? p.brand : p.muted }]}>{tab.title}</Text>
          </Pressable>)}
        </View>
      </View>}
    </View>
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
  backgroundBrowser: { opacity: 0 },
  webError: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', padding: 24 },
});
