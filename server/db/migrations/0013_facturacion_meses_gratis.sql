ALTER TABLE "platform"."accounts" ADD COLUMN "free_months" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform"."accounts" ADD COLUMN "billing_starts_on" date;--> statement-breakpoint
ALTER TABLE "platform"."accounts" ADD CONSTRAINT "accounts_free_months_chk" CHECK ("platform"."accounts"."free_months" between 0 and 12);
--> statement-breakpoint
-- ============================================================================
-- A mano (F16: meses gratis y fecha de inicio del cobro). SQL que drizzle-kit no genera.
-- ============================================================================

-- Comal Azul (único fundador) tiene 3 meses gratis; el resto queda con el default de 2
UPDATE platform.accounts SET free_months = 3 WHERE kind = 'fundador';
--> statement-breakpoint
-- Bares ya activados antes de esta migración: billing_starts_on = primer día de corte en o después de
-- (fecha de alta de la cuenta en Bogotá + free_months meses). Alta de la cuenta es el mejor proxy de la
-- activación que hay hoy. «Activado» = tiene un admin activo. Las cuentas sin admin (pendientes) y las demo
-- se quedan en NULL. `users` tiene RLS FORCE: se fija el tenant de cada fila para leerla sin depender de
-- que el dueño de la migración tenga BYPASSRLS. No toca ningún cobro existente.
DO $$
DECLARE
  r record;
  target date;
  start_on date;
BEGIN
  FOR r IN
    SELECT tenant_id, free_months, cut_day, (created_at AT TIME ZONE 'America/Bogota')::date AS created_on
    FROM platform.accounts WHERE kind <> 'demo' AND billing_starts_on IS NULL
  LOOP
    PERFORM set_config('app.tenant_id', r.tenant_id::text, true);
    IF EXISTS (SELECT 1 FROM public.users u WHERE u.tenant_id = r.tenant_id AND u.active AND u.role = 'admin') THEN
      -- interval de meses: Postgres recorta al último día del mes destino (31 ene + 1 mes = 28 feb)
      target := (r.created_on + make_interval(months => r.free_months))::date;
      start_on := (date_trunc('month', target)::date + (r.cut_day - 1));
      IF start_on < target THEN
        start_on := (start_on + interval '1 month')::date;
      END IF;
      UPDATE platform.accounts SET billing_starts_on = start_on WHERE tenant_id = r.tenant_id;
    END IF;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
--> statement-breakpoint
-- La activación corre como restaurante_app, que no tiene USAGE sobre platform. Estas dos funciones son lo
-- único que ve de la cuenta: lee sus parámetros de cobro y fija billing_starts_on SOLO si sigue en NULL.
-- Siempre actúan sobre el tenant fijado en la sesión (app_current_tenant()), nunca sobre otro.
CREATE FUNCTION app_account_billing() RETURNS TABLE (free_months smallint, cut_day smallint, billing_starts_on date)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.free_months, a.cut_day, a.billing_starts_on
    FROM platform.accounts a WHERE a.tenant_id = app_current_tenant()
  $$;
--> statement-breakpoint
CREATE FUNCTION app_set_billing_start(p_start date) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE n int;
  BEGIN
    IF app_current_tenant() IS NULL THEN RETURN false; END IF;
    UPDATE platform.accounts SET billing_starts_on = p_start, updated_at = now()
    WHERE tenant_id = app_current_tenant() AND billing_starts_on IS NULL AND kind <> 'demo';
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n > 0;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_account_billing() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_set_billing_start(date) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_account_billing() TO restaurante_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_set_billing_start(date) TO restaurante_app;
--> statement-breakpoint
-- El overview del panel suma free_months y billing_starts_on (el tipo de retorno cambia: se recrea)
DROP FUNCTION platform_tenant_overview();
--> statement-breakpoint
CREATE FUNCTION platform_tenant_overview() RETURNS TABLE (
  id uuid, slug text, name text, status text, created_at timestamptz, modules jsonb,
  devices_active int, last_activity timestamptz, orders_7d int, has_admin boolean,
  activation_pending boolean, kind text, price_override int, billing_cycle text,
  second_site boolean, cut_day smallint, free_months smallint, billing_starts_on text
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT
      t.id, t.slug, t.name, t.status, t.created_at, t.modules,
      (SELECT count(*)::int FROM devices d
        WHERE d.tenant_id = t.id AND d.revoked_at IS NULL AND d.last_seen_at > now() - interval '14 days'),
      greatest(
        (SELECT max(d.last_seen_at) FROM devices d WHERE d.tenant_id = t.id),
        ev.at
      ),
      (SELECT count(*)::int FROM orders o WHERE o.tenant_id = t.id AND o.opened_at > now() - interval '7 days'),
      EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = t.id AND u.active AND u.role = 'admin'),
      EXISTS (SELECT 1 FROM tenant_activations a
        WHERE a.tenant_id = t.id AND a.used_at IS NULL AND a.revoked_at IS NULL AND a.expires_at > now()),
      ac.kind, ac.price_override, ac.billing_cycle, ac.second_site, ac.cut_day,
      ac.free_months, ac.billing_starts_on::text
    FROM tenants t
    LEFT JOIN platform.accounts ac ON ac.tenant_id = t.id
    LEFT JOIN LATERAL (
      SELECT e.at FROM order_events e WHERE e.tenant_id = t.id ORDER BY e.at DESC LIMIT 1
    ) ev ON true
    ORDER BY t.created_at
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_tenant_overview() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION platform_tenant_overview() TO restaurante_platform;
