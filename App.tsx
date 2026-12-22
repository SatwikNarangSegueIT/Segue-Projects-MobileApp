import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Button, Linking, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';
import { externalWorkspaceLink, incomingPath, origin, workspacePath } from './src/links';

function WorkspaceApp() {
  const webView = useRef<WebView>(null);
  const canGoBack = useRef(false);
  const [url, setUrl] = useState<string>();
  const dark = useColorScheme() === 'dark';
  const backgroundColor = dark ? '#0e0e12' : '#ffffff';

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const path = incomingPath(url);
      if (path) setUrl(origin + path);
    });
    const finishStartup = (link: string | null) => {
      setUrl((current) => current ?? origin + (link && incomingPath(link) || '/home'));
    };
    let mounted = true;
    void Linking.getInitialURL().then(
      (link) => { if (mounted) finishStartup(link); },
      () => { if (mounted) finishStartup(null); },
    );
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack.current || !webView.current) return false;
      webView.current.goBack();
      return true;
    });
    return () => {
      mounted = false;
      subscription.remove();
      back.remove();
    };
  }, []);

  function openExternal(url: string) {
    if (externalWorkspaceLink(url)) void Linking.openURL(url).catch(() => undefined);
  }

  const loading = () => <View style={[styles.center, { backgroundColor }]}>
    <ActivityIndicator accessibilityLabel="Loading workspace" color={dark ? '#9bbcec' : '#032b56'} />
  </View>;

  return <SafeAreaView style={[styles.fill, { backgroundColor }]}>
    <StatusBar style={dark ? 'light' : 'dark'} />
    {url ? <WebView
      ref={webView}
      style={[styles.fill, { backgroundColor }]}
      source={{ uri: url }}
      originWhitelist={['*']}
      allowFileAccess={false}
      mixedContentMode="never"
      startInLoadingState
      renderLoading={loading}
      renderError={() => <View style={[styles.center, { backgroundColor }]}>
        <Text accessibilityRole="header" style={{ color: dark ? '#ededf1' : '#16161d' }}>Could not load Segue Projects.</Text>
        <Button title="Retry" onPress={() => webView.current?.reload()} />
      </View>}
      onNavigationStateChange={({ canGoBack: hasHistory }) => { canGoBack.current = hasHistory; }}
      onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
        if (workspacePath(url)) return true;
        if (isTopFrame === false) return /^https:\/\//i.test(url);
        openExternal(url);
        return false;
      }}
      onOpenWindow={({ nativeEvent: { targetUrl } }) => {
        const path = workspacePath(targetUrl);
        if (path) setUrl(origin + path);
        else openExternal(targetUrl);
      }}
    /> : loading()}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><WorkspaceApp /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24 },
});
