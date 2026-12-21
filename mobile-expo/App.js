import { File, Paths } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Sharing from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import {
  BACK_SCRIPT, MESSAGES, SHELL_SCRIPT, isGameUrl, isHidden, navigationVerdict, noteCrash, parseShellMessage, photoReplyScript,
} from './shell-logic';

// The Expo shell loads the installable PWA. Override for a preview/staging URL:
// EXPO_PUBLIC_GAME_URL=https://... npm run android
const GAME_URL = process.env.EXPO_PUBLIC_GAME_URL || 'https://neon-city-3d-khaki.vercel.app/';
const AWAKE_TAG = 'neon-city';

export default function App() {
  const web = useRef(null);
  const crashes = useRef([]);
  const photo = useRef(null); // the last shared file, removed before the next one is written
  const [attempt, setAttempt] = useState(0); // a new key replaces a dead or failed WebView
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [suspended, setSuspended] = useState(false); // the process died while the app was hidden

  const retry = useCallback(() => { setSuspended(false); setError(''); setLoading(true); setAttempt(n => n + 1); }, []);
  const fail = useCallback(message => { setLoading(false); setError(message); }, []);
  const onProcessGone = useCallback(() => {
    // Booting the city unseen would only get it killed again, and is not a crash loop.
    if (isHidden(AppState.currentState)) {
      setLoading(true);
      setSuspended(true);
      return;
    }
    const { times, giveUp } = noteCrash(crashes.current, Date.now());
    crashes.current = times;
    if (giveUp) fail(MESSAGES.memory);
    else retry();
  }, [fail, retry]);

  // Coming back to the app is when the network or the free memory has most likely changed.
  useEffect(() => {
    if (!error && !suspended) return undefined;
    const sub = AppState.addEventListener('change', state => { if (state === 'active') retry(); });
    // The app may have come back before this listener was added.
    if (suspended && AppState.currentState === 'active') retry();
    return () => sub.remove();
  }, [error, suspended, retry]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (error || loading || !web.current) return false;
      web.current.injectJavaScript(BACK_SCRIPT);
      return true;
    });
    return () => sub.remove();
  }, [error, loading]);

  // Cutscenes, dialogue and controller play have no touches to hold the screen on.
  useEffect(() => {
    if (loading || error) return undefined;
    activateKeepAwakeAsync(AWAKE_TAG).catch(() => {});
    return () => { deactivateKeepAwake(AWAKE_TAG).catch(() => {}); };
  }, [loading, error]);

  // Android WebView cannot download the page's blob, so the shell writes the PNG and shares it.
  const sharePhoto = useCallback(async ({ name, data }) => {
    let ok = false;
    try {
      if (data && await Sharing.isAvailableAsync()) {
        if (photo.current?.exists) photo.current.delete();
        const file = new File(Paths.cache, name);
        file.create({ overwrite: true });
        await file.write(data, { encoding: 'base64' });
        photo.current = file;
        await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
        ok = true;
      }
    } catch {
      ok = false;
    }
    web.current?.injectJavaScript(photoReplyScript(ok));
  }, []);

  const onMessage = useCallback(({ nativeEvent }) => {
    if (!isGameUrl(nativeEvent.url, GAME_URL)) return;
    const message = parseShellMessage(nativeEvent.data);
    if (message?.type === 'exit') BackHandler.exitApp();
    else if (message?.type === 'photo') sharePhoto(message);
  }, [sharePhoto]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" hidden />
      {/* A WebView whose process died cannot be reused, so it is unmounted behind the error panel. */}
      {error || suspended ? null : (
        <WebView
          key={attempt}
          ref={web}
          source={{ uri: GAME_URL }}
          style={styles.web}
          // Everything reaches the guard below; the library would open unlisted schemes by itself.
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={request => {
            const verdict = navigationVerdict(request, GAME_URL);
            if (verdict === 'external') Linking.openURL(request.url).catch(() => {});
            return verdict === 'allow';
          }}
          // Android may run the "before" script late, so it is set again after the load.
          injectedJavaScriptBeforeContentLoaded={SHELL_SCRIPT}
          injectedJavaScript={SHELL_SCRIPT}
          onMessage={onMessage}
          javaScriptEnabled
          domStorageEnabled
          cacheEnabled
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          mixedContentMode="never"
          overScrollMode="never"
          bounces={false}
          scrollEnabled={false}
          allowsLinkPreview={false}
          setBuiltInZoomControls={false}
          textZoom={100}
          setSupportMultipleWindows={false}
          onLoadEnd={() => setLoading(false)}
          onContentProcessDidTerminate={onProcessGone}
          onRenderProcessGone={onProcessGone}
          onError={() => fail(MESSAGES.load)}
          onHttpError={({ nativeEvent }) => { if (nativeEvent.statusCode >= 400) fail(MESSAGES.load); }}
        />
      )}
      {loading && !error ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color="#00d4ff" size="large" />
        </View>
      ) : null}
      {error ? (
        <View style={[styles.overlay, styles.panel]}>
          <Text style={styles.error}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
            <Text style={styles.error}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#07071a' },
  web: { flex: 1, backgroundColor: '#07071a' },
  overlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(7, 7, 26, 0.82)',
  },
  panel: { backgroundColor: '#07071a' },
  error: { color: '#f2f2f2', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  retry: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 8, borderWidth: 1, borderColor: '#75eaff' },
});
