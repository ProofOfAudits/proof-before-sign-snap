// Task 8 built-Snap suite: @metamask/snaps-jest against dist/ built with POA_TASK8_PREVIEW=1 and the MOCK preview
// server on 4101 (npm run test:e2e:task8). Simulated wallet; not an installed MetaMask acceptance.
module.exports={preset:'@metamask/snaps-jest',testMatch:['<rootDir>/e2e-task8/**/*.e2e.js'],maxWorkers:1,testTimeout:120000};
