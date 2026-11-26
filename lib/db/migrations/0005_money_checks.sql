-- Some databases already have these two checks. Replacing them in a single
-- migration transaction leaves every database with the same validated definitions.
LOCK TABLE table_members, orders, payments IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM orders o JOIN table_members m ON m.id = o.member_id WHERE o.table_id <> m.table_id)
     OR EXISTS (SELECT 1 FROM payments p JOIN table_members f ON f.id = p.from_member_id
                JOIN table_members t ON t.id = p.to_member_id WHERE p.table_id <> f.table_id OR p.table_id <> t.table_id) THEN
    RAISE EXCEPTION 'Cross-table references require reviewed reconciliation before migration';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_money_valid", ADD CONSTRAINT "orders_money_valid" CHECK ("orders"."unit_price" >= 0 AND "orders"."quantity" BETWEEN 1 AND 10000 AND "orders"."line_total" BETWEEN 0 AND 100000000 AND "orders"."line_total"::bigint = "orders"."unit_price"::bigint * "orders"."quantity"::bigint);--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT IF EXISTS "payments_amount_valid", ADD CONSTRAINT "payments_amount_valid" CHECK ("payments"."amount" >= 0 AND "payments"."from_member_id" <> "payments"."to_member_id");