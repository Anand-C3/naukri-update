const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { execSync } = require('child_process');

const PROFILE_DIR_2 = path.join(__dirname, '.naukri-account2-profile');

function isProfilePage(urlStr) {
  try {
    const u = new URL(urlStr);
    return !u.pathname.includes('login') && (u.pathname.startsWith('/mnjuser/profile') || u.pathname.startsWith('/mnjuser/homepage'));
  } catch {
    return false;
  }
}

(async () => {
  console.log('\n===============================================================');
  console.log('🌐 Opening Chrome Window for Account 2 Login...');
  console.log('===============================================================\n');

  const ctx = await chromium.launchPersistentContext(PROFILE_DIR_2, {
    channel: 'chrome',
    headless: false,
    viewport: { width: 1280, height: 850 },
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox']
  });

  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://www.naukri.com/nlogin/login?URL=https://www.naukri.com/mnjuser/profile', {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });

  console.log('👉 A Chrome window is now open on your screen.');
  console.log('👉 Please enter your credentials and log into Account 2.');
  console.log('👉 Once you are logged in and your profile page loads, I will capture the session.\n');
  console.log('Waiting for login...');

  let loggedIn = false;
  for (let i = 0; i < 300; i++) {
    await page.waitForTimeout(2000);

    const cookies = await ctx.cookies();
    const hasNaukAt = cookies.some(c => c.name === 'nauk_at' && c.value && c.value.length > 20);
    const hasIsLogin = cookies.some(c => c.name === 'is_login' && c.value === '1');
    const onProfile = ctx.pages().some(p => isProfilePage(p.url()));

    if ((hasNaukAt || hasIsLogin) && onProfile) {
      loggedIn = true;
      break;
    }
  }

  if (loggedIn) {
    console.log('\n===============================================================');
    console.log('🎉 SUCCESS: Logged-in profile page and auth cookies detected!');
    console.log('===============================================================\n');
    await page.waitForTimeout(3000);
    const statePath = path.join(__dirname, 'storageState_account2.json');
    await ctx.storageState({ path: statePath });

    const stateObj = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    const transient = new Set(['ak_bmsc', 'bm_sv', 'bm_mi', '_abck', 'bm_sz', 'g_state']);
    if (Array.isArray(stateObj.cookies)) {
      stateObj.cookies = stateObj.cookies.filter(c => !transient.has(c.name));
    }
    const rawJson = JSON.stringify(stateObj, null, 2);
    fs.writeFileSync(statePath, rawJson, 'utf8');
    const compressed = zlib.gzipSync(Buffer.from(rawJson, 'utf8'));
    const b64 = compressed.toString('base64');

    const sessionFile = path.join(__dirname, 'session_account2_base64.txt');
    fs.writeFileSync(sessionFile, b64, 'utf8');
    console.log(`✅ Session saved to session_account2_base64.txt (${b64.length} bytes).`);

    console.log('📤 Syncing NAUKRI_SESSION_2_B64 secret to GitHub Actions (Anand-C3/naukri-update)...');
    try {
      execSync('gh secret set NAUKRI_SESSION_2_B64 --repo Anand-C3/naukri-update', {
        input: b64,
        stdio: ['pipe', 'inherit', 'inherit']
      });
      console.log('✅ GitHub secret NAUKRI_SESSION_2_B64 updated successfully!');

      console.log('🚀 Triggering fresh cloud workflow run for Account 2...');
      execSync('gh workflow run naukri-refresh-account2.yml --repo Anand-C3/naukri-update', {
        stdio: 'inherit'
      });
      console.log('✅ Account 2 cloud workflow triggered!');
    } catch (err) {
      console.error('⚠️ Note: Could not auto-sync secret via gh CLI:', err.message);
    }
  } else {
    console.log('\n❌ Timed out waiting for login. Please run again when you are ready to log in.');
  }

  await ctx.close();
  process.exit(0);
})();
