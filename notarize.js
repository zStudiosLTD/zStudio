const path = require('path');
require('dotenv').config();
const { execSync } = require('child_process');

const APP_NAME = 'zStudio.app';
const APP_PATH = path.resolve(__dirname, 'dist', 'zStudio-darwin-arm64', APP_NAME);

async function main() {
  // Dynamically import @electron/notarize since it's an ESM module
  const { notarize } = await import('@electron/notarize');


  console.log('🚀 Notarizing...');
  await notarize({
    appBundleId: 'com.zstudios.zstudio',
    appPath: APP_PATH,
    appleId: process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_ID_PASSWORD,
    teamId: '8U7MH9YFG4',
  });

  console.log('✅ Notarization complete!');

  console.log('📎 Stapling...');
    execSync(`xcrun stapler staple "${APP_PATH}"`, { stdio: 'inherit' });

    console.log('🧪 Verifying stapling...');
    execSync(`xcrun stapler validate "${APP_PATH}"`, { stdio: 'inherit' });

  
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
