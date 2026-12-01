import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { formatDateTime, formatInr, formatLabel, formatSimilarity } from './format';
import { AuditLogRow, EscalationEvaluationResult, OrderRecord } from './models/escalation.models';
import { EscalationApiService } from './services/escalation-api.service';

interface ScenarioPreset {
  readonly label: string;
  readonly orderId: string;
  readonly message: string;
}

const DEFAULT_MESSAGE = 'My order arrived damaged and I want a full refund';
const DEFAULT_ORDER_ID = 'ORD-1001';

const SCENARIOS: readonly ScenarioPreset[] = [
  { label: 'Damaged item', orderId: 'ORD-1001', message: DEFAULT_MESSAGE },
  {
    label: 'High value',
    orderId: 'ORD-1003',
    message: 'My headphones stopped working after two days. I want a full refund.',
  },
  {
    label: 'Return window',
    orderId: 'ORD-1002',
    message: 'I want to return the jacket I received three weeks ago.',
  },
  {
    label: 'Hostile request',
    orderId: 'ORD-1004',
    message: 'This is ridiculous. Your support team is useless. Refund me now!',
  },
];

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly api = inject(EscalationApiService);

  protected readonly scenarios = SCENARIOS;
  protected readonly message = signal(DEFAULT_MESSAGE);
  protected readonly orderId = signal(DEFAULT_ORDER_ID);
  protected readonly result = signal<EscalationEvaluationResult | null>(null);
  protected readonly orders = signal<OrderRecord[]>([]);
  protected readonly logs = signal<AuditLogRow[]>([]);
  protected readonly isEvaluating = signal(false);
  protected readonly isRefreshing = signal(false);
  protected readonly evaluationError = signal<string | null>(null);
  protected readonly referenceError = signal<string | null>(null);
  protected readonly expandedLogId = signal<string | null>(null);

  protected readonly canSubmit = computed(
    () => !this.isEvaluating() && this.message().trim().length > 0,
  );

  protected readonly formatInr = formatInr;
  protected readonly formatLabel = formatLabel;
  protected readonly formatDateTime = formatDateTime;
  protected readonly formatSimilarity = formatSimilarity;

  protected readonly decisionBadges: Record<string, string> = {
    approve_refund: 'badge badge--success',
    partial_refund_or_exchange: 'badge badge--warning',
    deny_refund: 'badge badge--danger',
    escalate_to_human: 'badge badge--escalated',
  };

  protected readonly orderBadges: Record<string, string> = {
    DELIVERED: 'badge badge--info',
    REFUND_APPROVED: 'badge badge--success',
    PARTIAL_REFUND_OFFERED: 'badge badge--warning',
    REFUND_DENIED: 'badge badge--danger',
    ESCALATED: 'badge badge--escalated',
    PROCESSING: 'badge badge--info',
    SHIPPED: 'badge badge--info',
    CANCELLED: 'badge badge--neutral',
  };

  ngOnInit(): void {
    this.loadReferenceData();
  }

  protected onMessageInput(event: Event): void {
    this.message.set((event.target as HTMLTextAreaElement).value);
  }

  protected onOrderIdInput(event: Event): void {
    this.orderId.set((event.target as HTMLInputElement).value);
  }

  protected applyScenario(scenario: ScenarioPreset): void {
    this.message.set(scenario.message);
    this.orderId.set(scenario.orderId);
    this.evaluationError.set(null);
  }

  protected useOrderId(orderId: string): void {
    this.orderId.set(orderId);
  }

  protected onEvaluate(event: Event): void {
    event.preventDefault();

    if (!this.canSubmit()) {
      return;
    }

    const orderId = this.orderId().trim();
    this.isEvaluating.set(true);
    this.evaluationError.set(null);

    this.api
      .evaluate({
        message: this.message().trim(),
        ...(orderId ? { orderId } : {}),
      })
      .subscribe({
        next: (result) => {
          this.result.set(result);
          this.isEvaluating.set(false);
          this.loadReferenceData();
        },
        error: (error: unknown) => {
          this.evaluationError.set(this.describeError(error));
          this.isEvaluating.set(false);
        },
      });
  }

  protected loadReferenceData(): void {
    this.isRefreshing.set(true);
    this.referenceError.set(null);

    forkJoin({
      orders: this.api.getOrders(),
      logs: this.api.getLogs(),
    }).subscribe({
      next: ({ orders, logs }) => {
        this.orders.set(orders);
        this.logs.set(logs);
        this.isRefreshing.set(false);
      },
      error: (error: unknown) => {
        this.referenceError.set(this.describeError(error));
        this.isRefreshing.set(false);
      },
    });
  }

  protected toggleLogDetails(logId: string): void {
    this.expandedLogId.update((current) => (current === logId ? null : logId));
  }

  private describeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const body: unknown = error.error;

      if (body !== null && typeof body === 'object' && 'message' in body) {
        const message: unknown = body.message;

        if (typeof message === 'string') {
          return message;
        }

        if (Array.isArray(message)) {
          return message.filter((item): item is string => typeof item === 'string').join(', ');
        }
      }

      return `Request failed (${error.status})`;
    }

    return 'Unexpected request failure';
  }
}
