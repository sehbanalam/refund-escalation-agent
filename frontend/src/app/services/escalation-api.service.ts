import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AuditLogRow,
  ChatRequest,
  ChatSessionSnapshot,
  ChatTurnResult,
  EscalationEvaluationResult,
  EvaluateRequest,
  OrderRecord,
} from '../models/escalation.models';

@Injectable({ providedIn: 'root' })
export class EscalationApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  evaluate(payload: EvaluateRequest): Observable<EscalationEvaluationResult> {
    return this.http.post<EscalationEvaluationResult>(
      `${this.baseUrl}/escalation/evaluate`,
      payload,
    );
  }

  chat(payload: ChatRequest): Observable<ChatTurnResult> {
    return this.http.post<ChatTurnResult>(`${this.baseUrl}/escalation/chat`, payload);
  }

  getSession(sessionId: string): Observable<ChatSessionSnapshot> {
    return this.http.get<ChatSessionSnapshot>(`${this.baseUrl}/escalation/chat/${sessionId}`);
  }

  getOrders(): Observable<OrderRecord[]> {
    return this.http.get<OrderRecord[]>(`${this.baseUrl}/escalation/orders`);
  }

  getLogs(): Observable<AuditLogRow[]> {
    return this.http.get<AuditLogRow[]>(`${this.baseUrl}/escalation/logs`);
  }
}
