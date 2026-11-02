-- A mano: los duplicados que ya existan se renombran ("nombre (2)") para que los índices únicos puedan crearse sin perder filas
UPDATE "categories" x SET "name" = x."name" || ' (' || d.rn || ')'
FROM (
  SELECT id, row_number() OVER (PARTITION BY tenant_id, lower(btrim("name")) ORDER BY id) AS rn
  FROM "categories" 
) d
WHERE x.id = d.id AND d.rn > 1;--> statement-breakpoint
UPDATE "products" x SET "name" = x."name" || ' (' || d.rn || ')'
FROM (
  SELECT id, row_number() OVER (PARTITION BY tenant_id, lower(btrim("name")) ORDER BY id) AS rn
  FROM "products" 
) d
WHERE x.id = d.id AND d.rn > 1;--> statement-breakpoint
UPDATE "stations" x SET "name" = x."name" || ' (' || d.rn || ')'
FROM (
  SELECT id, row_number() OVER (PARTITION BY tenant_id, lower(btrim("name")) ORDER BY id) AS rn
  FROM "stations" 
) d
WHERE x.id = d.id AND d.rn > 1;--> statement-breakpoint
UPDATE "tables" x SET "label" = x."label" || ' (' || d.rn || ')'
FROM (
  SELECT id, row_number() OVER (PARTITION BY tenant_id, lower(btrim("label")) ORDER BY id) AS rn
  FROM "tables" 
) d
WHERE x.id = d.id AND d.rn > 1;--> statement-breakpoint
UPDATE "users" x SET "name" = x."name" || ' (' || d.rn || ')'
FROM (
  SELECT id, row_number() OVER (PARTITION BY tenant_id, lower(btrim("name")) ORDER BY id) AS rn
  FROM "users" WHERE active
) d
WHERE x.id = d.id AND d.rn > 1;--> statement-breakpoint
ALTER TABLE "tables" DROP CONSTRAINT "tables_tenant_label_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "categories_tenant_name_uq" ON "categories" USING btree ("tenant_id",lower(btrim("name")));--> statement-breakpoint
CREATE UNIQUE INDEX "tables_tenant_label_uq" ON "tables" USING btree ("tenant_id",lower(btrim("label")));--> statement-breakpoint
CREATE UNIQUE INDEX "products_tenant_name_uq" ON "products" USING btree ("tenant_id",lower(btrim("name")));--> statement-breakpoint
CREATE UNIQUE INDEX "stations_tenant_name_uq" ON "stations" USING btree ("tenant_id",lower(btrim("name")));--> statement-breakpoint
CREATE UNIQUE INDEX "users_tenant_name_active_uq" ON "users" USING btree ("tenant_id",lower(btrim("name"))) WHERE "users"."active";