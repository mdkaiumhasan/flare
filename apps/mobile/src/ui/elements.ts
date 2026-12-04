/**
 * Flare Mobile Universal UI Elements & Node Builder
 * Isomorphic UI tree builder that runs seamlessly in both:
 * 1. Node.js automated test runner (`node --test`) for 100% deterministic assertion
 * 2. React Native / Expo New Architecture runtime (`Hermes`) via dynamic React bridge
 */

import type { FlareUiNode } from './types.js';

export function createUiNode(
  type: string,
  props: Record<string, unknown> = {},
  ...children: readonly (FlareUiNode | string | number | boolean | null | undefined)[]
): FlareUiNode {
  const flattened: FlareUiNode[] = [];
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === '') {
      continue;
    }
    if (typeof child === 'string' || typeof child === 'number') {
      flattened.push({
        type: 'Text',
        props: { children: String(child) },
        children: [],
        testId: typeof props['testId'] === 'string' ? `${props['testId']}_text` : undefined,
      });
    } else if (typeof child === 'object' && 'type' in child) {
      flattened.push(child as FlareUiNode);
    }
  }

  const { key, testId, ...restProps } = props;
  return {
    type,
    props: restProps,
    children: flattened,
    key: typeof key === 'string' ? key : undefined,
    testId: typeof testId === 'string' ? testId : undefined,
  };
}

// Convenient Semantic Node Creators
export const View = (props: Record<string, unknown> = {}, ...children: readonly (FlareUiNode | string | number | null | undefined)[]) =>
  createUiNode('View', props, ...children);

export const Text = (props: Record<string, unknown> = {}, ...children: readonly (FlareUiNode | string | number | null | undefined)[]) =>
  createUiNode('Text', props, ...children);

export const TouchableOpacity = (props: Record<string, unknown> = {}, ...children: readonly (FlareUiNode | string | number | null | undefined)[]) =>
  createUiNode('TouchableOpacity', props, ...children);

export const TextInput = (props: Record<string, unknown> = {}) =>
  createUiNode('TextInput', props);

export const ScrollView = (props: Record<string, unknown> = {}, ...children: readonly (FlareUiNode | string | number | null | undefined)[]) =>
  createUiNode('ScrollView', props, ...children);

export const Image = (props: Record<string, unknown> = {}) =>
  createUiNode('Image', props);

export const Icon = (props: Record<string, unknown> = {}) =>
  createUiNode('Icon', props);

export const Loader = (props: Record<string, unknown> = {}) =>
  createUiNode('Loader', props);

export const Video = (props: Record<string, unknown> = {}) =>
  createUiNode('Video', props);

export const AudioPlayer = (props: Record<string, unknown> = {}) =>
  createUiNode('AudioPlayer', props);

export const Modal = (props: Record<string, unknown> = {}, ...children: readonly (FlareUiNode | string | number | null | undefined)[]) =>
  createUiNode('Modal', props, ...children);

export const SafeAreaView = (props: Record<string, unknown> = {}, ...children: readonly (FlareUiNode | string | number | null | undefined)[]) =>
  createUiNode('SafeAreaView', props, ...children);

export const StatusBar = (props: Record<string, unknown> = {}) =>
  createUiNode('StatusBar', props);

/**
 * Traverses a FlareUiNode tree to find all nodes matching a testId
 */
export function findUiNodesByTestId(root: FlareUiNode, testId: string): readonly FlareUiNode[] {
  const matches: FlareUiNode[] = [];
  function walk(node: FlareUiNode) {
    if (node.testId === testId) {
      matches.push(node);
    }
    for (const child of node.children) {
      walk(child);
    }
  }
  walk(root);
  return matches;
}

/**
 * Traverses a FlareUiNode tree to find the first node matching a testId
 */
export function findFirstUiNodeByTestId(root: FlareUiNode, testId: string): FlareUiNode | null {
  const all = findUiNodesByTestId(root, testId);
  return all.length > 0 ? (all[0] ?? null) : null;
}

export function WaveDots(props: {
  color?: string;
  size?: number;
  style?: Record<string, unknown>;
} = {}): FlareUiNode {
  return { type: 'WaveDots', props, children: [] };
}

/**
 * Extracts all plain text content from a FlareUiNode tree
 */
export function extractTextFromUiNode(node: FlareUiNode): string {
  const parts: string[] = [];
  function walk(n: FlareUiNode) {
    if (n.type === 'Text') {
      if (typeof n.props['children'] === 'string') {
        parts.push(n.props['children']);
      }
    }
    for (const child of n.children) {
      walk(child);
    }
  }
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Dynamic React Native element bridge.
 * When executed inside Expo / Hermes, converts FlareUiNode into native React elements.
 */
export function renderNativeNode(node: FlareUiNode, ReactRef?: Record<string, unknown>, ReactNativeRef?: Record<string, unknown>): unknown {
  let react: any = ReactRef ?? (typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['React'] : null);
  let reactNative: any = ReactNativeRef ?? (typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['ReactNative'] : null);

  if (!react) {
    try {
      react = (globalThis as any).React || (typeof require !== 'undefined' ? require('react') : null);
    } catch { }
  }
  if (!reactNative) {
    try {
      reactNative = (globalThis as any).ReactNative || (typeof require !== 'undefined' ? require('react-native') : null);
    } catch { }
  }

  if (!react || typeof react.createElement !== 'function') {
    // If running in Node.js test environment without React, return the pure AST node
    return node;
  }

  const createElement = react.createElement;
  let componentTarget: any = node.type;

  if (reactNative && typeof reactNative === 'object') {
    if (node.type === 'SafeAreaView') {
      componentTarget = reactNative.SafeAreaView || reactNative.View;
    } else if (node.type in reactNative) {
      componentTarget = reactNative[node.type];
    } else {
      componentTarget = reactNative.View;
    }
  }

  const { testId, key, children: propChildren, style: rawStyle, ...restProps } = node.props;
  const nativeProps: Record<string, unknown> = {
    ...restProps,
    testID: testId,
  };
  if (key !== undefined) {
    nativeProps['key'] = key;
  }

  // Ensure root-like or SafeAreaView containers always have explicit flex and dimension bounds
  if (node.type === 'SafeAreaView') {
    nativeProps['style'] = [{ flex: 1, width: '100%', height: '100%' }, rawStyle];
  } else if (rawStyle !== undefined) {
    nativeProps['style'] = rawStyle;
  }

  // Resolve Icon nodes to @expo/vector-icons Ionicons (Expo runtime) or placeholder View (Node.js tests)
  if (node.type === 'Icon') {
    const FlareIcons = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['FlareIcons'] as Record<string, unknown> | undefined : undefined;
    if (FlareIcons && typeof FlareIcons['Ionicons'] === 'function') {
      return createElement(FlareIcons['Ionicons'] as any, {
        name: nativeProps['name'],
        size: nativeProps['size'] ?? 22,
        color: nativeProps['color'] ?? '#64748B',
        style: nativeProps['style'],
        testID: nativeProps['testID'],
      });
    }
    // Fallback for test environments: render as a View placeholder
    if (reactNative && reactNative.View) {
      const sz = (nativeProps['size'] as number) ?? 22;
      return createElement(reactNative.View, {
        testID: nativeProps['testID'],
        style: { width: sz, height: sz },
      });
    }
    return node;
  }

  if (node.type === 'WaveDots') {
    const WaveComp = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['FlareWaveDots'] : undefined;
    if (typeof WaveComp === 'function') {
      return createElement(WaveComp as any, {
        color: nativeProps['color'] ?? '#FFFFFF',
        size: nativeProps['size'] ?? 5,
        style: nativeProps['style'],
      });
    }
    return reactNative && reactNative.View ? createElement(reactNative.View, { style: { width: 20, height: 8 } }) : node;
  }

  // Resolve Loader nodes to animated Spin Swirl FlareLoaderComponent
  if (node.type === 'Loader') {
    const LoaderComp = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['FlareLoaderComponent'] : undefined;
    if (typeof LoaderComp === 'function') {
      return createElement(LoaderComp as any, {
        size: nativeProps['size'] ?? 52,
        label: nativeProps['label'],
        theme: nativeProps['theme'] ?? 'day',
        testID: nativeProps['testID'],
      });
    }
    if (reactNative && reactNative.View) {
      return createElement(reactNative.View, {
        testID: nativeProps['testID'],
        style: { alignItems: 'center', justifyContent: 'center', padding: 12 },
      });
    }
    return node;
  }

  // Resolve Facebook-style auto-aspect Image nodes
  if (node.type === 'Image' && nativeProps['autoAspect'] === true) {
    const AutoImg = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['FlareAutoImage'] : undefined;
    if (typeof AutoImg === 'function') {
      return createElement(AutoImg as any, {
        source: nativeProps['source'],
        style: nativeProps['style'],
        testID: nativeProps['testID'],
      });
    }
  }

  // Resolve Video nodes to expo-av FlareVideoPlayer
  if (node.type === 'Video') {
    const VideoComp = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['FlareVideoPlayer'] : undefined;
    if (typeof VideoComp === 'function') {
      return createElement(VideoComp as any, {
        uri: nativeProps['uri'],
        durationSec: nativeProps['durationSec'],
        style: nativeProps['style'],
        testID: nativeProps['testID'],
      });
    }
    if (reactNative && reactNative.View) {
      return createElement(reactNative.View, {
        testID: nativeProps['testID'],
        style: nativeProps['style'] ?? { width: '100%', height: 220, backgroundColor: '#0F172A', borderRadius: 12 },
      });
    }
    return node;
  }

  // Resolve AudioPlayer nodes to interactive waveform FlareAudioPlayer
  if (node.type === 'AudioPlayer') {
    const AudioComp = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>)['FlareAudioPlayer'] : undefined;
    if (typeof AudioComp === 'function') {
      return createElement(AudioComp as any, {
        uri: nativeProps['uri'],
        durationSec: nativeProps['durationSec'],
        theme: nativeProps['theme'] ?? 'day',
        testID: nativeProps['testID'],
      });
    }
    if (reactNative && reactNative.View) {
      return createElement(reactNative.View, {
        testID: nativeProps['testID'],
        style: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 12 },
      });
    }
    return node;
  }

  // Protect against invalid local URIs (e.g. { uri: 'assets/logo.png' }) which crash RCTImageLoader on iOS and OkHttp on Android
  if (node.type === 'Image' && reactNative && reactNative.View) {
    const src = nativeProps['source'] as any;
    if (src && typeof src === 'object' && typeof src.uri === 'string') {
      const uri = src.uri;
      if (!uri.startsWith('http://') && !uri.startsWith('https://') && !uri.startsWith('data:') && !uri.startsWith('file://')) {
        return createElement(
          reactNative.View,
          {
            testID: nativeProps['testID'],
            style: [
              nativeProps['style'],
              { backgroundColor: '#EC297B', alignItems: 'center', justifyContent: 'center' }
            ],
          },
          createElement(reactNative.Text, { style: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13 } }, 'F')
        );
      }
    }
  }

  const childElements = node.children.map((c) => renderNativeNode(c, react, reactNative));

  if (propChildren !== undefined && childElements.length === 0) {
    return createElement(componentTarget, nativeProps, propChildren);
  }

  return createElement(componentTarget, nativeProps, ...childElements);
}
