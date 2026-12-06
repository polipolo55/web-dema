#!/usr/bin/env node

/**
 * Starts the server in production mode against a throwaway data directory and
 * checks that the public site, the API and the admin login respond as expected.
 *
 * Usage:
 *   npm run smoke
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.SMOKE_PORT || 3197);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const STARTUP_TIMEOUT_MS = 20000;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dema-smoke-'));

const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(PORT),
    TRUST_PROXY: '1',
    ADMIN_PASSWORD: 'smoke-test-password',
    ADMIN_SESSION_SECRET: 'smoke-test-session-secret',
    DATABASE_PATH: path.join(dataDir, 'band.db'),
    GALLERY_PATH: path.join(dataDir, 'gallery'),
    TRACKS_PATH: path.join(dataDir, 'tracks'),
    COVERS_PATH: path.join(dataDir, 'covers'),
    BLOG_IMAGES_PATH: path.join(dataDir, 'blog')
};

const checks = [
    { name: 'home page', path: '/', status: 200, contains: '<html', header: 'content-security-policy' },
    { name: 'admin page', path: '/admin', status: 200 },
    { name: 'health', path: '/api/health', status: 200, contains: '"db":"ok"' },
    { name: 'band info', path: '/api/band-info', status: 200 },
    { name: 'tours', path: '/api/tours', status: 200 },
    { name: 'releases', path: '/api/releases', status: 200 },
    { name: 'gallery', path: '/api/gallery', status: 200 },
    { name: 'blog posts', path: '/api/blog-posts', status: 200 },
    { name: 'window config', path: '/api/window-config', status: 200 },
    {
        name: 'admin login rejects a wrong password',
        path: '/admin/api/login',
        method: 'POST',
        body: { password: 'wrong-password' },
        status: 401
    },
    { name: 'admin API requires login', path: '/admin/api/tours', status: 401 }
];

const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env,
    stdio: ['ignore', 'pipe', 'pipe']
});

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk; });
server.stderr.on('data', (chunk) => { serverOutput += chunk; });

async function cleanup() {
    if (server.exitCode === null) {
        const exited = new Promise((resolve) => server.once('exit', resolve));
        server.kill();
        await exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

async function waitForServer() {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (server.exitCode !== null) {
            throw new Error(`Server exited with code ${server.exitCode} during startup.`);
        }
        try {
            const res = await fetch(`${BASE_URL}/api/health`);
            if (res.ok) return;
        } catch (_) {
            // Not listening yet.
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Server did not become healthy within ${STARTUP_TIMEOUT_MS} ms.`);
}

async function runCheck(check) {
    const res = await fetch(`${BASE_URL}${check.path}`, {
        method: check.method || 'GET',
        headers: check.body ? { 'Content-Type': 'application/json' } : undefined,
        body: check.body ? JSON.stringify(check.body) : undefined
    });
    const text = await res.text();
    if (res.status !== check.status) {
        return `expected HTTP ${check.status}, got ${res.status}`;
    }
    if (check.contains && !text.includes(check.contains)) {
        return `response does not contain ${JSON.stringify(check.contains)}`;
    }
    if (check.header && !res.headers.has(check.header)) {
        return `missing ${check.header} header`;
    }
    return null;
}

(async () => {
    let failed = 0;
    try {
        await waitForServer();
        for (const check of checks) {
            const error = await runCheck(check);
            if (error) {
                failed++;
                console.error(`❌ ${check.name} (${check.path}): ${error}`);
            } else {
                console.log(`✅ ${check.name}`);
            }
        }
    } catch (error) {
        failed++;
        console.error(`❌ ${error.message}`);
        console.error(serverOutput);
    } finally {
        await cleanup();
    }

    if (failed > 0) {
        console.error(`\n${failed} smoke check(s) failed.`);
        process.exit(1);
    }
    console.log(`\nAll ${checks.length} smoke checks passed.`);
})();
