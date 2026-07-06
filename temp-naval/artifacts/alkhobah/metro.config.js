const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push("mbtiles", "db", "sqlite");

module.exports = config;
