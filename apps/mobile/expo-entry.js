import React, { useState, useEffect, Component } from 'react';
import * as ReactNative from 'react-native';
import { registerRootComponent } from 'expo';
import Ionicons from '@expo/vector-icons/Ionicons';

// Polyfill btoa and atob for React Native Hermes runtime
function safeBtoa(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < str.length; i += 3) {
    const a = str.charCodeAt(i);
    const b = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
    const c = i + 2 < str.length ? str.charCodeAt(i + 2) : 0;
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < str.length ? chars[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < str.length ? chars[c & 63] : '=';
  }
  return out;
}

function safeAtob(b64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(b64).replace(/=+$/, '');
  let out = '';
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : 0;
    const d = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : 0;
    out += String.fromCharCode((a << 2) | (b >> 4));
    if (i + 2 < clean.length) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (i + 3 < clean.length) out += String.fromCharCode(((c & 3) << 6) | d);
  }
  return out;
}

if (typeof globalThis !== 'undefined') {
  if (typeof globalThis.btoa === 'undefined') globalThis.btoa = safeBtoa;
  if (typeof globalThis.atob === 'undefined') globalThis.atob = safeAtob;
}

// Expose React and ReactNative for universal element bridge
globalThis.React = React;
globalThis.ReactNative = ReactNative;

// Register Ionicons for the professional Icon component system
globalThis.FlareIcons = { Ionicons };

// Register animated "Spin Swirl" FlareLoaderComponent (Flame logo + spinning dual-tone swirl)
function FlareSpinSwirlLoader({ size = 56, label, theme = 'day', testID }) {
  const spinAnim = React.useRef(new ReactNative.Animated.Value(0)).current;
  useEffect(() => {
    const loop = ReactNative.Animated.loop(
      ReactNative.Animated.timing(spinAnim, {
        toValue: 1,
        duration: 1100,
        easing: ReactNative.Easing ? ReactNative.Easing.linear : undefined,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [spinAnim]);

  const rotateOuter = spinAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const rotateInner = spinAnim.interpolate({ inputRange: [0, 1], outputRange: ['90deg', '450deg'] });
  const outerSize = size;
  const innerSize = Math.round(size * 0.78);
  const logoSize = Math.round(size * 0.48);
  const txtColor = theme === 'night' ? '#CBD5E1' : '#475569';

  return React.createElement(
    ReactNative.View,
    { testID, style: { alignItems: 'center', justifyContent: 'center', paddingVertical: 14 } },
    React.createElement(
      ReactNative.View,
      { style: { width: outerSize, height: outerSize, alignItems: 'center', justifyContent: 'center' } },
      React.createElement(ReactNative.Animated.View, {
        style: {
          position: 'absolute',
          width: outerSize,
          height: outerSize,
          borderRadius: outerSize / 2,
          borderWidth: 3,
          borderTopColor: '#EC297B',
          borderRightColor: '#F97316',
          borderBottomColor: 'rgba(236, 41, 123, 0.18)',
          borderLeftColor: 'transparent',
          transform: [{ rotate: rotateOuter }],
        },
      }),
      React.createElement(ReactNative.Animated.View, {
        style: {
          position: 'absolute',
          width: innerSize,
          height: innerSize,
          borderRadius: innerSize / 2,
          borderWidth: 2.5,
          borderTopColor: '#F97316',
          borderRightColor: 'rgba(249, 115, 22, 0.22)',
          borderBottomColor: '#EC297B',
          borderLeftColor: 'transparent',
          transform: [{ rotate: rotateInner }],
        },
      }),
      React.createElement(ReactNative.Image, {
        source: require('./assets/logo.png'),
        style: { width: logoSize, height: logoSize, resizeMode: 'contain' },
      })
    ),
    label
      ? React.createElement(
          ReactNative.Text,
          { style: { marginTop: 8, fontSize: 12, fontWeight: '600', color: txtColor } },
          label
        )
      : null
  );
}
globalThis.FlareLoaderComponent = FlareSpinSwirlLoader;

// Facebook-style responsive full-width auto-aspect Image (zero sidebars, zero head crop)
const _aspectRatioCache = {};
function FlareAutoAspectImage({ source, style, testID }) {
  const uri = source && typeof source === 'object' ? source.uri : null;
  const [ratio, setRatio] = useState(() => (uri && _aspectRatioCache[uri] ? _aspectRatioCache[uri] : 0.8));

  useEffect(() => {
    if (!uri) return;
    if (_aspectRatioCache[uri]) {
      setRatio(_aspectRatioCache[uri]);
      return;
    }
    let mounted = true;
    ReactNative.Image.getSize(
      uri,
      (w, h) => {
        if (mounted && w > 0 && h > 0) {
          const clamped = Math.max(0.62, Math.min(1.91, w / h));
          _aspectRatioCache[uri] = clamped;
          setRatio(clamped);
        }
      },
      () => {}
    );
    return () => {
      mounted = false;
    };
  }, [uri]);

  return React.createElement(ReactNative.Image, {
    testID,
    source,
    resizeMode: 'cover',
    onLoad: (ev) => {
      const dims = ev && ev.nativeEvent && ev.nativeEvent.source;
      if (dims && dims.width > 0 && dims.height > 0) {
        const clamped = Math.max(0.62, Math.min(1.91, dims.width / dims.height));
        if (uri) _aspectRatioCache[uri] = clamped;
        setRatio(clamped);
      }
    },
    style: [style, { width: '100%', height: undefined, aspectRatio: ratio }],
  });
}
globalThis.FlareAutoImage = FlareAutoAspectImage;

// Inline 60-second Live Video Player powered by expo-av
function FlareNativeVideoPlayer({ uri, durationSec, style, testID }) {
  try {
    const { Video, ResizeMode } = require('expo-av');
    if (Video) {
      return React.createElement(Video, {
        testID,
        source: { uri },
        useNativeControls: true,
        resizeMode: ResizeMode ? ResizeMode.CONTAIN : 'contain',
        isLooping: false,
        style: [{ width: '100%', height: 320, borderRadius: 12, backgroundColor: '#0A0D14' }, style],
      });
    }
  } catch {}
  return React.createElement(
    ReactNative.View,
    { testID, style: [{ width: '100%', height: 220, borderRadius: 12, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center' }, style] },
    React.createElement(ReactNative.Text, { style: { color: '#FFFFFF', fontWeight: '700' } }, `Live Video (${durationSec || 0}s)`)
  );
}
globalThis.FlareVideoPlayer = FlareNativeVideoPlayer;

// Interactive Vertical-Bar Waveform Audio Player (expo-av) with Theme Color Progress Fill
let _activeFlareSound = null;
let _activeFlareStopCb = null;

const WAVE_BAR_HEIGHTS = [
  16, 22, 18, 26, 20, 14, 24, 28, 19, 15, 25, 22, 17, 12, 21, 28,
  24, 16, 27, 22, 18, 25, 20, 14, 23, 28, 21, 17, 24, 19, 26, 15,
];

function formatAudioClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

function FlareWaveformAudioPlayer({ uri, durationSec = 0, theme = 'day', testID }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [posSec, setPosSec] = useState(0);
  const [totalSec, setTotalSec] = useState(Math.max(1, Number(durationSec) || 1));
  const soundRef = React.useRef(null);

  useEffect(() => {
    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, [uri]);

  const togglePlay = async () => {
    if (!uri) return;
    try {
      const { Audio } = require('expo-av');
      if (isPlaying && soundRef.current) {
        await soundRef.current.pauseAsync();
        setIsPlaying(false);
        return;
      }

      if (_activeFlareSound && _activeFlareSound !== soundRef.current) {
        try {
          await _activeFlareSound.stopAsync();
          await _activeFlareSound.unloadAsync();
        } catch {}
        if (typeof _activeFlareStopCb === 'function') _activeFlareStopCb();
        _activeFlareSound = null;
        _activeFlareStopCb = null;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
      });

      if (soundRef.current) {
        const status = await soundRef.current.getStatusAsync();
        if (status && status.isLoaded) {
          if (status.positionMillis >= (status.durationMillis || 0) - 200) {
            await soundRef.current.setPositionAsync(0);
          }
          await soundRef.current.playAsync();
          _activeFlareSound = soundRef.current;
          _activeFlareStopCb = () => { setIsPlaying(false); setPosSec(0); };
          setIsPlaying(true);
          return;
        }
      }

      setIsLoading(true);
      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true, progressUpdateIntervalMillis: 120 },
        (st) => {
          if (!st || !st.isLoaded) return;
          const dSec = st.durationMillis ? st.durationMillis / 1000 : Math.max(1, Number(durationSec) || 1);
          const pSec = st.positionMillis ? st.positionMillis / 1000 : 0;
          setTotalSec(dSec);
          setPosSec(pSec);
          if (st.didJustFinish) {
            setIsPlaying(false);
            setPosSec(0);
          }
        }
      );
      soundRef.current = sound;
      _activeFlareSound = sound;
      _activeFlareStopCb = () => { setIsPlaying(false); setPosSec(0); };
      setIsPlaying(true);
    } catch (e) {
      console.warn('Audio playback error:', e);
      ReactNative.Alert.alert('Audio Playback Error', 'Could not play this voice note right now.');
    } finally {
      setIsLoading(false);
    }
  };

  const isNight = theme === 'night';
  const bg = isNight ? '#171C2A' : '#F4F5FA';
  const inactiveBar = isNight ? '#334155' : '#CBD5E1';
  const activeBar = '#EC297B';
  const subTxt = isNight ? '#94A3B8' : '#64748B';
  const progressRatio = totalSec > 0 ? Math.min(1, posSec / totalSec) : 0;
  const filledBars = Math.round(progressRatio * WAVE_BAR_HEIGHTS.length);

  return React.createElement(
    ReactNative.TouchableOpacity,
    {
      testID,
      activeOpacity: 0.85,
      onPress: togglePlay,
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: bg,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 12,
        gap: 10,
      },
    },
    React.createElement(
      ReactNative.View,
      {
        style: {
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: '#EC297B',
          alignItems: 'center',
          justifyContent: 'center',
        },
      },
      React.createElement(Ionicons, {
        name: isLoading ? 'hourglass-outline' : isPlaying ? 'pause' : 'play',
        size: 18,
        color: '#FFFFFF',
      })
    ),
    React.createElement(
      ReactNative.View,
      {
        style: {
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 30,
          gap: 2,
        },
      },
      ...WAVE_BAR_HEIGHTS.map((h, idx) =>
        React.createElement(ReactNative.View, {
          key: `wb_${idx}`,
          style: {
            width: 3.5,
            height: h,
            borderRadius: 2,
            backgroundColor: idx < filledBars ? activeBar : inactiveBar,
          },
        })
      )
    ),
    React.createElement(
      ReactNative.Text,
      { style: { fontSize: 11.5, fontWeight: '700', color: subTxt, minWidth: 34, textAlign: 'right' } },
      isPlaying ? formatAudioClock(posSec) : formatAudioClock(totalSec)
    )
  );
}
globalThis.FlareAudioPlayer = FlareWaveformAudioPlayer;

// Smooth 3-Dot Wave Animation for Email Verification Badge
function FlareWaveDots({ color = '#FFFFFF', size = 5, style }) {
  const dots = React.useRef([
    new ReactNative.Animated.Value(0),
    new ReactNative.Animated.Value(0),
    new ReactNative.Animated.Value(0),
  ]).current;

  useEffect(() => {
    const anims = dots.map((val, idx) =>
      ReactNative.Animated.loop(
        ReactNative.Animated.sequence([
          ReactNative.Animated.delay(idx * 140),
          ReactNative.Animated.timing(val, { toValue: -4, duration: 280, useNativeDriver: true }),
          ReactNative.Animated.timing(val, { toValue: 0, duration: 280, useNativeDriver: true }),
          ReactNative.Animated.delay((2 - idx) * 140 + 180),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [dots]);

  return React.createElement(
    ReactNative.View,
    { style: [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 }, style] },
    dots.map((val, idx) =>
      React.createElement(ReactNative.Animated.View, {
        key: idx,
        style: {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          transform: [{ translateY: val }],
        },
      })
    )
  );
}
globalThis.FlareWaveDots = FlareWaveDots;

// Responsive viewport width tracker for slim vs normal/wide phones
globalThis.FlareViewportWidth = ReactNative.Dimensions.get('window').width || 390;
try {
  ReactNative.Dimensions.addEventListener('change', ({ window }) => {
    if (window && typeof window.width === 'number') {
      globalThis.FlareViewportWidth = window.width;
    }
  });
} catch {}

// Persistent session storage using Expo FileSystem (survives app kill/restart)
globalThis.FlareSessionStorage = {
  _cache: {},
  _loaded: false,
  _filePath: function () {
    try {
      const FS = require('expo-file-system');
      return FS && FS.documentDirectory ? FS.documentDirectory + 'flare_session.json' : null;
    } catch {
      return null;
    }
  },
  _ensureLoaded: async function () {
    if (this._loaded) return;
    this._loaded = true;
    try {
      const FS = require('expo-file-system');
      const path = this._filePath();
      if (!path) return;
      const info = await FS.getInfoAsync(path);
      if (info && info.exists) {
        const raw = await FS.readAsStringAsync(path);
        const parsed = JSON.parse(raw || '{}');
        if (parsed && typeof parsed === 'object') {
          this._cache = parsed;
        }
      }
    } catch {}
  },
  _flush: async function () {
    try {
      const FS = require('expo-file-system');
      const path = this._filePath();
      if (!path) return;
      await FS.writeAsStringAsync(path, JSON.stringify(this._cache));
    } catch {}
  },
  getItem: async function (key) {
    await this._ensureLoaded();
    return Object.prototype.hasOwnProperty.call(this._cache, key) ? this._cache[key] : null;
  },
  setItem: async function (key, value) {
    await this._ensureLoaded();
    this._cache[key] = String(value);
    await this._flush();
  },
  removeItem: async function (key) {
    await this._ensureLoaded();
    delete this._cache[key];
    await this._flush();
  },
};

// Auth bridge for Google Sign-In via Firebase web OAuth + flare:// deep link return
globalThis.FlareAuthBridge = {
  openGoogleSignIn: async () => {
    try {
      await ReactNative.Linking.openURL('https://flareapps.vercel.app/auth/google-mobile');
    } catch (e) {
      ReactNative.Alert.alert('Sign-In Error', 'Could not open browser for Google Sign-In.');
    }
  },
};

// Media bridge for native image picker, camera, and voice recording
globalThis.FlareMediaBridge = {
  pickImage: async (options = {}) => {
    try {
      const ImagePicker = require('expo-image-picker');
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        ReactNative.Alert.alert('Permission Required', 'Please grant photo library access in Settings.');
        return null;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Images : ['images'],
        allowsEditing: true,
        aspect: Array.isArray(options.aspect) ? options.aspect : [1, 1],
        quality: typeof options.quality === 'number' ? Math.min(options.quality, 0.6) : 0.55,
        base64: true,
        exif: false,
      });
      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        let b64 = asset.base64;
        if (!b64 && asset.uri) {
          try {
            const FS = require('expo-file-system');
            b64 = await FS.readAsStringAsync(asset.uri, { encoding: FS.EncodingType.Base64 });
          } catch {}
        }
        if (!b64 || typeof b64 !== 'string') {
          ReactNative.Alert.alert('Photo Error', 'Could not read the selected photo. Please try another image.');
          return null;
        }
        const mime = asset.mimeType && asset.mimeType.startsWith('image/') && !asset.mimeType.includes('heic')
          ? asset.mimeType
          : 'image/jpeg';
        return 'data:' + mime + ';base64,' + b64;
      }
      return null;
    } catch (e) {
      console.warn('Image picker unavailable:', e);
      return null;
    }
  },
  takePhoto: async () => {
    try {
      const ImagePicker = require('expo-image-picker');
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        ReactNative.Alert.alert('Permission Required', 'Please grant camera access in Settings.');
        return null;
      }
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.78,
        base64: true,
        exif: true,
      });
      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        const exif = asset.exif || {};
        const lens = String(exif.LensModel || exif.LensMake || exif.Model || '').toLowerCase();
        const isSelfie = lens.includes('front') || lens.includes('truedepth') || lens.includes('selfie') || exif.Orientation === 2 || exif.Orientation === 4;
        return {
          dataUrl: 'data:image/jpeg;base64,' + asset.base64,
          isSelfie,
        };
      }
      return null;
    } catch (e) {
      console.warn('Camera unavailable:', e);
      return null;
    }
  },
  recordVideo: async (signFn) => {
    try {
      const ImagePicker = require('expo-image-picker');
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        ReactNative.Alert.alert('Permission Required', 'Please grant camera access in Settings.');
        return null;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Videos : ['videos'],
        videoMaxDuration: 60,
        allowsEditing: false,
        quality: 0.7,
      });
      if (result.canceled || !result.assets || !result.assets[0]) return null;
      const asset = result.assets[0];
      const durationSec = Math.max(1, Math.min(60, Math.round((asset.duration || 1000) / 1000)));
      const sig = await signFn('video');
      const form = new FormData();
      form.append('file', {
        uri: asset.uri,
        type: asset.mimeType || 'video/mp4',
        name: 'flare_live_video.mp4',
      });
      form.append('api_key', sig.apiKey);
      form.append('timestamp', sig.timestamp);
      form.append('folder', sig.folder);
      form.append('transformation', sig.transformation);
      form.append('signature', sig.signature);
      const up = await fetch(sig.uploadUrl, { method: 'POST', body: form });
      if (!up.ok) {
        throw new Error('Video upload failed. Please try again.');
      }
      const json = await up.json();
      if (!json.secure_url) throw new Error('Could not obtain video URL.');
      return { videoUrl: json.secure_url, durationSec };
    } catch (e) {
      console.warn('Video record/upload error:', e);
      ReactNative.Alert.alert('Video Upload Failed', String(e?.message || e));
      return null;
    }
  },
  _recording: null,
  _recordStartMs: 0,
  startVoiceRecording: async function () {
    try {
      const { Audio } = require('expo-av');
      const perm = await Audio.requestPermissionsAsync();
      if (!perm || perm.status !== 'granted') {
        ReactNative.Alert.alert('Permission Required', 'Please grant microphone access in Settings.');
        return false;
      }
      // Wait for iOS AppState to return to 'active' after system permission dialog
      if (ReactNative.AppState && ReactNative.AppState.currentState !== 'active') {
        await new Promise((resolve) => {
          const sub = ReactNative.AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active') {
              if (sub && typeof sub.remove === 'function') sub.remove();
              resolve();
            }
          });
          setTimeout(() => {
            if (sub && typeof sub.remove === 'function') sub.remove();
            resolve();
          }, 1500);
        });
      }
      await new Promise((r) => setTimeout(r, 250));
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      this._recording = recording;
      this._recordStartMs = Date.now();
      return true;
    } catch (e) {
      console.warn('Voice recording failed to start:', e);
      ReactNative.Alert.alert('Microphone Unavailable', String(e?.message || e));
      return false;
    }
  },
  stopVoiceRecording: async function () {
    try {
      const rec = this._recording;
      if (!rec) return null;
      this._recording = null;
      const durationSec = Math.max(1, Math.min(30, Math.round((Date.now() - this._recordStartMs) / 1000)));
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      if (!uri) return null;
      const FS = require('expo-file-system');
      const b64 = await FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 });
      return {
        dataUrl: 'data:audio/m4a;base64,' + b64,
        durationSec,
      };
    } catch (e) {
      console.warn('Voice recording failed to stop:', e);
      return null;
    }
  },
};

import { getSharedFlareAppController } from './dist/ui/FlareMobileApp.js';
import { renderNativeNode } from './dist/ui/elements.js';

class FlareErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Flare Mobile Root Crash:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      const FallbackContainer = ReactNative.SafeAreaView || ReactNative.View;
      return React.createElement(
        FallbackContainer,
        {
          style: {
            flex: 1,
            width: '100%',
            height: '100%',
            backgroundColor: '#0A0D14',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          },
        },
        React.createElement(
          ReactNative.Text,
          { style: { color: '#EC297B', fontSize: 26, fontWeight: '800', marginBottom: 12 } },
          'Flare'
        ),
        React.createElement(
          ReactNative.Text,
          { style: { color: '#F8FAFC', fontSize: 16, fontWeight: '600', marginBottom: 8 } },
          'Application Recovery'
        ),
        React.createElement(
          ReactNative.Text,
          { style: { color: '#94A3B8', fontSize: 13, textAlign: 'center', marginBottom: 24 } },
          String(this.state.error?.message || this.state.error || 'Unexpected rendering error')
        ),
        React.createElement(
          ReactNative.TouchableOpacity,
          {
            onPress: () => this.setState({ hasError: false, error: null }),
            style: {
              backgroundColor: '#EC297B',
              paddingHorizontal: 28,
              paddingVertical: 12,
              borderRadius: 999,
            },
          },
          React.createElement(
            ReactNative.Text,
            { style: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 } },
            'Restart Flare'
          )
        )
      );
    }
    return this.props.children;
  }
}

function FlareAppContent() {
  const [, setTick] = useState(0);
  const controller = getSharedFlareAppController();
  const registeredPushUserRef = React.useRef(null);

  useEffect(() => {
    void controller.restoreSession();
    const handleDeepLink = async (url) => {
      try {
        if (!url || !url.includes('flare://auth')) return;
        const match = /[?&]token=([^&]+)/.exec(url);
        if (match && match[1]) {
          const token = decodeURIComponent(match[1]);
          const storage = globalThis.FlareSessionStorage;
          if (storage && typeof storage.setItem === 'function') {
            await storage.setItem('flare_auth_token', token);
            await controller.restoreSession();
          }
        }
      } catch {}
    };
    void ReactNative.Linking.getInitialURL().then((u) => { if (u) void handleDeepLink(u); }).catch(() => {});
    const linkSub = ReactNative.Linking.addEventListener('url', (ev) => {
      if (ev && ev.url) void handleDeepLink(ev.url);
    });
    try {
      const Notifications = require('expo-notifications');
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });
    } catch {
      // expo-notifications unavailable in test/web context
    }
    return controller.subscribe(() => {
      setTick((t) => t + 1);
      try {
        const st = controller.getState?.();
        const userId = st?.currentUser?.userId || null;
        if (st?.isAuthenticated && userId && registeredPushUserRef.current !== userId) {
          registeredPushUserRef.current = userId;
          void (async () => {
            try {
              const storage = globalThis.FlareSessionStorage;
              const authToken = storage && typeof storage.getItem === 'function'
                ? await storage.getItem('flare_auth_token')
                : null;
              if (!authToken) {
                registeredPushUserRef.current = null;
                return;
              }
              const Notifications = require('expo-notifications');
              if (ReactNative.Platform.OS === 'android') {
                await Notifications.setNotificationChannelAsync('default', {
                  name: 'Flare Alerts',
                  importance: Notifications.AndroidImportance.MAX,
                  vibrationPattern: [0, 250, 250, 250],
                  lightColor: '#EC297B',
                });
              }
              const { status: existingStatus } = await Notifications.getPermissionsAsync();
              let finalStatus = existingStatus;
              if (existingStatus !== 'granted') {
                const { status } = await Notifications.requestPermissionsAsync();
                finalStatus = status;
              }
              if (finalStatus !== 'granted') return;
              const deviceToken = await Notifications.getDevicePushTokenAsync();
              if (!deviceToken?.data) return;
              const apiBase = 'https://kaium2005-aveline-backend.hf.space';
              await fetch(`${apiBase}/api/push/register`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({
                  token: String(deviceToken.data),
                  platform: ReactNative.Platform.OS,
                }),
              });
            } catch {
              // Non-blocking push registration
            }
          })();
        } else if (!st?.isAuthenticated) {
          registeredPushUserRef.current = null;
        }
      } catch {
        // ignore
      }
    });
  }, [controller]);

  try {
    const tree = controller.render();
    return renderNativeNode(tree, React, ReactNative);
  } catch (err) {
    console.error('Flare Controller Render Exception:', err);
    throw err;
  }
}

function FlareAppRoot() {
  return React.createElement(
    FlareErrorBoundary,
    null,
    React.createElement(FlareAppContent, null)
  );
}

registerRootComponent(FlareAppRoot);
