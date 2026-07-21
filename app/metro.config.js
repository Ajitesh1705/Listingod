// Monorepo wiring. Metro defaults to the app folder, so it needs telling that
// `@listingflow/shared` lives outside it and that packages are hoisted to the
// workspace root.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];
// Resolve one copy of each package, from the root, rather than following the
// workspace symlink into a second instance.
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
