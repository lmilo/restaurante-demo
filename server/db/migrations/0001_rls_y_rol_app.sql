-- Aislamiento multi-tenant con RLS (docs/investigacion/03 §3.1).
-- Corre con el rol dueño. La app se conecta como restaurante_app, que no es
-- dueño ni tiene BYPASSRLS: para ese rol las políticas aplican siempre.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'restaurante_app') THEN
    -- En local lo crea docker/postgres-init.sql con LOGIN; aquí solo se garantiza que exista
    CREATE ROLE restaurante_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO restaurante_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO restaurante_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO restaurante_app;
--> statement-breakpoint
-- nullif: sin tenant fijado, current_setting devuelve '' y la política no deja ver nada
CREATE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_current_tenant() TO restaurante_app;
--> statement-breakpoint
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON tenants USING (id = app_current_tenant()) WITH CHECK (id = app_current_tenant());
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'counters', 'locations', 'users', 'floors', 'tables', 'stations', 'categories',
    'products', 'modifier_groups', 'modifiers', 'product_modifier_groups', 'orders',
    'order_items', 'order_item_modifiers', 'order_events', 'cash_sessions',
    'cash_movements', 'payments', 'payment_allocations', 'fiscal_documents',
    'idempotency_keys'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())',
      t
    );
  END LOOP;
END $$;
--> statement-breakpoint
-- Resolución previa al login y al QR público: aún no hay tenant fijado.
-- SECURITY DEFINER corre como el dueño, que debe ser superusuario o tener
-- BYPASSRLS (en Docker lo es; en Neon el rol dueño pertenece a neon_superuser).
-- Solo devuelven IDs, nunca filas completas.
CREATE FUNCTION app_resolve_tenant(p_slug text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT id FROM tenants WHERE slug = p_slug $$;
--> statement-breakpoint
CREATE FUNCTION app_resolve_qr(p_token text) RETURNS TABLE (tenant_id uuid, table_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT tenant_id, id FROM tables WHERE qr_token = p_token AND active $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_resolve_tenant(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_resolve_qr(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_resolve_tenant(text) TO restaurante_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_resolve_qr(text) TO restaurante_app;
