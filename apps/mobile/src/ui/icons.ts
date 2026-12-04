/**
 * Flare Mobile Professional Icon System
 *
 * Uses @expo/vector-icons Ionicons via the native element bridge.
 * - In Expo/Hermes runtime: renderNativeNode resolves 'Icon' nodes to actual Ionicons.
 * - In Node.js tests: Icon() just creates a FlareUiNode with type 'Icon' in the AST.
 *
 * Icon names follow Ionicons 5 naming convention:
 *   https://ionic.io/ionicons
 */

/** Canonical icon-name constants used throughout the mobile UI */
export const IC = {
  // ---- Bottom Navigation Tabs ----
  HOME: 'home-outline',
  HOME_ACTIVE: 'home',
  CHAT: 'chatbubble-outline',
  CHAT_ACTIVE: 'chatbubble',
  RADIO: 'radio-outline',
  RADIO_ACTIVE: 'radio',
  PEOPLE: 'people-outline',
  PEOPLE_ACTIVE: 'people',
  PERSON: 'person-outline',
  PERSON_ACTIVE: 'person',

  // ---- Top Bar ----
  SEARCH: 'search-outline',
  SEARCH_ACTIVE: 'search',
  BELL: 'notifications-outline',
  BELL_ACTIVE: 'notifications',

  // ---- Theme Toggle ----
  SUN: 'sunny-outline',
  MOON: 'moon-outline',

  // ---- Composer Modalities ----
  TEXT: 'text-outline',
  MIC: 'mic-outline',
  MIC_ACTIVE: 'mic',
  CAMERA: 'camera-outline',
  CAMERA_ACTIVE: 'camera',
  VIDEOCAM: 'videocam-outline',
  VIDEOCAM_ACTIVE: 'videocam',
  TRASH: 'trash-outline',
  FLAG: 'flag-outline',
  SWAP: 'swap-horizontal-outline',
  MORE: 'ellipsis-horizontal',
  LINK: 'link-outline',
  BOOKMARK: 'bookmark-outline',

  // ---- Media & Playback ----
  PLAY: 'play',
  PAUSE: 'pause',
  IMAGE: 'image-outline',
  IMAGE_ACTIVE: 'image',

  // ---- Profile Actions ----
  EDIT: 'create-outline',
  SETTINGS: 'settings-outline',
  SETTINGS_ACTIVE: 'settings',
  LOGOUT: 'log-out-outline',
  ADD_CIRCLE: 'add-circle-outline',

  // ---- General ----
  CHECK: 'checkmark',
  CLOSE: 'close',
  SEND: 'send',
  CHEVRON_FORWARD: 'chevron-forward',
  HEART: 'heart-outline',
  HEART_ACTIVE: 'heart',
  LOCATION: 'location-outline',
  SHIELD: 'shield-checkmark-outline',
  GLOBE: 'globe-outline',
  SPARKLES: 'sparkles-outline',
  MAIL: 'mail-outline',
  LOGO_GOOGLE: 'logo-google',
  LOGO_APPLE: 'logo-apple',
  LOGO_FACEBOOK: 'logo-facebook',
} as const;
