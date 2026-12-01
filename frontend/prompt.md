Here is a ready-to-use `ANGULAR_FRONTEND_SPEC.md` file you can drop into your repo and hand straight to your coding agent.

---

### `ANGULAR_FRONTEND_SPEC.md`

```markdown
# Angular Standalone Frontend Specification — Customer Support Escalation & Refund Policy Engine

## 1. Objective & Stack
Build a production-clean, standalone Angular application (`frontend/`) that interfaces with the existing NestJS + Fastify backend API to evaluate customer support refund/escalation requests, display order records and policy citations in INR (`₹`), and inspect persisted audit logs from Supabase PostgreSQL.

- **Framework:** Angular (standalone components, modern control flow `@if` / `@for`, signals)
- **HTTP Client:** `provideHttpClient()` + `HttpClient`
- **Styling:** Clean, responsive CSS (`app.css` or component stylesheets)
- **Target Backend Base URL:** `http://localhost:3000/api` (configurable via `src/environments/environment.ts` and `src/environments/environment.prod.ts`)

---

## 2. Backend API Contract

The backend is already running and exposes these endpoints under `/api`:

### A. `POST /api/escalation/evaluate`
Evaluates a customer support request through the intent classifier, order lookup, `pgvector` policy retriever, escalation decision agent, and action executor/audit logger.

- **Request Body:**
  ```json
  {
    "message": "My order arrived damaged and I want a full refund",
    "orderId": "ORD-1001"
  }

```

(`orderId` is optional; if omitted or empty, send `undefined` or omit the key.)

* **Response Body (`EscalationEvaluationResult`):**
```json
{
  "classification": {
    "intent": "damaged_or_wrong_item",
    "sentiment": "frustrated",
    "urgency": "high",
    "orderId": "ORD-1001",
    "summary": "Customer received a damaged order and is requesting a full refund."
  },
  "order": {
    "orderId": "ORD-1001",
    "customerId": null,
    "itemName": null,
    "category": null,
    "amountInr": 1299,
    "status": "REFUND_APPROVED",
    "orderedAt": "2026-11-23T07:02:53.744Z",
    "deliveredAt": "2026-11-27T07:02:53.744Z",
    "priorRefundsCount": 0
  },
  "retrievedPolicies": [
    {
      "docName": "damaged-and-wrong-items.md",
      "sectionTitle": "Verification and Resolution",
      "similarity": 0.727045124207001
    }
  ],
  "decision": {
    "decision": "approve_refund",
    "escalate": false,
    "escalationReason": null,
    "refundAmountInr": 1299,
    "citedPolicies": [
      "damaged-and-wrong-items.md — Verification and Resolution"
    ],
    "reasoning": "Order is delivered, amount is under ₹2,500 auto-approval threshold, and sentiment is frustrated.",
    "customerReply": "We sincerely apologize that your order arrived damaged..."
  },
  "execution": {
    "logId": "uuid-here",
    "actionTaken": "Dispatched automated refund of ₹1299 for ORD-1001 (REFUND_APPROVED)",
    "updatedOrderStatus": "REFUND_APPROVED",
    "createdAt": "2026-12-01T04:00:00.000Z"
  }
}

```



### B. `GET /api/escalation/orders`

Returns recent order records (`OrderRecord[]`) from the backend.

### C. `GET /api/escalation/logs`

Returns recent persisted rows (`AuditLogRow[]`) from `escalation_audit_logs`, ordered newest first:

```ts
export interface AuditLogRow {
  log_id: string;
  order_id: string | null;
  customer_message: string;
  intent: string;
  sentiment: string;
  urgency: string;
  decision: string;
  escalated: boolean;
  escalation_reason: string | null;
  refund_amount_inr: string | number | null;
  cited_policies: string[];
  reasoning: string;
  customer_reply: string;
  action_taken: string;
  created_at: string;
}

```

---

## 3. Required Workspace & File Structure

Create the Angular workspace inside `frontend/` (if not already scaffolded, use `npx @angular/cli@latest new frontend --standalone --style=css --ssr=false`):

```text
frontend/
├── src/
│   ├── environments/
│   │   ├── environment.ts
│   │   └── environment.prod.ts
│   ├── app/
│   │   ├── services/
│   │   │   └── escalation-api.service.ts
│   │   ├── app.config.ts
│   │   ├── app.ts
│   │   ├── app.html
│   │   └── app.css
│   └── main.ts

```

---

## 4. Core UI & Functional Requirements

1. **Environment Configuration:**
* `src/environments/environment.ts` sets `apiBaseUrl: 'http://localhost:3000/api'`.
* `src/environments/environment.prod.ts` sets `production: true` and a configurable production `apiBaseUrl`.


2. **API Service (`EscalationApiService`):**
* Strongly type all request/response interfaces (`IntentClassification`, `OrderRecord`, `RetrievedPolicySummary`, `PolicyDecision`, `ExecutedActionSummary`, `EscalationEvaluationResult`, `AuditLogRow`).
* Expose `evaluate(payload)`, `getOrders()`, and `getLogs()`.


3. **Support Ticket Simulator:**
* Input field for optional `Order ID` (default prefill can be `'ORD-1001'`).
* Textarea for `Customer Message` (default prefill: `'My order arrived damaged and I want a full refund'`).
* Quick scenario preset buttons (optional nice-to-have): e.g., damaged low-value order, high-value/escalated request, or hostile/policy-edge case so demos take one click.
* Submit button (`Evaluate Policy & Escalation`) disabled while loading, showing a clear loading indicator and error alert if the request fails.
* After a successful evaluation, update the decision view and refresh `orders` and `logs` so updated order statuses and new audit entries appear immediately.


4. **Orders Panel:**
* Displays `orderId`, formatted INR amount (`₹...` when `amountInr != null`, else `'—'`), `status` badge, and a `Use ID` button that populates the `Order ID` input.
* Includes a manual `Refresh Orders & Logs` action.


5. **Decision & Policy Traceability Panel:**
* Displays decision badge (`approve_refund`, `partial_refund_or_exchange`, `deny_refund`, `escalate_to_human`) visually distinct for approvals vs. escalations.
* Displays `intent`, `sentiment`, `urgency`, and `refundAmountInr` in INR (`₹`).
* Displays `reasoning`, `customerReply`, `actionTaken` (from `execution`), `citedPolicies`, and `retrievedPolicies` (with similarity percentage).


6. **Audit Logs Table:**
* Displays recent rows from `GET /api/escalation/logs` (`order_id`, `intent`, `decision`, `action_taken`, and optionally `created_at` or `refund_amount_inr`).



---

## 5. Verification Checklist

* Ensure `provideHttpClient()` is registered in `src/app/app.config.ts`.
* Ensure zero TypeScript or template compilation errors (`ng build`).
* Verify CORS works against `http://localhost:3000/api` (`app.enableCors()` is already enabled on the NestJS backend).
* Test clicking **Use ID** on an order, running an evaluation, confirming the order status badge updates, and confirming a new row appears in **Recent Audit Logs**.

```

Save that as `ANGULAR_FRONTEND_SPEC.md` in your project root and pass it to your coding agent. Once it builds the UI, let me know if you want to add any specific features or walk through deployment on Render and Vercel.

```
