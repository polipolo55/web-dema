#!/usr/bin/env node

/**
 * Runs `node --check` on every JavaScript file of the app (server and browser).
 *
 * Usage:
 *   npm run check
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const targets = ['server.js', 'src', 'scripts', 'public/js'];

function collect(target) {
    const full = path.join(root, target);
    if (!fs.existsSync(full)) return [];
    if (fs.statSync(full).isFile()) return full.endsWith('.js') ? [full] : [];
    return fs.readdirSync(full).flatMap((entry) => collect(path.join(target, entry)));
}

const files = targets.flatMap(collect);
const failures = [];

for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) {
        failures.push({ file: path.relative(root, file), error: result.stderr.trim() });
    }
}

if (failures.length > 0) {
    for (const { file, error } of failures) {
        console.error(`❌ ${file}\n${error}\n`);
    }
    console.error(`${failures.length} of ${files.length} files have syntax errors.`);
    process.exit(1);
}

console.log(`✅ ${files.length} files passed the syntax check.`);
