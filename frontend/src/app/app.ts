import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ChatPanel, ChatSendEvent } from './chat-panel/chat-panel';
import { describeError } from './http-error';
import { badgeClass } from './format';
import {
  AuditLogRow,
  ChatMessage,
  ChatTurnResult,
  OrderRecord,
  SessionStatus,
} from './models/escalation.models';
import { EscalationApiService } from './services/escalation-api.service';
import { TelemetryPanel } from './telemetry-panel/telemetry-panel';

const SESSION_STORAGE_KEY = 'refund-agent-session-id';
const SHORT_SESSION_ID_LENGTH = 8;

function readStoredSessionId(): string | null {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredSessionId(sessionId: string | null): void {
  try {
    if (sessionId) {
      localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable (private mode); the chat still works for this page load.
  }
}

@Component({
  selector: 'app-root',
  imports: [TelemetryPanel, ChatPanel],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements OnInit {
  private readonly api = inject(EscalationApiService);

  protected readonly sessionId = signal<string | null>(null);
  protected readonly sessionStatus = signal<SessionStatus | null>(null);
  protected readonly linkedOrderId = signal<string | null>(null);
  protected readonly messages = signal<ChatMessage[]>([]);
  protected readonly turn = signal<ChatTurnResult | null>(null);
  protected readonly orders = signal<OrderRecord[]>([]);
  protected readonly logs = signal<AuditLogRow[]>([]);
  protected readonly isSending = signal(false);
  protected readonly isRefreshing = signal(false);
  protected readonly chatError = signal<string | null>(null);
  protected readonly referenceError = signal<string | null>(null);

  protected readonly shortSessionId = computed(() => this.sessionId()?.slice(0, SHORT_SESSION_ID_LENGTH) ?? null);
  protected readonly statusBadge = computed(() => badgeClass(this.sessionStatus() ?? 'OPEN'));

  ngOnInit(): void {
    this.loadReferenceData();
    this.restoreSession();
  }

  protected onSend(event: ChatSendEvent): void {
    if (this.isSending()) {
      return;
    }

    this.chatError.set(null);
    this.messages.update((current) => [
      ...current,
      { role: 'user', content: event.message, timestamp: new Date().toISOString() },
    ]);
    this.isSending.set(true);

    const sessionId = this.sessionId();
    this.api
      .chat({
        message: event.message,
        ...(sessionId ? { sessionId } : {}),
        ...(event.orderId ? { orderId: event.orderId } : {}),
      })
      .subscribe({
        next: (turn) => {
          this.sessionId.set(turn.sessionId);
          writeStoredSessionId(turn.sessionId);
          this.sessionStatus.set(turn.sessionStatus);
          this.messages.set(turn.messages);
          this.turn.set(turn);
          if (turn.order) {
            this.linkedOrderId.set(turn.order.orderId);
          }
          this.isSending.set(false);
          this.loadReferenceData();
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 404) {
            this.clearSession();
          }
          this.chatError.set(describeError(error));
          this.isSending.set(false);
        },
      });
  }

  protected onAttachOrder(orderId: string): void {
    this.onSend({ message: `My order ID is ${orderId}`, orderId });
  }

  protected newChat(): void {
    this.clearSession();
    this.messages.set([]);
    this.turn.set(null);
    this.chatError.set(null);
  }

  protected loadReferenceData(): void {
    this.isRefreshing.set(true);
    this.referenceError.set(null);

    forkJoin({ orders: this.api.getOrders(), logs: this.api.getLogs() }).subscribe({
      next: ({ orders, logs }) => {
        this.orders.set(orders);
        this.logs.set(logs);
        this.isRefreshing.set(false);
      },
      error: (error: unknown) => {
        this.referenceError.set(describeError(error));
        this.isRefreshing.set(false);
      },
    });
  }

  private restoreSession(): void {
    const storedSessionId = readStoredSessionId();
    if (!storedSessionId) {
      return;
    }

    this.api.getSession(storedSessionId).subscribe({
      next: (session) => {
        this.sessionId.set(session.sessionId);
        this.sessionStatus.set(session.sessionStatus);
        this.linkedOrderId.set(session.orderId);
        this.messages.set(session.messages);
      },
      error: () => writeStoredSessionId(null),
    });
  }

  private clearSession(): void {
    this.sessionId.set(null);
    this.sessionStatus.set(null);
    this.linkedOrderId.set(null);
    writeStoredSessionId(null);
  }
}
