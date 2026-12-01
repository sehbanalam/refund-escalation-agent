import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../environments/environment';
import { App } from './app';
import { TEST_AUDIT_LOG, TEST_EVALUATION, TEST_ORDER } from './testing/fixtures';

describe('App', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function flushReferenceData(): void {
    httpMock.expectOne(`${environment.apiBaseUrl}/escalation/orders`).flush([TEST_ORDER]);
    httpMock.expectOne(`${environment.apiBaseUrl}/escalation/logs`).flush([TEST_AUDIT_LOG]);
  }

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    flushReferenceData();

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders the console title and prefilled ticket defaults', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    flushReferenceData();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Refund & Escalation Console');
    expect(compiled.querySelector<HTMLTextAreaElement>('#message')?.value).toContain('damaged');
    expect(compiled.querySelector<HTMLInputElement>('#order-id')?.value).toBe('ORD-1001');
  });

  it('populates the order id from an order row', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    flushReferenceData();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const useIdButton = Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Use ID',
    );
    useIdButton?.click();
    fixture.detectChanges();

    expect(compiled.querySelector<HTMLInputElement>('#order-id')?.value).toBe(TEST_ORDER.orderId);
  });

  it('evaluates a ticket, refreshes data, and shows the decision', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    flushReferenceData();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    compiled
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    const evaluateRequest = httpMock.expectOne(`${environment.apiBaseUrl}/escalation/evaluate`);
    expect(evaluateRequest.request.body).toEqual({
      message: 'My order arrived damaged and I want a full refund',
      orderId: 'ORD-1001',
    });
    evaluateRequest.flush(TEST_EVALUATION);

    httpMock
      .expectOne(`${environment.apiBaseUrl}/escalation/orders`)
      .flush([{ ...TEST_ORDER, status: 'REFUND_APPROVED' }]);
    httpMock.expectOne(`${environment.apiBaseUrl}/escalation/logs`).flush([TEST_AUDIT_LOG]);
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Approve refund');
    expect(compiled.textContent).toContain('₹1,299');
    expect(compiled.textContent).toContain('Refund approved');
    expect(compiled.textContent).toContain('72.7%');
  });
});
