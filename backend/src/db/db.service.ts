import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is missing');
    }

    this.pool = new Pool({
      connectionString,
      // Keep pool small for Supabase free-tier connection limits
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: {
        rejectUnauthorized: false,
      },
    });

    this.pool.on('error', (err) => {
      this.logger.error('Unexpected Postgres pool error', err.stack);
    });
  }

  async onModuleInit(): Promise<void> {
    const res = await this.pool.query<{ now: string }>('SELECT NOW() AS now');
    this.logger.log(`Connected to Supabase Postgres at ${res.rows[0]?.now}`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
    this.logger.log('Closed Postgres connection pool');
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  /**
   * Executes multiple SQL statements inside a single ACID transaction.
   * Automatically rolls back if any step throws an error.
   */
  async withTransaction<T>(
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
