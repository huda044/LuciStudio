'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const assetsDir = path.join(root, 'src', 'assets');
const mainRs = fs.readFileSync(
  path.join(root, 'native', 'src-tauri', 'src', 'main.rs'),
  'utf8'
);

// Commands the offline W() wrapper refuses to send before they reach Rust.
const OFFLINE_BLOCKED = new Set([
  'account_login',
  'account_logout',
  'account_status',
  'account_cancel_login',
  'account_add_cookie',
  'account_add_studio',
  'account_add_api_key',
  'account_remove',
  'account_groups',
  'wallet_status',
  'wallet_redeem',
  'wallet_purchase',
  'wallet_topups',
  'wallet_topup',
  'wallet_topup_status',
  'update_install',
  'remote_info',
  'discord_presence'
]);

function registeredCommands() {
  const start = mainRs.indexOf('tauri::generate_handler![');
  assert.ok(start > 0, 'main.rs must register Tauri commands');
  const end = mainRs.indexOf('])', start);
  assert.ok(end > start, 'generate_handler! list must be closed');
  return new Set(
    mainRs
      .slice(start, end)
      .split(/[,\s]+/)
      .filter((token) => /^[a-z0-9_]+$/.test(token))
  );
}

function commandsCalledByUi() {
  const bundle = fs
    .readdirSync(assetsDir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => fs.readFileSync(path.join(assetsDir, name), 'utf8'))
    .join('\n');
  const callPattern = new RegExp('W\\x60([a-z0-9_]+)\\x60', 'g');
  return new Set([...bundle.matchAll(callPattern)].map((m) => m[1]));
}

test('every command the UI invokes is registered in the native app', () => {
  const registered = registeredCommands();
  const called = commandsCalledByUi();
  const missing = [...called].filter(
    (command) => !registered.has(command) && !OFFLINE_BLOCKED.has(command)
  );
  assert.deepEqual(missing, [], 'missing Tauri commands: ' + missing.join(', '));
});

test('every registered command is a real function in main.rs', () => {
  const registered = registeredCommands();
  const broken = [...registered].filter((command) => {
    const definition = new RegExp('fn\\s+' + command + '\\s*\\(');
    return !definition.test(mainRs);
  });
  assert.deepEqual(broken, [], 'registered but undefined: ' + broken.join(', '));
});

test('no command is registered twice', () => {
  const start = mainRs.indexOf('tauri::generate_handler![');
  const end = mainRs.indexOf('])', start);
  const names = mainRs
    .slice(start, end)
    .split(/[,\s]+/)
    .filter((token) => /^[a-z0-9_]+$/.test(token));
  const seen = new Set();
  const dupes = [];
  for (const name of names) {
    if (seen.has(name)) dupes.push(name);
    seen.add(name);
  }
  assert.deepEqual(dupes, [], 'duplicate registrations: ' + dupes.join(', '));
});
