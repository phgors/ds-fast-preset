#!/usr/bin/env node
// Aggregate metrics from the durable model_usage table instead of rotated rollout files.
// Usage: node collect-db.js <sessionId> [label]
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB = path.join(os.homedir(), '.zcode', 'cli', 'db', 'db.sqlite');

const sessionId = process.argv[2];
const label = process.argv[3] || sessionId;
if (!sessionId) {
  console.error('usage: node collect-db.js <sessionId> [label]');
  process.exit(2);
}

const TMP = path.join(os.tmpdir(), `zcode-dbprobe-${process.pid}.sqlite`);

// Copy first: the live database is in WAL mode and may be locked or mid-write.
fs.copyFileSync(DB, TMP);
try {
  fs.copyFileSync(`${DB}-wal`, `${TMP}-wal`);
} catch {
  // no WAL sidecar
}

const db = new DatabaseSync(TMP, { readOnly: true });

const row = db
  .prepare(
    `select
       count(*) as requests,
       sum(coalesce(reasoning_tokens,0)) as reasoning,
       sum(coalesce(output_tokens,0)) as output,
       sum(coalesce(input_tokens,0)) as input,
       sum(coalesce(duration_ms,0)) as duration,
       sum(coalesce(tool_call_count,0)) as tools,
       min(provider_id) as provider,
       min(model_id) as model,
       min(agent) as agent
     from model_usage
     where session_id = ?`
  )
  .get(sessionId);

db.close();
fs.rmSync(TMP, { force: true });
fs.rmSync(`${TMP}-wal`, { force: true });
fs.rmSync(`${TMP}-shm`, { force: true });

if (!row || !row.requests) {
  console.log(JSON.stringify({ label, sessionId, found: false }, null, 2));
  process.exit(0);
}

const output = Number(row.output);
const reasoning = Number(row.reasoning);

console.log(
  JSON.stringify(
    {
      label,
      sessionId,
      found: true,
      model: `${row.provider}/${row.model}`,
      agent: row.agent,
      requests: Number(row.requests),
      tools: Number(row.tools),
      inputTokens: Number(row.input),
      outputTokens: output,
      reasoningTokens: reasoning,
      // Share of generated tokens that were reasoning; the closest proxy for
      // "thinking instead of doing" available across both protocols.
      reasoningShare: output + reasoning > 0 ? +(reasoning / (output + reasoning)).toFixed(3) : null,
      durationMs: Number(row.duration),
    },
    null,
    2
  )
);
