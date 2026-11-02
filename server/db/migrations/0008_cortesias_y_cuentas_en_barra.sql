ALTER TYPE "public"."order_channel" ADD VALUE 'barra';--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "comp_reason" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "comp_note" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "comp_by" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "comp_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "comp_value" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "tab_name" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_comp_by_users_tenant_id_id_fk" FOREIGN KEY ("tenant_id","comp_by") REFERENCES "public"."users"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_one_open_per_tab_uq" ON "orders" USING btree ("tenant_id",lower(btrim("tab_name"))) WHERE status = 'open' and tab_name is not null;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_comp_consistent" CHECK (("order_items"."comp_reason" is null and "order_items"."comp_note" is null and "order_items"."comp_by" is null and "order_items"."comp_at" is null and "order_items"."comp_value" is null)
        or ("order_items"."comp_reason" in ('promo', 'partido', 'casa', 'otro') and "order_items"."comp_by" is not null and "order_items"."comp_at" is not null
            and "order_items"."comp_value" >= 0 and "order_items"."line_total" = 0 and "order_items"."tax_amount" = 0
            and ("order_items"."comp_reason" <> 'otro' or char_length(btrim(coalesce("order_items"."comp_note", ''))) >= 3)));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_tab_name_only_barra" CHECK (("orders"."channel" in ('mesa', 'llevar', 'qr')) = ("orders"."tab_name" is null));