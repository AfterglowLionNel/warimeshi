CREATE TABLE "menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" uuid NOT NULL,
	"name" text NOT NULL,
	"unit_price" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "menu_readings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"table_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"payload_hash" text NOT NULL,
	"status" text NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "menu_requests" (
	"table_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"payload_hash" text NOT NULL,
	"item_ids" jsonb NOT NULL,
	CONSTRAINT "menu_requests_table_id_request_id_pk" PRIMARY KEY("table_id","request_id")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "menu_item_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "source_unit_price" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "source_quantity" integer;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "billing_settings" jsonb;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "billing_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "creation_request_id" uuid;--> statement-breakpoint
ALTER TABLE "tables" ADD COLUMN "creation_payload_hash" text;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_readings" ADD CONSTRAINT "menu_readings_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_readings" ADD CONSTRAINT "menu_readings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_requests" ADD CONSTRAINT "menu_requests_table_id_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_requests" ADD CONSTRAINT "menu_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tables_owner_creation_request_unique" ON "tables" USING btree ("owner_user_id","creation_request_id");--> statement-breakpoint
CREATE INDEX "menu_items_table_idx" ON "menu_items" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "menu_readings_user_created_idx" ON "menu_readings" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "menu_readings_table_created_idx" ON "menu_readings" USING btree ("table_id","created_at");
