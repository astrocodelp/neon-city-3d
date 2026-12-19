import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

// The Expo shell loads the installable PWA. Override for a preview/staging URL:
// EXPO_PUBLIC_GAME_URL=https://... npm run android
const GAME_URL = process.env.EXPO_PUBLIC_GAME_URL || 'https://neon-city-3d-khaki.vercel.app/';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  return (
    <View style={styles.container}>
      <StatusBar style="light" hidden />
      <WebView
        source={{ uri: GAME_URL }}
        style={styles.web}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        cacheEnabled
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        mixedContentMode="never"
        overScrollMode="never"
        setSupportMultipleWindows={false}
        onLoadEnd={() => setLoading(false)}
        onError={({ nativeEvent }) => {
          setLoading(false);
          setError(nativeEvent.description || 'Could not load Neon City.');
        }}
        onHttpError={({ nativeEvent }) => {
          if (nativeEvent.statusCode >= 400) {
            setLoading(false);
            setError('Neon City returned HTTP ' + nativeEvent.statusCode + '.');
          }
        }}
      />
      {loading && !error ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color="#00d4ff" size="large" />
        </View>
      ) : null}
      {error ? (
        <View style={styles.overlay}>
          <Text style={styles.error}>{error}</Text>
          <Text style={styles.hint}>Check the connection, then reopen Neon City.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#07071a' },
  web: { flex: 1, backgroundColor: '#07071a' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(7, 7, 26, 0.82)',
  },
  error: { color: '#f2f2f2', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  hint: { color: '#b9b9d6', fontSize: 13, marginTop: 8, textAlign: 'center' },
});
