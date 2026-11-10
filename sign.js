const path = require('path');
const { signAsync } = require('electron-osx-sign');

const APP_NAME = 'zStudio.app';
const APP_PATH = path.resolve(__dirname, 'dist', 'zStudio-darwin-arm64', APP_NAME);

async function main() {
  console.log('🔐 Signing with electron-osx-sign...');

  await signAsync({
    app: APP_PATH,
    identity: "Developer ID Application: Yonathan Zohar (8U7MH9YFG4)",
    hardenedRuntime: true,
    entitlements: path.resolve(__dirname, 'entitlements.plist'),
    'entitlements-inherit': path.resolve(__dirname, 'entitlements.plist'),
    gatekeeperAssess: false, // Electron recommends skipping this
  });

  console.log('✅ App signed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
