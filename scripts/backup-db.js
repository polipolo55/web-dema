const path = require('path');
const { createDb } = require('../src/db');

async function main() {
    console.log('🔄 Creating database backup...');

    const db = await createDb();

    try {
        const backupPath = await db.createBackup();
        console.log(`✅ Backup created: ${backupPath}`);

        // Also export as JSON for extra safety
        const tours = db.getTours();
        const countdown = db.getCountdown();

        const fs = require('fs').promises;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backupDir = path.dirname(backupPath);

        await fs.writeFile(
            path.join(backupDir, `tours-backup-${timestamp}.json`),
            JSON.stringify({ tours }, null, 2)
        );

        await fs.writeFile(
            path.join(backupDir, `countdown-backup-${timestamp}.json`),
            JSON.stringify({ release: countdown }, null, 2)
        );

        console.log(`✅ JSON backups also created in ${backupDir}`);

    } finally {
        db.close();
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
