import React, { useState, useEffect } from 'react';
import * as ReactNative from 'react-native';
import { registerRootComponent } from 'expo';
import { getSharedFlareAppController } from './dist/ui/FlareMobileApp.js';
import { renderNativeNode } from './dist/ui/elements.js';

// Expose React and ReactNative for universal element bridge
globalThis.React = React;
globalThis.ReactNative = ReactNative;

function FlareAppRoot() {
  const [, setTick] = useState(0);
  const controller = getSharedFlareAppController();

  useEffect(() => {
    return controller.subscribe(() => {
      setTick((t) => t + 1);
    });
  }, [controller]);

  const tree = controller.render();
  return renderNativeNode(tree, React, ReactNative);
}

registerRootComponent(FlareAppRoot);
