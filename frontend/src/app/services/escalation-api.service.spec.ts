import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { TEST_AUDIT_LOG, TEST_EVALUATION, TEST_ORDER } from '../testing/fixtures';
import { EscalationApiService } from './escalation-api.service';

describe('EscalationApiService', () => {
  let service: EscalationApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(EscalationApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('posts an evaluation payload and returns the decision result', () => {
    let received: typeof TEST_EVALUATION | null = null;

    service
      .evaluate({ message: 'Refund please', orderId: 'ORD-1001' })
      .subscribe((result) => (received = result));

    const request = httpMock.expectOne(`${environment.apiBaseUrl}/escalation/evaluate`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      message: 'Refund please',
      orderId: 'ORD-1001',
    });
    request.flush(TEST_EVALUATION);

    expect(received).toEqual(TEST_EVALUATION);
  });

  it('omits the orderId key when it is empty', () => {
    service.evaluate({ message: 'Refund please' }).subscribe();

    const request = httpMock.expectOne(`${environment.apiBaseUrl}/escalation/evaluate`);
    expect(request.request.body).toEqual({ message: 'Refund please' });
    request.flush(TEST_EVALUATION);
  });

  it('loads recent orders and audit logs', () => {
    let orders: unknown;
    let logs: unknown;

    service.getOrders().subscribe((result) => (orders = result));
    service.getLogs().subscribe((result) => (logs = result));

    httpMock.expectOne(`${environment.apiBaseUrl}/escalation/orders`).flush([TEST_ORDER]);
    httpMock.expectOne(`${environment.apiBaseUrl}/escalation/logs`).flush([TEST_AUDIT_LOG]);

    expect(orders).toEqual([TEST_ORDER]);
    expect(logs).toEqual([TEST_AUDIT_LOG]);
  });
});
