import { Module } from '@nestjs/common';
import { DbModule } from '../db/db.module';
import { OrdersService } from './orders.service';

@Module({
  imports: [DbModule],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
