// https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require("expo/metro-config");
const fs = require("fs");
const path = require("path");

/** Dossier « node_modules/tslib » le plus proche du fichier qui l'importe. */
function tslibEs6(fromFile) {
  for (let dir = path.dirname(fromFile); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", "tslib", "tslib.es6.js");
    if (fs.existsSync(candidate)) return candidate;
    if (path.dirname(dir) === dir) return null;
  }
}

const config = getDefaultConfig(__dirname);

// Le programme Windows (desktop/) a ses propres dépendances (Electron) : Metro ne les parcourt pas.
config.resolver.blockList = [...[].concat(config.resolver.blockList ?? []), /[\\/]desktop[\\/](node_modules|web|dist)[\\/].*/];

// Version web : pdf-lib dépend de tslib 1, dont l'entrée « import » plante dans le navigateur
// (« Cannot destructure property '__extends' »). On sert sa version ES, prévue pour les bundlers.
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === "web" && moduleName === "tslib") {
    const filePath = tslibEs6(context.originModulePath);
    if (filePath) return { type: "sourceFile", filePath };
  }
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
