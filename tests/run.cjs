const { spawnSync } = require('node:child_process');
const path = require('node:path');

for (const build of ['stable', 'dev']) {
  console.log('Testing Youtify ' + build);
  const suites = ['app-regressions', 'chat-regressions', 'lyrics-regressions', 'big-lyrics-morph-regressions', 'dev-chat-layout'];
  if (build === 'dev') suites.push('dev-notifications', 'dev-reply-race', 'dev-chat-loading', 'dev-pins-search', 'dev-experimental-motion');
  for (const suite of suites) {
    const result = spawnSync(process.execPath, [path.join(__dirname, suite + '.cjs')], {
      env: { ...process.env, YOUTIFY_TEST_BUILD: build },
      stdio: 'inherit'
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = 1;
  }
}
