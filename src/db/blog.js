const MAX_BODY_LENGTH = 100000;

function normalizeText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.replace(/<[^>]*>?/gm, '').trim().slice(0, maxLength);
}

function normalizeBody(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/\0/g, '').trim().slice(0, MAX_BODY_LENGTH);
}

function normalizePublishedAt(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeBlogPost(input) {
    const incoming = input && typeof input === 'object' ? input : {};
    return {
        title: normalizeText(incoming.title, 200),
        author: normalizeText(incoming.author, 120),
        body: normalizeBody(incoming.body),
        image: normalizeText(incoming.image, 500),
        imageMime: normalizeText(incoming.imageMime, 100),
        published: incoming.published === true || incoming.published === 'true' || incoming.published === '1',
        publishedAt: normalizePublishedAt(incoming.publishedAt)
    };
}

function mapBlogPostRow(row) {
    if (!row) return null;
    return {
        id: row.id,
        title: row.title,
        author: row.author,
        body: row.body,
        image: row.image || '',
        imageMime: row.image_mime || '',
        published: Boolean(row.published),
        publishedAt: row.published_at || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function validatePost(post) {
    if (!post.title) throw new Error('El títol és obligatori');
    if (!post.author) throw new Error("L'autor és obligatori");
    if (!post.body) throw new Error('El contingut és obligatori');
}

function getBlogPosts(db, options = {}) {
    const where = options.includeDrafts
        ? ''
        : 'WHERE published = 1 AND published_at IS NOT NULL AND datetime(published_at) <= datetime(\'now\')';
    return db.prepare(`
        SELECT * FROM blog_posts
        ${where}
        ORDER BY datetime(COALESCE(published_at, created_at)) DESC, id DESC
    `).all().map(mapBlogPostRow);
}

function getBlogPostById(db, id, options = {}) {
    const where = options.includeDrafts
        ? 'id = ?'
        : 'id = ? AND published = 1 AND published_at IS NOT NULL AND datetime(published_at) <= datetime(\'now\')';
    return mapBlogPostRow(db.prepare(`SELECT * FROM blog_posts WHERE ${where}`).get(id));
}

function addBlogPost(db, input) {
    const post = normalizeBlogPost(input);
    validatePost(post);
    const publishedAt = post.published
        ? (post.publishedAt || new Date().toISOString())
        : null;
    const result = db.prepare(`
        INSERT INTO blog_posts (
            title, author, body, image, image_mime, published, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
        post.title, post.author, post.body, post.image, post.imageMime,
        post.published ? 1 : 0, publishedAt
    );
    return getBlogPostById(db, result.lastInsertRowid, { includeDrafts: true });
}

function updateBlogPost(db, id, input) {
    const existing = getBlogPostById(db, id, { includeDrafts: true });
    if (!existing) return null;
    const post = normalizeBlogPost({
        ...input,
        image: input.image === undefined ? existing.image : input.image,
        imageMime: input.imageMime === undefined ? existing.imageMime : input.imageMime
    });
    validatePost(post);
    let publishedAt = post.publishedAt || existing.publishedAt || null;
    if (post.published && !publishedAt) publishedAt = new Date().toISOString();
    db.prepare(`
        UPDATE blog_posts SET
            title = ?, author = ?, body = ?, image = ?, image_mime = ?,
            published = ?, published_at = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(
        post.title, post.author, post.body, post.image, post.imageMime,
        post.published ? 1 : 0, publishedAt, id
    );
    return getBlogPostById(db, id, { includeDrafts: true });
}

function deleteBlogPost(db, id) {
    const post = getBlogPostById(db, id, { includeDrafts: true });
    if (!post) return null;
    db.prepare('DELETE FROM blog_posts WHERE id = ?').run(id);
    return post;
}

module.exports = {
    MAX_BODY_LENGTH,
    normalizeBlogPost,
    getBlogPosts,
    getBlogPostById,
    addBlogPost,
    updateBlogPost,
    deleteBlogPost
};
