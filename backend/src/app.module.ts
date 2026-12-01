import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { RagModule } from './rag/rag.module';
import { OrdersModule } from './orders/orders.module';
import { AgentsModule } from './agents/agents.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [DbModule, RagModule, OrdersModule, AgentsModule],
  controllers: [HealthController],
})
export class AppModule {}
