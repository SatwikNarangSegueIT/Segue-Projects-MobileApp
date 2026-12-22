const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { transpile, ModuleKind, ScriptTarget, JsxEmit } = require('typescript');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function loadSource(filename, modules) {
  const exports = {};
  const source = readFileSync(join(__dirname, '..', filename), 'utf8');
  const code = transpile(source, {
    module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX, esModuleInterop: true,
  }, filename);
  vm.runInNewContext(code, {
    exports,
    require(name) {
      assert(Object.hasOwn(modules, name), 'Unexpected import: ' + name);
      return modules[name];
    },
  });
  return exports;
}

const links = loadSource('src/links.ts', {
  'expo-constants': {},
  'react-native-url-polyfill': { URL },
});

function setup(initialURL) {
  const events = {};
  const nativeCalls = { opened: [], backs: 0, reloads: 0 };
  const WebView = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({
      goBack() { nativeCalls.backs++; },
      reload() { nativeCalls.reloads++; },
    }), []);
    return React.createElement('webview', props);
  });
  function addListener(event, handler) {
    events[event] = handler;
    return { remove() { delete events[event]; } };
  }
  const App = loadSource('App.tsx', {
    react: React,
    'react/jsx-runtime': require('react/jsx-runtime'),
    'expo-status-bar': { StatusBar: 'status-bar' },
    'react-native': {
      ActivityIndicator: 'activity', Button: 'button', Text: 'text', View: 'view',
      useColorScheme: () => 'light',
      StyleSheet: { create: (styles) => styles },
      BackHandler: { addEventListener: addListener },
      Linking: {
        addEventListener: addListener,
        getInitialURL: () => initialURL,
        openURL: async (url) => { nativeCalls.opened.push(url); },
      },
    },
    'react-native-safe-area-context': { SafeAreaProvider: 'safe-area-provider', SafeAreaView: 'safe-area-view' },
    'react-native-webview': WebView,
    './src/links': links,
  }).default;

  return {
    events,
    nativeCalls,
    async mount(t) {
      let tree;
      await act(async () => { tree = create(React.createElement(App)); });
      t.after(async () => { await act(async () => tree.unmount()); });
      return tree;
    },
  };
}

test('the app starts on the website and hands off supported external links', async (t) => {
  const app = setup(Promise.resolve(null));
  const tree = await app.mount(t);
  const webView = () => tree.root.findByType('webview').props;
  const request = (url, isTopFrame = true) => webView().onShouldStartLoadWithRequest({ url, isTopFrame });

  assert.equal(webView().source.uri, links.origin + '/home');
  assert.equal(request(links.origin + '/login?next=%2Fhome'), true);
  assert.equal(request(links.origin + '/projects/demo/board'), true);
  assert.equal(request('https://example.com/help'), false);
  assert.equal(request('https://example.com/embed', false), true);
  assert.equal(request('data:text/plain,example'), false);
  assert.deepEqual(app.nativeCalls.opened, ['https://example.com/help']);

  await act(async () => webView().onOpenWindow({ nativeEvent: { targetUrl: links.origin + '/projects' } }));
  assert.equal(webView().source.uri, links.origin + '/projects');
  assert.equal(app.events.hardwareBackPress(), false);
  webView().onNavigationStateChange({ canGoBack: true });
  assert.equal(app.events.hardwareBackPress(), true);
  assert.equal(app.nativeCalls.backs, 1);

  const { renderError } = webView();
  const retry = renderError().props.children[1];
  assert.equal(retry.props.title, 'Retry');
  retry.props.onPress();
  assert.equal(app.nativeCalls.reloads, 1);
});

test('cold and in-app links route inside the website and preserve query and fragment', async (t) => {
  const app = setup(Promise.resolve('segueproject://invite/sample?source=email#details'));
  const tree = await app.mount(t);
  const source = () => tree.root.findByType('webview').props.source.uri;

  assert.equal(source(), links.origin + '/invite/sample?source=email#details');
  await act(async () => app.events.url({ url: 'https://example.com/invite/other' }));
  assert.equal(source(), links.origin + '/invite/sample?source=email#details');
  await act(async () => app.events.url({ url: links.origin + '/projects/demo?taskId=1#activity' }));
  assert.equal(source(), links.origin + '/projects/demo?taskId=1#activity');
});
