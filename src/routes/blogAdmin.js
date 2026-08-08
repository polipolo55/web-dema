const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const multer = require('multer');
const { randomUUID } = require('crypto');
const config = require('../config');
const { requireAuth } = require('../middleware');
const { renderMarkdown } = require('../lib/markdown');

const ALLOWED_IMAGES = new Map([
    ['.jpg', new Set(['image/jpeg'])],
    ['.jpeg', new Set(['image/jpeg'])],
    ['.png', new Set(['image/png'])],
    ['.webp', new Set(['image/webp'])],
    ['.gif', new Set(['image/gif'])]
]);

function ensureBlogImagesDir() {
    const dir = config.uploads.blogImagesPath;
    require('fs').mkdirSync(dir, { recursive: true });
    return dir;
}

const storage = multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, ensureBlogImagesDir()),
    filename: (_req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        callback(null, `${randomUUID()}${extension}`);
    }
});

const uploadImage = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        const allowedMimeTypes = ALLOWED_IMAGES.get(extension);
        if (!allowedMimeTypes || !allowedMimeTypes.has(file.mimetype)) {
            return callback(new Error('La imatge ha de ser JPEG, PNG, WebP o GIF'));
        }
        callback(null, true);
    }
}).single('image');

function parsePostFields(body, image) {
    return {
        title: body.title,
        author: body.author,
        body: body.body,
        published: body.published,
        publishedAt: body.publishedAt,
        ...(image ? {
            image: `/api/blog-images/${image.filename}`,
            imageMime: image.mimetype
        } : {})
    };
}

function hasReplacementCharacter(value) {
    return typeof value === 'string' && value.includes('�');
}

async function deleteImageFile(imageUrl) {
    const prefix = '/api/blog-images/';
    if (!imageUrl || !imageUrl.startsWith(prefix)) return;
    const filename = imageUrl.slice(prefix.length);
    if (!/^[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|gif)$/i.test(filename)) return;
    try {
        await fs.unlink(path.join(config.uploads.blogImagesPath, filename));
    } catch (error) {
        if (error.code !== 'ENOENT') {
            console.warn("No s'ha pogut eliminar la imatge del blog:", error.message);
        }
    }
}

function handleUpload(req, res, next) {
    uploadImage(req, res, (error) => {
        if (!error) return next();
        const status = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        const message = status === 413
            ? 'La imatge supera el límit de 10 MB'
            : (error.message || 'No s’ha pogut pujar la imatge');
        return res.status(status).json({ error: message });
    });
}

module.exports = (db) => {
    const router = express.Router();
    router.use(requireAuth);

    router.get('/blog-posts', (_req, res, next) => {
        try {
            res.json({ posts: db.getBlogPosts({ includeDrafts: true }) });
        } catch (error) {
            next(error);
        }
    });

    router.post('/blog-posts/preview', express.json(), (req, res) => {
        const body = typeof req.body?.body === 'string' ? req.body.body : '';
        res.json({ bodyHtml: renderMarkdown(body.slice(0, 100000)) });
    });

    router.post('/blog-posts', handleUpload, async (req, res, next) => {
        try {
            if ([req.body.title, req.body.author, req.body.body].some(hasReplacementCharacter)) {
                await deleteImageFile(req.file ? `/api/blog-images/${req.file.filename}` : '');
                return res.status(400).json({ error: 'Codificació de text invàlida. Desa amb UTF-8.' });
            }
            const post = db.addBlogPost(parsePostFields(req.body, req.file));
            res.status(201).json({ success: true, post });
        } catch (error) {
            await deleteImageFile(req.file ? `/api/blog-images/${req.file.filename}` : '');
            if (/obligatori|invàlid/.test(error.message)) {
                return res.status(400).json({ error: error.message });
            }
            next(error);
        }
    });

    router.put('/blog-posts/:id', handleUpload, async (req, res, next) => {
        const id = Number.parseInt(req.params.id, 10);
        if (!Number.isInteger(id)) {
            await deleteImageFile(req.file ? `/api/blog-images/${req.file.filename}` : '');
            return res.status(400).json({ error: 'Identificador invàlid' });
        }
        const existing = db.getBlogPostById(id, { includeDrafts: true });
        if (!existing) {
            await deleteImageFile(req.file ? `/api/blog-images/${req.file.filename}` : '');
            return res.status(404).json({ error: 'Entrada no trobada' });
        }
        try {
            if ([req.body.title, req.body.author, req.body.body].some(hasReplacementCharacter)) {
                await deleteImageFile(req.file ? `/api/blog-images/${req.file.filename}` : '');
                return res.status(400).json({ error: 'Codificació de text invàlida. Desa amb UTF-8.' });
            }
            const fields = parsePostFields(req.body, req.file);
            if (!req.file && req.body.removeImage === 'true') {
                fields.image = '';
                fields.imageMime = '';
            }
            const post = db.updateBlogPost(id, fields);
            if (req.file || req.body.removeImage === 'true') {
                await deleteImageFile(existing.image);
            }
            res.json({ success: true, post });
        } catch (error) {
            await deleteImageFile(req.file ? `/api/blog-images/${req.file.filename}` : '');
            if (/obligatori|invàlid/.test(error.message)) {
                return res.status(400).json({ error: error.message });
            }
            next(error);
        }
    });

    router.delete('/blog-posts/:id', async (req, res, next) => {
        try {
            const id = Number.parseInt(req.params.id, 10);
            if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador invàlid' });
            const post = db.deleteBlogPost(id);
            if (!post) return res.status(404).json({ error: 'Entrada no trobada' });
            await deleteImageFile(post.image);
            res.json({ success: true });
        } catch (error) {
            next(error);
        }
    });

    return router;
};
