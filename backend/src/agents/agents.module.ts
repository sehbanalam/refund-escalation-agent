import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { RagModule } from '../rag/rag.module';
import { IntentClassifierService } from './intent-classifier.service';
import { PolicyEscalationAgentService } from './policy-escalation-agent.service';
import { ActionExecutorService } from './action-executor.service';
import { EscalationController } from './escalation.controller';
import { ChatService } from './chat.service';
import { ChatSessionsService } from './chat-sessions.service';

@Module({
  imports: [OrdersModule, RagModule],
  controllers: [EscalationController],
  providers: [
    IntentClassifierService,
    PolicyEscalationAgentService,
    ActionExecutorService,
    ChatSessionsService,
    ChatService,
  ],
  exports: [
    IntentClassifierService,
    PolicyEscalationAgentService,
    ActionExecutorService,
  ],
})
export class AgentsModule {}
