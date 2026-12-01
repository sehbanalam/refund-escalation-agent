import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

export interface OrderItemSummary {
  sku?: string;
  name?: string;
  category?: string;
  qty?: number;
}

export interface OrderRecord {
  orderId: string;
  customerId: string | null;
  itemName: string | null;
  category: string | null;
  amountInr: number | null;
  status: string;
  orderedAt: string | null;
  deliveredAt: string | null;
  priorRefundsCount: number;
}

interface OrderRow {
  order_id: string;
  customer_id?: string | null;
  customer_email?: string | null;
  customer_name?: string | null;
  items?: OrderItemSummary[] | string | null;
  item_name?: string | null;
  category?: string | null;
  total_amount?: number | string | null;
  currency?: string | null;
  status: string;
  created_at?: Date | string | null;
  delivered_at?: Date | string | null;
  prior_refunds_count?: number | string | null;
}

@Injectable()
export class OrdersService {
  constructor(private readonly db: DbService) {}

  private toIsoOrNull(value: Date | string | null | undefined): string | null {
    if (value == null) return null;
    return value instanceof Date ? value.toISOString() : String(value);
  }

  private parseItems(
    rawItems: OrderItemSummary[] | string | null | undefined,
  ): OrderItemSummary[] {
    if (!rawItems) return [];
    if (Array.isArray(rawItems)) return rawItems;
    if (typeof rawItems === 'string') {
      try {
        const parsed: unknown = JSON.parse(rawItems);
        return Array.isArray(parsed) ? (parsed as OrderItemSummary[]) : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private mapRow(row: OrderRow): OrderRecord {
    const items = this.parseItems(row.items);
    const firstItem = items[0];

    return {
      orderId: row.order_id,
      customerId: row.customer_id ?? row.customer_email ?? null,
      itemName: firstItem?.name ?? row.item_name ?? null,
      category: firstItem?.category ?? row.category ?? null,
      amountInr:
        row.total_amount != null && !Number.isNaN(Number(row.total_amount))
          ? Number(row.total_amount)
          : null,
      status: row.status,
      orderedAt: this.toIsoOrNull(row.created_at),
      deliveredAt: this.toIsoOrNull(row.delivered_at),
      priorRefundsCount: Number(row.prior_refunds_count ?? 0),
    };
  }

  async findByOrderId(orderId: string): Promise<OrderRecord | null> {
    const normalized = orderId.trim().toUpperCase();
    const result = await this.db.query<OrderRow>(
      `SELECT *
       FROM orders
       WHERE UPPER(order_id) = $1
       LIMIT 1`,
      [normalized],
    );

    if (result.rows.length === 0) {
      return null;
    }
    return this.mapRow(result.rows[0]);
  }

  async listRecentOrders(limit = 10): Promise<OrderRecord[]> {
    const result = await this.db.query<OrderRow>(
      `SELECT *
       FROM orders
       ORDER BY created_at DESC NULLS LAST, order_id ASC
       LIMIT $1`,
      [limit],
    );
    return result.rows.map((row) => this.mapRow(row));
  }
}
