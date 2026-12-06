const Database = require('better-sqlite3');
const fs = require('fs').promises;
const path = require('path');
const config = require('../config');
const { runSchema } = require('./schema');
const { runMigrations } = require('./migrate');
const tours = require('./tours');
const countdown = require('./countdown');
const gallery = require('./gallery');
const settings = require('./settings');
const releases = require('./releases');
const songs = require('./songs');
const blog = require('./blog');

/**
 * Create and initialize the database connection, run schema and migrations,
 * seed initial data, and return a facade used by the API and admin routes.
 */
async function createDb() {
    const dbPath = config.database.path;
    await fs.mkdir(path.dirname(dbPath), { recursive: true });
    if (config.uploads) {
        await fs.mkdir(config.uploads.galleryPath, { recursive: true });
        await fs.mkdir(config.uploads.tracksPath, { recursive: true });
        await fs.mkdir(config.uploads.coversPath, { recursive: true });
        await fs.mkdir(config.uploads.blogImagesPath, { recursive: true });
    }

    const db = new Database(dbPath);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');

    runSchema(db);
    runMigrations(db);
    seedInitialData(db);

    console.log('Database initialized successfully');

    function seedInitialData(database) {
        const bandInfoExists = database.prepare('SELECT value FROM settings WHERE key = ?').get('band_info_json');
        const windowConfigExists = database.prepare('SELECT value FROM settings WHERE key = ?').get('window_config_json');

        if (!bandInfoExists) {
            settings.saveBandInfoBase(database, settings.normalizeBandInfoBase({}));
        }
        if (!windowConfigExists) {
            settings.saveWindowConfig(database, settings.getDefaultWindowConfig());
        }
    }

    async function createBackup() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        // Kept next to the database so backups survive redeploys of the app folder.
        const backupDir = config.backup.path || path.join(path.dirname(dbPath), 'backups');
        const backupPath = path.join(backupDir, `band-backup-${timestamp}.db`);
        await fs.mkdir(backupDir, { recursive: true });
        await db.backup(backupPath);
        return backupPath;
    }

    return {
        db,
        dbPath,

        getTours: () => tours.getTours(db),
        addTour: (data) => tours.addTour(db, data),
        updateTour: (id, data) => tours.updateTour(db, id, data),
        deleteTour: (id) => tours.deleteTour(db, id),

        getCountdown: () => countdown.getCountdown(db),
        updateCountdown: (data) => countdown.updateCountdown(db, data),

        getGallery: () => gallery.getGallery(db),
        addPhoto: (data) => gallery.addPhoto(db, data),
        updatePhoto: (id, data) => gallery.updatePhoto(db, id, data),
        deletePhoto: (id) => gallery.deletePhoto(db, id),
        updateGallerySettings: (enabled) => gallery.updateGallerySettings(db, enabled),
        getNextGalleryOrder: () => gallery.getNextGalleryOrder(db),
        normalizeOrderValue: (order) => gallery.normalizeOrderValue(db, order),
        reorderPhotos: (ordered) => gallery.reorderPhotos(db, ordered),
        getPhotoByFilename: (filename) => gallery.getPhotoByFilename(db, filename),

        createBackup,

        getWindowConfig: () => settings.getWindowConfig(db),
        saveWindowConfig: (config) => settings.saveWindowConfig(db, config),
        getDefaultWindowConfig: settings.getDefaultWindowConfig,
        getMobileConfig: () => settings.getMobileConfig(db),
        saveMobileConfig: (config) => settings.saveMobileConfig(db, config),
        getDefaultMobileConfig: settings.getDefaultMobileConfig,
        getBandInfoBase: () => settings.getBandInfoBase(db),
        saveBandInfoBase: (data) => settings.saveBandInfoBase(db, data),

        getBandInfo() {
            const base = settings.getBandInfoBase(db);
            return {
                ...base,
                discography: { releases: releases.getReleases(db) }
            };
        },
        updateBandInfo(data) {
            const current = settings.getBandInfoBase(db);
            const merged = settings.mergeBandInfoBase(current, data || {});
            const base = settings.saveBandInfoBase(db, merged);
            return {
                ...base,
                discography: { releases: releases.getReleases(db) }
            };
        },

        getReleases: (options) => releases.getReleases(db, options),
        getReleaseById: (id) => releases.getReleaseById(db, id),
        addRelease: (data) => releases.addRelease(db, data),
        updateRelease: (id, data) => releases.updateRelease(db, id, data),
        setReleaseCover: (id, cover) => releases.setReleaseCover(db, id, cover),
        deleteRelease: (id) => releases.deleteRelease(db, id),
        setReleaseSongs: (releaseId, songIds) => releases.setReleaseSongs(db, releaseId, songIds),
        reorderRelease: (releaseId, targetIndex) => releases.reorderRelease(db, releaseId, targetIndex),

        getSongs: () => songs.getSongs(db),
        getSongById: (id) => songs.getSongById(db, id),
        getPlayerSongs: () => songs.getPlayerSongs(db),
        addSong: (data) => songs.addSong(db, data),
        updateSong: (id, data) => songs.updateSong(db, id, data),
        deleteSong: (id) => songs.deleteSong(db, id),
        setSongAudio: (id, data) => songs.setSongAudio(db, id, data),
        clearSongAudio: (id) => songs.clearSongAudio(db, id),
        reorderPlayerSong: (songId, targetIndex) => songs.reorderPlayerSong(db, songId, targetIndex),

        getBlogPosts: (options) => blog.getBlogPosts(db, options),
        getBlogPostById: (id, options) => blog.getBlogPostById(db, id, options),
        addBlogPost: (data) => blog.addBlogPost(db, data),
        updateBlogPost: (id, data) => blog.updateBlogPost(db, id, data),
        deleteBlogPost: (id) => blog.deleteBlogPost(db, id),

        close() {
            if (db) db.close();
        }
    };
}

module.exports = { createDb };
