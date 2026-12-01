// Simulated-wallet e2e for the locally built Snap (dist/ + snap.manifest.json). Not an installed MetaMask acceptance.
// One worker: the e2e files share the local fixture port 4100.
module.exports={preset:'@metamask/snaps-jest',testMatch:['<rootDir>/e2e/**/*.e2e.js'],maxWorkers:1};
