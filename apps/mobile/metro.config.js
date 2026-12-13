// Configuration Metro par défaut d'Expo : elle gère déjà les monorepos pnpm
// (paquets @wcp/* du dépôt résolus vers leur dossier dist/).
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
