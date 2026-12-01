import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { OrderRecord } from '../orders/orders.service';
import { IntentClassification } from './intent-classifier.service';
import { ChatMessage } from './chat-session.model';
import { PolicyDecision } from './policy-escalation-agent.service';

export interface ExecutedActionSummary {
  logId: string | null;
  actionTaken: string;
  updatedOrderStatus: string | null;
  createdAt: string;
}

interface AuditLogInsertRow {
  log_id: string;
  created_at: Date | string;
}

// True when this session already executed the same terminal decision for the same order.
export function wasAlreadyExecuted(
  history: ChatMessage[],
  orderId: string | null,
  decision: PolicyDecision['decision'],
): boolean {
  return (
    orderId !== null &&
    history.some(
      (m) =>
        m.role === 'assistant' &&
        m.decisionTag === decision &&
        m.orderId === orderId,
    )
  );
}

@Injectable()
export class ActionExecutorService {
  constructor(private readonly db: DbService) {}

  private resolveTargetOrderStatus(decision: PolicyDecision): string {
    if (decision.escalate || decision.decision === 'escalate_to_human') {
      return 'ESCALATED';
    }
    switch (decision.decision) {
      case 'approve_refund':
        return 'REFUND_APPROVED';
      case 'partial_refund_or_exchange':
        return 'PARTIAL_REFUND_OFFERED';
      case 'deny_refund':
        return 'REFUND_DENIED';
      default:
        return 'ESCALATED';
    }
  }

  private describeAction(
    decision: PolicyDecision,
    order: OrderRecord | null,
    updatedOrderStatus: string | null,
  ): string {
    if (decision.escalate || decision.decision === 'escalate_to_human') {
      return order
        ? `Created human escalation ticket for ${order.orderId} and marked order ${updatedOrderStatus}`
        : 'Created human escalation ticket (no matching order record)';
    }

    if (decision.decision === 'approve_refund') {
      const amountLabel =
        decision.refundAmountInr != null
          ? `₹${decision.refundAmountInr}`
          : 'full amount';
      return order
        ? `Dispatched automated refund of ${amountLabel} for ${order.orderId} (${updatedOrderStatus})`
        : `Approved refund of ${amountLabel}`;
    }

    if (decision.decision === 'partial_refund_or_exchange') {
      return order
        ? `Issued partial refund / exchange offer for ${order.orderId} (${updatedOrderStatus})`
        : 'Issued partial refund / exchange offer';
    }

    return order
      ? `Closed request as denied per policy for ${order.orderId} (${updatedOrderStatus})`
      : 'Closed request as denied per policy';
  }

  async executeAndLog(params: {
    message: string;
    classification: IntentClassification;
    order: OrderRecord | null;
    decision: PolicyDecision;
    alreadyExecuted?: boolean;
  }): Promise<ExecutedActionSummary> {
    const { message, classification, order, decision } = params;

    if (decision.decision === 'needs_more_info') {
      return this.skipped('Awaiting customer details (no database mutation)');
    }
    if (params.alreadyExecuted) {
      return this.skipped(
        'Already executed earlier in this session (no duplicate mutation)',
      );
    }

    let updatedOrderStatus: string | null = null;

    if (order) {
      updatedOrderStatus = this.resolveTargetOrderStatus(decision);
      await this.db.query(
        `UPDATE orders
         SET status = $1
         WHERE UPPER(order_id) = UPPER($2)`,
        [updatedOrderStatus, order.orderId],
      );
    }

    const actionTaken = this.describeAction(
      decision,
      order,
      updatedOrderStatus,
    );

    const insertResult = await this.db.query<AuditLogInsertRow>(
      `INSERT INTO escalation_audit_logs (
         order_id,
         customer_message,
         intent,
         sentiment,
         urgency,
         decision,
         escalated,
         escalation_reason,
         refund_amount_inr,
         cited_policies,
         reasoning,
         customer_reply,
         action_taken
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13)
       RETURNING log_id, created_at`,
      [
        order?.orderId ?? classification.orderId ?? null,
        message,
        classification.intent,
        classification.sentiment,
        classification.urgency,
        decision.decision,
        decision.escalate,
        decision.escalationReason,
        decision.refundAmountInr,
        JSON.stringify(decision.citedPolicies),
        decision.reasoning,
        decision.customerReply,
        actionTaken,
      ],
    );

    const row = insertResult.rows[0];
    return {
      logId: row.log_id,
      actionTaken,
      updatedOrderStatus,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    };
  }

  private skipped(actionTaken: string): ExecutedActionSummary {
    return {
      logId: null,
      actionTaken,
      updatedOrderStatus: null,
      createdAt: new Date().toISOString(),
    };
  }

  async getRecentLogs(limit = 20) {
    const result = await this.db.query(
      `SELECT *
       FROM escalation_audit_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit],
    );
    return result.rows;
  }
}
