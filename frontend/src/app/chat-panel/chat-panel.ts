import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { badgeClass, decisionLabel, formatTime } from '../format';
import { ChatMessage, SessionStatus } from '../models/escalation.models';

export interface ChatSendEvent {
  message: string;
  orderId?: string;
}

interface Bubble {
  role: ChatMessage['role'];
  content: string;
  time: string;
  tagLabel: string | null;
  tagClass: string;
}

const GREETING = 'Hi! I can help with refunds, returns and order issues. Tell me your Order ID and what went wrong.';

const STARTER_PROMPTS: readonly string[] = [
  'Hi, can you help me?',
  'My order ORD-1001 arrived damaged, I want a refund',
  "This is unacceptable! I demand a refund for ORD-1002 right now or I'm calling my lawyer",
];

@Component({
  selector: 'app-chat-panel',
  templateUrl: './chat-panel.html',
  styleUrl: './chat-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPanel {
  readonly messages = input.required<ChatMessage[]>();
  readonly status = input.required<SessionStatus | null>();
  readonly linkedOrderId = input.required<string | null>();
  readonly latestRefundAmount = input.required<number | null>();
  readonly isLoading = input.required<boolean>();
  readonly error = input.required<string | null>();
  readonly send = output<ChatSendEvent>();

  protected readonly greeting = GREETING;
  protected readonly starterPrompts = STARTER_PROMPTS;
  protected readonly draft = signal('');
  protected readonly orderDraft = signal('');
  protected readonly thread = viewChild<ElementRef<HTMLElement>>('thread');

  protected readonly statusBadge = computed(() => badgeClass(this.status() ?? 'OPEN'));
  protected readonly canSend = computed(() => !this.isLoading() && this.draft().trim().length > 0);

  protected readonly bubbles = computed<Bubble[]>(() => {
    const messages = this.messages();
    const lastAssistantIndex = messages.map((m) => m.role).lastIndexOf('assistant');

    return messages.map((message, index) => ({
      role: message.role,
      content: message.content,
      time: formatTime(message.timestamp),
      tagLabel: message.decisionTag
        ? decisionLabel(message.decisionTag, index === lastAssistantIndex ? this.latestRefundAmount() : null)
        : null,
      tagClass: message.decisionTag ? badgeClass(message.decisionTag) : '',
    }));
  });

  constructor() {
    afterRenderEffect(() => {
      this.messages();
      this.isLoading();
      const element = this.thread()?.nativeElement;
      if (element) {
        element.scrollTop = element.scrollHeight;
      }
    });
  }

  protected onDraftInput(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected onOrderInput(event: Event): void {
    this.orderDraft.set((event.target as HTMLInputElement).value);
  }

  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) {
      return;
    }
    event.preventDefault();
    this.submit();
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    if (!this.canSend()) {
      return;
    }

    const orderId = this.orderDraft().trim();
    this.send.emit({ message: this.draft().trim(), ...(orderId ? { orderId } : {}) });
    this.draft.set('');
    this.orderDraft.set('');
  }

  protected sendStarter(prompt: string): void {
    if (!this.isLoading()) {
      this.send.emit({ message: prompt });
    }
  }
}
