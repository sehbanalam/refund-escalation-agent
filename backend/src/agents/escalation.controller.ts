import {
  Body,
  Controller,
  Get,
  Post,
  BadRequestException,
} from '@nestjs/common';
import { PolicyEscalationAgentService } from './policy-escalation-agent.service';
import { ActionExecutorService } from './action-executor.service';
import { OrdersService } from '../orders/orders.service';

@Controller('escalation')
export class EscalationController {
  constructor(
    private readonly escalationAgent: PolicyEscalationAgentService,
    private readonly actionExecutor: ActionExecutorService,
    private readonly ordersService: OrdersService,
  ) {}

  @Post('evaluate')
  async evaluate(@Body() body: { message?: string; orderId?: string }) {
    if (
      !body?.message ||
      typeof body.message !== 'string' ||
      !body.message.trim()
    ) {
      throw new BadRequestException('message is required');
    }

    return this.escalationAgent.evaluate({
      message: body.message.trim(),
      orderId: body.orderId?.trim() || undefined,
    });
  }

  @Get('logs')
  async getLogs() {
    return this.actionExecutor.getRecentLogs(20);
  }

  @Get('orders')
  async getOrders() {
    return this.ordersService.listRecentOrders(20);
  }
}
