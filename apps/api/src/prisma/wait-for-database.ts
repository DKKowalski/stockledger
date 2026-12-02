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
    // Bound both the connect and the probe query, so a server that accepts and then goes silent cannot stall startup.
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000, query_timeout: 5_000 });
    // A socket reset after connecting is emitted as an 'error' event; without a listener it would crash startup.
    client.on('error', () => undefined);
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
      // Don't wait for a graceful close: a half-dead socket may never acknowledge it.
      void client.end().catch(() => undefined);
    }
  }
}
