const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

/**
 * Redirect Node.js built-in modules that Metro/Hermes cannot resolve
 * to lightweight React Native compatible shims.
 *
 * This covers ALL packages in the monorepo that import node:crypto or
 * node:perf_hooks (including @flare/shared, @flare/mobile, etc.).
 */
const nodeCryptoShim = path.resolve(projectRoot, 'shims/node-crypto.js');
const nodePerfShim = path.resolve(projectRoot, 'shims/node-perf-hooks.js');

const NODE_BUILTIN_SHIMS = {
  'node:crypto': nodeCryptoShim,
  'crypto': nodeCryptoShim,
  'node:perf_hooks': nodePerfShim,
  'perf_hooks': nodePerfShim,
};

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (NODE_BUILTIN_SHIMS[moduleName]) {
    return {
      filePath: NODE_BUILTIN_SHIMS[moduleName],
      type: 'sourceFile',
    };
  }
  // Fall through to default Metro resolution
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
