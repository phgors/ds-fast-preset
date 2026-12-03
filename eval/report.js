#!/usr/bin/env node
// Summarize results.jsonl into per-group statistics.
// Usage: node report.js [--all]
'use strict';

const fs = require('fs');
const path = require('path');

const allRows = fs
  .readFileSync(path.join(__dirname, 'results.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

// Records marked invalid had their run directories deleted mid-run by an
// unrelated cleanup, so their numbers measure recovery, not the contract.
// Excluded by default; --all includes them.
const rows = process.argv.includes('--all') ? allRows : allRows.filter((r) => !r.invalid);
const excluded = allRows.length - rows.length;

const groups = [...new Set(rows.map((r) => r.group))].sort();

function stat(values) {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / n);
  return { mean, sd, min: Math.min(...values), max: Math.max(...values), n };
}

const METRICS = [
  { key: 'requests', name: '请求数', div: 1, digits: 1 },
  { key: 'tools', name: '工具调用', div: 1, digits: 1 },
  { key: 'inputTokens', name: '输入token', div: 1, digits: 0 },
  { key: 'outputTokens', name: '输出token', div: 1, digits: 0 },
  { key: 'durationMs', name: '耗时(s)', div: 1000, digits: 1 },
];

const columns = groups.map((g) => ({
  group: g,
  rows: rows.filter((r) => r.group === g),
}));

const header = ['指标'.padEnd(12), ...columns.map((c) => `${c.group}(n=${c.rows.length})`.padEnd(26))];
console.log(header.join(''));

for (const metric of METRICS) {
  const cells = [metric.name.padEnd(12)];
  for (const column of columns) {
    const values = column.rows.map((r) => r[metric.key] ?? 0).map((v) => v / metric.div);
    const s = stat(values);
    cells.push(
      `${s.mean.toFixed(metric.digits)}±${s.sd.toFixed(metric.digits)} [${s.min.toFixed(
        metric.digits
      )}-${s.max.toFixed(metric.digits)}]`.padEnd(26)
    );
  }
  console.log(cells.join(''));
}

console.log('');
for (const column of columns) {
  const contracts = [...new Set(column.rows.map((r) => r.contract))].join(',');
  const efforts = [...new Set(column.rows.map((r) => r.effort))].join(',');
  console.log(`${column.group}: contract=${contracts} effort=${efforts}`);
}

if (excluded > 0) {
  console.log('');
  console.log(`已排除 ${excluded} 条标记为 invalid 的记录（实验目录在运行途中被删除）。`);
  console.log('用 --all 查看包含它们的完整统计。');
}
