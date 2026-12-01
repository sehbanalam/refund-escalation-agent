import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  BadRequestException,
} from '@nestjs/common';
import { z } from 'zod';
import { PolicyEscalationAgentService } from './policy-escalation-agent.service';
import { ActionExecutorService } from './action-executor.service';
import { ChatService } from './chat.service';
import { OrdersService } from '../orders/orders.service';

const MAX_MESSAGE_LENGTH = 2000;

const ChatRequestSchema = z.object({
  sessionId: z.uuid().optional(),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  orderId: z.string().trim().max(50).optional(),
});

@Controller('escalation')
export class EscalationController {
  constructor(
    private readonly escalationAgent: PolicyEscalationAgentService,
    private readonly actionExecutor: ActionExecutorService,
    private readonly ordersService: OrdersService,
    private readonly chatService: ChatService,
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

  @Post('chat')
  async chat(@Body() body: unknown) {
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues.map((issue) => issue.message),
      );
    }

    return this.chatService.handleMessage({
      sessionId: parsed.data.sessionId,
      message: parsed.data.message,
      orderId: parsed.data.orderId || undefined,
    });
  }

  @Get('chat/:sessionId')
  async getChatSession(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.chatService.getSession(sessionId);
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
