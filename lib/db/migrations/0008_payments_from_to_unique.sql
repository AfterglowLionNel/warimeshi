DROP INDEX "payments_table_from_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "payments_table_from_to_unique" ON "payments" USING btree ("table_id","from_member_id","to_member_id");