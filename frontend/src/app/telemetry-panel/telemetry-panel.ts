import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  badgeClass,
  decisionLabel,
  formatDateTime,
  formatInr,
  formatLabel,
  formatSimilarity,
} from '../format';
import { AuditLogRow, ChatTurnResult, OrderRecord } from '../models/escalation.models';

type StepState = 'idle' | 'running' | 'done' | 'skipped';
type DbTab = 'orders' | 'logs';

interface PipelineStep {
  label: string;
  state: StepState;
  detail: string;
}

const STEP_LABELS: readonly string[] = [
  'Intent & Sentiment Classifier',
  'Order Lookup (Supabase)',
  'Policy RAG (pgvector)',
  'Decision & Action Executor',
];

@Component({
  selector: 'app-telemetry-panel',
  templateUrl: './telemetry-panel.html',
  styleUrl: './telemetry-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TelemetryPanel {
  readonly turn = input.required<ChatTurnResult | null>();
  readonly orders = input.required<OrderRecord[]>();
  readonly logs = input.required<AuditLogRow[]>();
  readonly isLoading = input.required<boolean>();
  readonly referenceError = input.required<string | null>();
  readonly attachOrder = output<string>();

  protected readonly activeTab = signal<DbTab>('orders');

  protected readonly formatInr = formatInr;
  protected readonly formatLabel = formatLabel;
  protected readonly formatDateTime = formatDateTime;
  protected readonly formatSimilarity = formatSimilarity;
  protected readonly badgeClass = badgeClass;

  protected readonly decisionText = computed(() => {
    const decision = this.turn()?.decision;
    return decision ? decisionLabel(decision.decision, decision.refundAmountInr) : '';
  });

  protected readonly steps = computed<PipelineStep[]>(() => {
    const turn = this.turn();

    if (this.isLoading()) {
      return STEP_LABELS.map((label) => ({ label, state: 'running', detail: 'Running…' }));
    }
    if (!turn) {
      return STEP_LABELS.map((label) => ({ label, state: 'idle', detail: 'Waiting for a message' }));
    }

    const { classification, order, retrievedPolicies, execution } = turn;
    return [
      {
        label: STEP_LABELS[0],
        state: 'done',
        detail: `${formatLabel(classification.intent)} · ${formatLabel(classification.sentiment)}`,
      },
      order
        ? { label: STEP_LABELS[1], state: 'done', detail: `${order.orderId} found` }
        : { label: STEP_LABELS[1], state: 'skipped', detail: 'No order matched' },
      retrievedPolicies.length > 0
        ? { label: STEP_LABELS[2], state: 'done', detail: `${retrievedPolicies.length} policy chunks` }
        : { label: STEP_LABELS[2], state: 'skipped', detail: 'No chunks above threshold' },
      execution.logId
        ? { label: STEP_LABELS[3], state: 'done', detail: 'Order updated · audit log written' }
        : { label: STEP_LABELS[3], state: 'skipped', detail: 'No database mutation' },
    ];
  });

  protected selectTab(tab: DbTab): void {
    this.activeTab.set(tab);
  }
}
