-- Drizzle runs this migration in a transaction. For a reviewed manual baseline,
-- use psql --single-transaction --set ON_ERROR_STOP=1 --file <this file>.
-- Do not silently merge duplicate memberships or payments.
LOCK TABLE table_members, payments IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM table_members WHERE user_id IS NOT NULL GROUP BY table_id, user_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate memberships require reviewed reconciliation before migration';
  END IF;
  IF EXISTS (SELECT 1 FROM payments GROUP BY table_id, from_member_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate payments require reviewed reconciliation before migration';
  END IF;
END $$;
--> statement-breakpoint
CREATE TABLE "order_requests" (
	"table_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"payload_hash" text NOT NULL,
	"order_ids" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_requests_table_id_request_id_pk" PRIMARY KEY("table_id","request_id")
);
--> statement-breakpoint
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_table_from_unique" ON "payments" USING btree ("table_id","from_member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "table_members_table_user_unique" ON "table_members" USING btree ("table_id","user_id");
