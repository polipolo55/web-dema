const express = require('express');
const path = require('path');
const fs = require('fs').promises;
const config = require('../config');
const { renderMarkdown } = require('../lib/markdown');

const router = express.Router();

module.exports = (db) => {
    router.get('/health', (req, res) => {
        try {
            db.getTours();
            res.json({ ok: true, db: 'ok' });
        } catch (err) {
            res.status(503).json({ ok: false, db: 'error' });
        }
    });

    router.get('/tours', async (req, res, next) => {
        try {
            const tours = db.getTours();
            const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
            const isIso = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
            const upcoming = tours
                .filter(t => !isIso(t.date) || t.date >= today)
                .sort((a, b) => {
                    if (!isIso(a.date) && !isIso(b.date)) return 0;
                    if (!isIso(a.date)) return 1;
                    if (!isIso(b.date)) return -1;
                    return a.date.localeCompare(b.date);
                });
            const past = tours
                .filter(t => isIso(t.date) && t.date < today)
                .sort((a, b) => b.date.localeCompare(a.date));
            res.json({ upcoming, past });
        } catch (error) {
            next(error);
        }
    });

    router.get('/countdown', async (req, res, next) => {
        try {
            const countdown = db.getCountdown();
            res.json({ release: countdown });
        } catch (error) {
            next(error);
        }
    });

    router.get('/band-info', async (req, res, next) => {
        try {
            res.json(db.getBandInfo());
        } catch (error) {
            next(error);
        }
    });

    router.get('/releases', async (req, res, next) => {
        try {
            res.json({ releases: db.getReleases() });
        } catch (error) {
            next(error);
        }
    });

    router.get('/blog-posts', (req, res, next) => {
        try {
            const posts = db.getBlogPosts().map((post) => ({
                id: post.id,
                title: post.title,
                author: post.author,
                image: post.image,
                publishedAt: post.publishedAt
            }));
            res.json({ posts });
        } catch (error) {
            next(error);
        }
    });

    router.get('/blog-posts/:id', (req, res, next) => {
        try {
            const id = Number.parseInt(req.params.id, 10);
            if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador invàlid' });
            const post = db.getBlogPostById(id);
            if (!post) return res.status(404).json({ error: 'Entrada no trobada' });
            res.json({
                post: {
                    id: post.id,
                    title: post.title,
                    author: post.author,
                    image: post.image,
                    publishedAt: post.publishedAt,
                    bodyHtml: renderMarkdown(post.body)
                }
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/blog-images/:filename', async (req, res, next) => {
        try {
            const filename = req.params.filename;
            if (!filename || !/^[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|gif)$/i.test(filename)) {
                return res.status(400).json({ error: 'Nom de fitxer invàlid' });
            }
            const filePath = path.join(config.uploads.blogImagesPath, filename);
            await fs.access(filePath);
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.sendFile(path.resolve(filePath));
        } catch (error) {
            if (error.code === 'ENOENT') return res.status(404).json({ error: 'No trobat' });
            next(error);
        }
    });

    router.get('/window-config', async (req, res, next) => {
        try {
            res.json(db.getWindowConfig());
        } catch (error) {
            next(error);
        }
    });

    router.get('/mobile-config', async (req, res, next) => {
        try {
            res.json(db.getMobileConfig());
        } catch (error) {
            next(error);
        }
    });

    router.get('/gallery', async (req, res, next) => {
        try {
            res.json(db.getGallery());
        } catch (error) {
            next(error);
        }
    });

    router.get('/gallery/file/:filename', async (req, res, next) => {
        try {
            const filename = req.params.filename;
            if (!filename || filename.includes('..') || filename.includes('/')) {
                return res.status(400).json({ error: 'Invalid filename' });
            }
            const photo = db.getPhotoByFilename(filename);
            if (!photo) return res.status(404).json({ error: 'Not found' });
            const galleryPath = config.uploads?.galleryPath || path.join(process.cwd(), 'public', 'assets', 'gallery');
            const filePath = path.join(galleryPath, filename);
            await fs.access(filePath);
            res.setHeader('Content-Type', photo.mime_type || 'application/octet-stream');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            const { createReadStream } = require('fs');
            createReadStream(filePath).pipe(res);
        } catch (err) {
            if (err.code === 'ENOENT') return res.status(404).json({ error: 'Not found' });
            next(err);
        }
    });

    router.get('/tracks', async (req, res, next) => {
        try {
            const list = db.getPlayerSongs();
            const baseUrl = '/api/tracks/file';
            const tracks = list.map((s) => ({
                id: s.id,
                src: `${baseUrl}/${s.id}`,
                name: s.title,
                filename: s.audioFilename
            }));
            res.json({ tracks });
        } catch (error) {
            next(error);
        }
    });

    router.get('/tracks/file/:id', async (req, res, next) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!Number.isFinite(id)) return res.status(400).json({ error: 'Identificador invàlid' });
            const song = db.getSongById(id);
            if (!song || !song.audioFilename) return res.status(404).json({ error: 'No trobat' });
            const tracksPath = config.uploads?.tracksPath || path.join(process.cwd(), 'public', 'assets', 'audio', 'tracks');
            const filePath = path.join(tracksPath, song.audioFilename);
            await fs.access(filePath);
            res.setHeader('Content-Type', song.audioMime || 'audio/mpeg');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            const { createReadStream } = require('fs');
            createReadStream(filePath).pipe(res);
        } catch (err) {
            if (err.code === 'ENOENT') return res.status(404).json({ error: 'No trobat' });
            next(err);
        }
    });

    router.get('/covers/:filename', async (req, res, next) => {
        try {
            const filename = req.params.filename;
            if (!filename || !/^[A-Za-z0-9._-]+$/.test(filename) || filename.includes('..')) {
                return res.status(400).json({ error: 'Nom de fitxer invàlid' });
            }
            const coversPath = config.uploads?.coversPath || path.join(process.cwd(), 'public', 'assets', 'covers');
            const filePath = path.join(coversPath, filename);
            await fs.access(filePath);
            res.type(path.extname(filename) || 'application/octet-stream');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            const { createReadStream } = require('fs');
            createReadStream(filePath).pipe(res);
        } catch (err) {
            if (err.code === 'ENOENT') return res.status(404).json({ error: 'No trobat' });
            next(err);
        }
    });

    return router;
};
