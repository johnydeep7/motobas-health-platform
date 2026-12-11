// The app reads the specialty map from the shared contracts package at the repo root, so Metro has to watch the
// monorepo rather than only this folder. Nothing else is shared, and the app keeps its own node_modules.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);
config.watchFolders = [path.resolve(projectRoot, '../..')];

module.exports = config;
