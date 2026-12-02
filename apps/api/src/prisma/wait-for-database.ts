import { Logger } from '@nestjs/common';
import pg from 'pg';

/**
 * @prisma/orm-postgres keeps the error from its first connection attempt and rethrows it on every later
 * query, so an API started while Postgres is down fails every request until it is restarted.
 * Probe with a throwaway client first, so the ORM's first connect only happens once Postgres answers.
 */
export async function waitForDatabase(url = process.env['DATABASE_URL']) {
  if (!url) return;
  const logger = new Logger('Database');
  for (let attempt = 1; ; attempt++) {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      if (attempt > 1) logger.log('Database is reachable');
      return;
    } catch (error) {
      const delay = Math.min(attempt, 5) * 1_000;
      const { code, message } = error as NodeJS.ErrnoException;
      logger.warn(`Database is not reachable (${code ?? (message || 'unknown error')}). Retrying in ${delay / 1_000}s`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}
