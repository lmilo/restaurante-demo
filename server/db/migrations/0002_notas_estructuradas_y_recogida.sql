CREATE TYPE "public"."quick_note_scope" AS ENUM('global', 'category', 'product');--> statement-breakpoint
CREATE TABLE "quick_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"text" text NOT NULL,
	"scope" "quick_note_scope" NOT NULL,
	"category_id" uuid,
	"product_id" uuid,
	"sort" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "quick_notes_tenant_id_uq" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "quick_notes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "has_allergy" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "allergy_note" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "picked_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "pickup_reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "quick_notes" ADD CONSTRAINT "quick_notes_tenant_id_category_id_categories_tenant_id_id_fk" FOREIGN KEY ("tenant_id","category_id") REFERENCES "public"."categories"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quick_notes" ADD CONSTRAINT "quick_notes_tenant_id_product_id_products_tenant_id_id_fk" FOREIGN KEY ("tenant_id","product_id") REFERENCES "public"."products"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quick_notes_tenant_scope_idx" ON "quick_notes" USING btree ("tenant_id","scope");--> statement-breakpoint
-- Aislamiento de la tabla nueva (mismo patrón de 0001)
ALTER TABLE quick_notes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE quick_notes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON quick_notes USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON quick_notes TO restaurante_app;
--> statement-breakpoint
-- Datos: la nota de la orden cambia de columna y lo entregado pasa a "recogido"
UPDATE orders SET note = notes WHERE notes IS NOT NULL;
--> statement-breakpoint
UPDATE order_items SET picked_up_at = coalesce(served_at, ready_at) WHERE status IN ('served', 'ready');
--> statement-breakpoint
-- El recordatorio de "sin recoger" recorre los tenants desde un proceso sin sesión: solo devuelve IDs
CREATE FUNCTION app_list_tenants() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT id FROM tenants $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_list_tenants() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_list_tenants() TO restaurante_app;
