ALTER TABLE "order_items" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
-- Cocina cero clics: lo entregado queda recogido; lo que estaba en preparación o listo sigue en cocina
UPDATE "order_items" SET "status" = CASE "status" WHEN 'served' THEN 'picked_up' WHEN 'ready' THEN 'sent' WHEN 'preparing' THEN 'sent' ELSE "status" END;--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "status" SET DEFAULT 'draft'::text;--> statement-breakpoint
DROP TYPE "public"."item_status";--> statement-breakpoint
CREATE TYPE "public"."item_status" AS ENUM('draft', 'sent', 'picked_up', 'void', 'rejected_sold_out');--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "status" SET DEFAULT 'draft'::"public"."item_status";--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "status" SET DATA TYPE "public"."item_status" USING "status"::"public"."item_status";--> statement-breakpoint
ALTER TABLE "order_items" DROP COLUMN "preparing_at";--> statement-breakpoint
ALTER TABLE "order_items" DROP COLUMN "ready_at";--> statement-breakpoint
ALTER TABLE "order_items" DROP COLUMN "served_at";--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "notes";