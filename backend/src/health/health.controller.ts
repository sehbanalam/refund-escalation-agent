import { Controller, Get } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  @Get()
  async check() {
    const result = await this.db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM orders',
    );
    return {
      status: 'ok',
      database: 'connected',
      seedOrdersCount: Number(result.rows[0]?.count ?? 0),
    };
  }
}
