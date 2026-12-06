const express = require('express');
const path = require('path');
const config = require('./src/config');
const { createDb } = require('./src/db');
const { rateLimit, cookieSessionMiddleware, errorMiddleware } = require('./src/middleware');

const app = express();
app.set('trust proxy', config.server.trustProxy);

const PORT = config.server.port;
const STATIC_ROOT = path.join(__dirname, config.server.staticRoot);

// Initialize database
let db;

const ADMIN_PASSWORD = config.auth.adminPassword;
if (!ADMIN_PASSWORD) {
    console.warn('⚠️  WARNING: ADMIN_PASSWORD environment variable not set. Admin write actions will be blocked.');
}

// Security headers
app.use((req, res, next) => {
    const cspDirectives = [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "connect-src 'self'",
        "font-src 'self' data:",
        "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'"
    ].join('; ');

    res.setHeader('Content-Security-Policy', cspDirectives);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
});

// Middleware
app.use(express.json({ limit: config.server.jsonBodyLimit }));
// Express 5 leaves req.body undefined when there is no JSON body; handlers expect an object.
app.use((req, res, next) => {
    if (req.body === undefined) req.body = {};
    next();
});
app.use(cookieSessionMiddleware);

const noStoreCacheValue = 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0';
app.use(express.static(STATIC_ROOT, {
    setHeaders: (res, filePath) => {
        const lower = String(filePath || '').toLowerCase();
        if (lower.endsWith('.html') || lower.endsWith('.js') || lower.endsWith('.css')) {
            res.setHeader('Cache-Control', noStoreCacheValue);
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            res.setHeader('Surrogate-Control', 'no-store');
        }
    }
}));
app.use(rateLimit);

// Prevent stale API data behind browser/proxy caches
app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', noStoreCacheValue);
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    next();
});

// Admin Interface Route
app.get('/admin', (req, res) => {
    res.sendFile(path.join(STATIC_ROOT, 'admin.html'));
});

// Graceful shutdown
const shutdown = () => {
    console.log('Shutting down server...');
    if (db) db.close();
    process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function startServer() {
    try {
        db = await createDb();

        // Mount routes that require DB
        app.use('/api', require('./src/routes/api')(db));
        app.use('/admin/api', require('./src/routes/adminApi')(db));

        app.use(errorMiddleware);

        app.listen(PORT, () => {
            console.log(`🎸 Demà website running on http://localhost:${PORT}`);
            console.log(`🔧 Admin panel: http://localhost:${PORT}/admin`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer();
