// src/scripts/migrate-data.js
const db = require('../config/database');
const logger = require('../utils/logger');

async function migrateData() {
  try {
    logger.info('Starting data migration...');

    // Example migration: Add missing user stats
    const usersWithoutStats = await db.client.user.findMany({
      where: {
        userStats: null
      },
      select: { id: true }
    });

    for (const user of usersWithoutStats) {
      await db.client.userStats.create({
        data: { userId: user.id }
      });
    }

    logger.info(`Created user stats for ${usersWithoutStats.length} users`);

    // Example migration: Update event slugs
    const eventsWithoutSlugs = await db.client.event.findMany({
      where: { slug: null },
      select: { id: true, title: true }
    });

    for (const event of eventsWithoutSlugs) {
      const slug = event.title
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');

      let uniqueSlug = slug;
      let counter = 1;

      while (await db.client.event.findUnique({ where: { slug: uniqueSlug } })) {
        uniqueSlug = `${slug}-${counter}`;
        counter++;
      }

      await db.client.event.update({
        where: { id: event.id },
        data: { slug: uniqueSlug }
      });

      logger.info(`Added slug to event: ${event.title} -> ${uniqueSlug}`);
    }

    logger.info('Data migration completed successfully');
  } catch (error) {
    logger.error('Data migration failed:', error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  migrateData();
}

module.exports = migrateData;