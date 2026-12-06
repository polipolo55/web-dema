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

// 1x1 transparent PNG used for every upload.
const PNG_1X1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
);

function imageForm(field, fields = {}) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append(field, new Blob([PNG_1X1], { type: 'image/png' }), 'smoke.png');
    return form;
}

// Logged-in client. Sends X-Forwarded-Proto like the Hostinger proxy, because the
// session cookie is `secure` in production.
function createAdminClient() {
    let cookie = '';
    return async function request(method, urlPath, { json, form } = {}) {
        const headers = { 'X-Forwarded-Proto': 'https' };
        if (cookie) headers.Cookie = cookie;
        let body;
        if (json !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(json);
        } else if (form) {
            body = form;
        }
        const res = await fetch(`${BASE_URL}${urlPath}`, { method, headers, body });
        const setCookies = res.headers.getSetCookie();
        if (setCookies.length > 0) cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
        const text = await res.text();
        let data = null;
        try {
            data = JSON.parse(text);
        } catch (_) {
            // Not JSON.
        }
        return { status: res.status, data, text, contentType: res.headers.get('content-type') || '' };
    };
}

function expectStatus(res, status, what) {
    if (res.status !== status) {
        throw new Error(`${what}: expected HTTP ${status}, got ${res.status} ${res.text.slice(0, 200)}`);
    }
    return res.data;
}

const adminSteps = [
    {
        name: 'admin login and session',
        run: async (api) => {
            expectStatus(await api('POST', '/admin/api/login', { json: { password: env.ADMIN_PASSWORD } }), 200, 'login');
            const session = expectStatus(await api('GET', '/admin/api/session'), 200, 'session');
            if (!session.authenticated) throw new Error('session is not authenticated after login');
        }
    },
    {
        name: 'create, edit and delete a concert',
        run: async (api) => {
            const tour = { date: '2099-01-01', city: 'Smoke City', venue: 'Smoke Venue' };
            const created = expectStatus(await api('POST', '/admin/api/tours', { json: tour }), 200, 'create');
            const listed = expectStatus(await api('GET', '/api/tours'), 200, 'public list');
            if (!listed.upcoming.some((t) => t.id === created.id)) throw new Error('new concert not listed publicly');
            expectStatus(await api('PUT', `/admin/api/tours/${created.id}`, { json: { ...tour, city: 'Smoke Town' } }), 200, 'edit');
            expectStatus(await api('DELETE', `/admin/api/tours/${created.id}`), 200, 'delete');
        }
    },
    {
        name: 'concert without a body is rejected as invalid',
        run: async (api) => {
            expectStatus(await api('POST', '/admin/api/tours'), 400, 'empty create');
        }
    },
    {
        name: 'save countdown',
        run: async (api) => {
            const countdown = {
                title: 'Smoke', description: '', releaseDate: '2099-01-01', enabled: false,
                completedTitle: '', completedDescription: ''
            };
            expectStatus(await api('POST', '/admin/api/countdown', { json: countdown }), 200, 'save');
        }
    },
    {
        name: 'band info round-trip',
        run: async (api) => {
            const info = expectStatus(await api('GET', '/api/band-info'), 200, 'read');
            expectStatus(await api('PUT', '/admin/api/band-info', { json: info }), 200, 'save');
        }
    },
    {
        name: 'song and release with cover upload',
        run: async (api) => {
            const { song } = expectStatus(await api('POST', '/admin/api/songs', { json: { title: 'Smoke Song' } }), 200, 'create song');
            const { release } = expectStatus(
                await api('POST', '/admin/api/releases', { json: { title: 'Smoke Release', type: 'single' } }),
                200,
                'create release'
            );
            expectStatus(await api('PUT', `/admin/api/releases/${release.id}/songs`, { json: { songIds: [song.id] } }), 200, 'link songs');
            const withCover = expectStatus(
                await api('POST', `/admin/api/releases/${release.id}/cover`, { form: imageForm('cover') }),
                200,
                'upload cover'
            );
            const cover = await api('GET', withCover.release.cover);
            expectStatus(cover, 200, 'serve cover');
            if (cover.contentType !== 'image/png') throw new Error(`cover served as "${cover.contentType}"`);
            expectStatus(await api('DELETE', `/admin/api/releases/${release.id}`), 200, 'delete release');
            expectStatus(await api('DELETE', `/admin/api/songs/${song.id}`), 200, 'delete song');
        }
    },
    {
        name: 'gallery upload, reorder and delete',
        run: async (api) => {
            expectStatus(await api('POST', '/admin/api/add-photo', { form: imageForm('media', { title: 'Smoke Photo' }) }), 200, 'upload');
            const { gallery } = expectStatus(await api('GET', '/api/gallery'), 200, 'public gallery');
            const photo = gallery.photos.find((p) => p.title === 'Smoke Photo');
            if (!photo) throw new Error('uploaded photo not listed publicly');
            expectStatus(await api('GET', `/api/gallery/file/${photo.filename}`), 200, 'serve photo');
            expectStatus(await api('POST', '/admin/api/reorder-photos', { json: { photoId: photo.id, targetIndex: 0 } }), 200, 'reorder');
            expectStatus(await api('POST', '/admin/api/delete-photo', { json: { photoId: photo.id } }), 200, 'delete');
        }
    },
    {
        name: 'blog post with image',
        run: async (api) => {
            const form = imageForm('image', { title: 'Smoke Post', author: 'Smoke', body: '**Hola**', published: 'true' });
            const { post } = expectStatus(await api('POST', '/admin/api/blog-posts', { form }), 201, 'create');
            expectStatus(await api('GET', `/api/blog-posts/${post.id}`), 200, 'public post');
            expectStatus(await api('DELETE', `/admin/api/blog-posts/${post.id}`), 200, 'delete');
        }
    },
    {
        name: 'database backup',
        run: async (api) => {
            expectStatus(await api('POST', '/admin/api/backup'), 200, 'backup');
        }
    },
    {
        name: 'window config round-trip',
        run: async (api) => {
            const windowConfig = expectStatus(await api('GET', '/api/window-config'), 200, 'read');
            expectStatus(await api('PUT', '/admin/api/window-config', { json: windowConfig }), 200, 'save');
        }
    },
    {
        name: 'admin logout',
        run: async (api) => {
            expectStatus(await api('POST', '/admin/api/logout'), 200, 'logout');
            const session = expectStatus(await api('GET', '/admin/api/session'), 200, 'session');
            if (session.authenticated) throw new Error('session still authenticated after logout');
        }
    }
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
        const api = createAdminClient();
        for (const step of adminSteps) {
            try {
                await step.run(api);
                console.log(`✅ ${step.name}`);
            } catch (error) {
                failed++;
                console.error(`❌ ${step.name}: ${error.message}`);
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
    console.log(`\nAll ${checks.length + adminSteps.length} smoke checks passed.`);
})();
