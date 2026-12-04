#!/usr/bin/env node
// SessionStart hook: inject a behavior contract when the session model matches a rule
// in config.default.json (merged with an optional user override in the plugin data dir).
// Any mismatch, missing file, or error exits 0 silently so session startup never blocks.
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(process.env.CLAUDE_PLUGIN_ROOT || path.resolve(__dirname, '..'));
const dataDir = process.env.CLAUDE_PLUGIN_DATA || root;

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
  });
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

// User config wins over defaults. Rules replace wholesale when present; contracts merge
// key by key so a user can add a contract without repeating the built-in ones.
function loadConfig() {
  const base = readJson(path.join(root, 'config.default.json'));
  const userPath = path.join(dataDir, 'config.json');
  if (!fs.existsSync(userPath)) return base;

  const user = readJson(userPath);
  return {
    ...base,
    ...user,
    rules: Array.isArray(user.rules) ? user.rules : base.rules,
    contracts: { ...(base.contracts || {}), ...(user.contracts || {}) },
  };
}

function matches(rule, model) {
  if (typeof rule !== 'object' || rule === null || typeof rule.model !== 'string') return false;
  try {
    return new RegExp(rule.model, 'i').test(model);
  } catch {
    return false; // invalid regex never matches
  }
}

// Diagnostic trail for verification: append one line per injection. Never throws,
// never writes to stdout, so a logging failure cannot corrupt the hook response.
function logInjection(entry) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(
      path.join(dataDir, 'inject.log'),
      JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n'
    );
  } catch {
    // ignore
  }
}

// The config-level hook and this plugin can both be registered against the same
// script during a migration. Injecting the same contract twice in one session
// wastes context and can double the reminder, so skip a repeat for the same
// session and contract. Unreadable history means "not seen"; injecting twice is
// safer than injecting never.
function alreadyInjected(sessionId, contract) {
  if (!sessionId) return false;
  try {
    const log = fs.readFileSync(path.join(dataDir, 'inject.log'), 'utf8');
    return log
      .split('\n')
      .filter(Boolean)
      .some((line) => {
        try {
          const row = JSON.parse(line);
          return row.session_id === sessionId && row.contract === contract;
        } catch {
          return false;
        }
      });
  } catch {
    return false;
  }
}

async function main() {
  const input = JSON.parse((await readStdin()) || '{}');
  const config = loadConfig();
  if (config.enabled === false) return;

  const model = typeof input.model === 'string' ? input.model : '';
  if (!model) return;

  const rule = (config.rules || []).find((candidate) => matches(candidate, model));
  if (!rule) return;

  const name = typeof rule.contract === 'string' ? rule.contract : '';
  if (!name) return;

  const relPath = (config.contracts || {})[name];
  if (typeof relPath !== 'string') return;

  const contractPath = path.resolve(root, relPath);
  if (!contractPath.startsWith(root + path.sep) || !fs.existsSync(contractPath)) return;

  const text = fs.readFileSync(contractPath, 'utf8').trim();
  if (!text) return;

  const sessionId = typeof input.session_id === 'string' ? input.session_id : '';
  if (alreadyInjected(sessionId, name)) return;

  logInjection({ session_id: sessionId, model, rule, contract: name, bytes: text.length });

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: text,
      },
    })
  );
}

// 只设退出码、不调用 process.exit：stdout 指向管道时写入是异步的，
// 立即退出可能在 JSON 尚未 flush 时截断输出。
process.exitCode = 0;
main().catch(() => {});
