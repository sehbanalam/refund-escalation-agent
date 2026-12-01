-- Seed realistic orders using dynamic timestamps relative to NOW()
-- so test scenarios never go stale over time.

INSERT INTO orders (
  order_id,
  customer_email,
  customer_name,
  items,
  total_amount,
  currency,
  status,
  delivered_at,
  created_at
)
VALUES
  -- 1. Clean auto-refund candidate: delivered 3 days ago, INR 1,299, apparel
  (
    'ORD-1001',
    'ananya.sharma@example.in',
    'Ananya Sharma',
    '[{"sku":"APR-101","name":"Cotton Oxford Shirt","category":"apparel","qty":1,"unit_price":1299}]'::jsonb,
    1299.00,
    'INR',
    'DELIVERED',
    NOW() - INTERVAL '3 days',
    NOW() - INTERVAL '7 days'
  ),

  -- 2. Return window expired: delivered 22 days ago (beyond 14-day standard window)
  (
    'ORD-1002',
    'rohan.verma@example.in',
    'Rohan Verma',
    '[{"sku":"APR-204","name":"Classic Denim Jacket","category":"apparel","qty":1,"unit_price":1850}]'::jsonb,
    1850.00,
    'INR',
    'DELIVERED',
    NOW() - INTERVAL '22 days',
    NOW() - INTERVAL '27 days'
  ),

  -- 3. High-value human approval path: delivered 2 days ago, INR 14,999 (> INR 2,500 auto-cap)
  (
    'ORD-1003',
    'meera.nair@example.in',
    'Meera Nair',
    '[{"sku":"ELC-509","name":"Wireless ANC Headphones","category":"electronics","qty":1,"unit_price":14999}]'::jsonb,
    14999.00,
    'INR',
    'DELIVERED',
    NOW() - INTERVAL '2 days',
    NOW() - INTERVAL '6 days'
  ),

  -- 4. Perishable / non-refundable policy test: delivered 5 days ago, INR 3,400
  (
    'ORD-1004',
    'kabir.mehta@example.in',
    'Kabir Mehta',
    '[{"sku":"PRH-012","name":"Artisanal Gift Hamper","category":"perishable","qty":1,"unit_price":3400}]'::jsonb,
    3400.00,
    'INR',
    'DELIVERED',
    NOW() - INTERVAL '5 days',
    NOW() - INTERVAL '8 days'
  )
ON CONFLICT (order_id) DO UPDATE SET
  customer_email = EXCLUDED.customer_email,
  customer_name = EXCLUDED.customer_name,
  items = EXCLUDED.items,
  total_amount = EXCLUDED.total_amount,
  currency = EXCLUDED.currency,
  status = EXCLUDED.status,
  delivered_at = EXCLUDED.delivered_at;