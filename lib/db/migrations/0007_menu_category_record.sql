ALTER TABLE "menu_items" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "payee_note" text;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "record_token" text;--> statement-breakpoint
ALTER TABLE "tables" ADD CONSTRAINT "tables_record_token_unique" UNIQUE("record_token");