CREATE SCHEMA "platform";
--> statement-breakpoint
CREATE TABLE "platform"."accounts" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"kind" text DEFAULT 'pago' NOT NULL,
	"price_override" integer,
	"billing_cycle" text DEFAULT 'monthly' NOT NULL,
	"second_site" boolean DEFAULT false NOT NULL,
	"installation_fee" integer,
	"installation_paid_at" date,
	"cut_day" smallint DEFAULT 5 NOT NULL,
	"contact_name" text,
	"contact_phone" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_kind_chk" CHECK ("platform"."accounts"."kind" in ('pago', 'fundador', 'demo')),
	CONSTRAINT "accounts_price_override_chk" CHECK ("platform"."accounts"."price_override" >= 0),
	CONSTRAINT "accounts_billing_cycle_chk" CHECK ("platform"."accounts"."billing_cycle" in ('monthly', 'annual')),
	CONSTRAINT "accounts_cut_day_chk" CHECK ("platform"."accounts"."cut_day" between 1 and 28)
);
--> statement-breakpoint
CREATE TABLE "platform"."audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "platform"."audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	"tenant_id" uuid,
	"action" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform"."charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"amount_expected" integer NOT NULL,
	"amount_paid" integer,
	"paid_at" date,
	"method" text,
	"reference" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "charges_tenant_period_uq" UNIQUE("tenant_id","period_start"),
	CONSTRAINT "charges_expected_chk" CHECK ("platform"."charges"."amount_expected" >= 0),
	CONSTRAINT "charges_paid_chk" CHECK ("platform"."charges"."amount_paid" >= 0),
	CONSTRAINT "charges_method_chk" CHECK ("platform"."charges"."method" in ('breb', 'transferencia', 'efectivo', 'otro'))
);
--> statement-breakpoint
CREATE TABLE "platform"."price_list" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item" text NOT NULL,
	"amount" integer NOT NULL,
	"effective_from" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "price_list_item_from_uq" UNIQUE("item","effective_from"),
	CONSTRAINT "price_list_item_chk" CHECK ("platform"."price_list"."item" in ('base', 'qrOrdering', 'cashier', 'all', 'installation')),
	CONSTRAINT "price_list_amount_chk" CHECK ("platform"."price_list"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "platform"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"mfa_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"ip" text,
	"ua_hash" text,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "platform"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"totp_secret_enc" text,
	"totp_confirmed_at" timestamp with time zone,
	"totp_last_step" bigint,
	"recovery_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"failed_logins" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "platform_users_email_lower_chk" CHECK ("platform"."users"."email" = lower("platform"."users"."email"))
);
--> statement-breakpoint
CREATE TABLE "tenant_activations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_by" uuid,
	CONSTRAINT "tenant_activations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "modules" jsonb DEFAULT '{"cashier":true,"qrOrdering":false,"publicMenu":false}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "status_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform"."accounts" ADD CONSTRAINT "accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "platform"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."charges" ADD CONSTRAINT "charges_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "platform"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_activations" ADD CONSTRAINT "tenant_activations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_tenant_at_idx" ON "platform"."audit_log" USING btree ("tenant_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "platform"."audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "platform_sessions_user_idx" ON "platform"."sessions" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_status_chk" CHECK ("tenants"."status" in ('active', 'past_due', 'suspended'));
--> statement-breakpoint
-- ============================================================================
-- A mano (panel de proveedor, F1). Todo lo de abajo es SQL que drizzle-kit no genera.
-- ============================================================================

-- Rol del panel de proveedor: mismo patrón de 0001. Sin superusuario ni BYPASSRLS, así que las
-- políticas por tenant le aplican igual que a la app. En local lo crea docker/postgres-init.sql
-- (volúmenes nuevos) o `pnpm db:dev-roles` (volumen existente) con LOGIN; aquí solo se garantiza que exista.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'restaurante_platform') THEN
    CREATE ROLE restaurante_platform NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
-- Una sola fuente de verdad para los módulos: pasan de settings->'modules' a la columna. El default
-- cubre las llaves que un tenant viejo no traiga (igual que withSettingsDefaults).
UPDATE tenants
SET modules = '{"cashier":true,"qrOrdering":false,"publicMenu":false}'::jsonb || coalesce(settings -> 'modules', '{}'::jsonb),
    settings = settings - 'modules';
--> statement-breakpoint
-- Activaciones: aislamiento por tenant (mismo patrón de 0007)
ALTER TABLE tenant_activations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenant_activations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON tenant_activations USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
--> statement-breakpoint
-- Antes de canjear el enlace no hay tenant fijado y la tabla tiene RLS: esta función (mismo patrón que
-- app_resolve_device, 0011) resuelve a qué restaurante pertenece un enlace vigente a partir del sha256
-- de su token. Solo devuelve tenant_id y slug; el hash es un secreto de 256 bits.
CREATE FUNCTION app_resolve_activation(p_token_hash text) RETURNS TABLE (tenant_id uuid, slug text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.tenant_id, t.slug
    FROM tenant_activations a JOIN tenants t ON t.id = a.tenant_id
    WHERE a.token_hash = p_token_hash AND a.used_at IS NULL AND a.revoked_at IS NULL AND a.expires_at > now()
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_resolve_activation(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_resolve_activation(text) TO restaurante_app, restaurante_platform;
--> statement-breakpoint
-- La app solo consume el enlace (marca used_at); crearlos y revocarlos es del proveedor. Las tablas
-- nuevas de public heredan los grants de ALTER DEFAULT PRIVILEGES (0001): aquí se recortan.
REVOKE INSERT, DELETE ON tenant_activations FROM restaurante_app;
--> statement-breakpoint
-- Estado y módulos del tenant los cambia solo el proveedor. UPDATE por columna: la app conserva las
-- que usa hoy (seed, ajustes, fiscal) y pierde id, slug, status, status_changed_at y modules.
REVOKE UPDATE ON tenants FROM restaurante_app;
--> statement-breakpoint
GRANT UPDATE (name, nit, tax_regime, fiscal_provider, fiscal_config, settings, created_at) ON tenants TO restaurante_app;
--> statement-breakpoint
-- Permisos de restaurante_platform sobre los datos de los tenants: mínimo privilegio y siempre bajo RLS
-- (las políticas son TO PUBLIC). Lectura de todo para uso y agregados; escritura solo donde el proveedor
-- aprovisiona o ajusta un restaurante.
GRANT USAGE ON SCHEMA public TO restaurante_platform;
--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA public TO restaurante_platform;
--> statement-breakpoint
GRANT INSERT, UPDATE ON tenants, locations, users, stations, floors, tables, counters, devices, device_enroll_codes, tenant_activations TO restaurante_platform;
--> statement-breakpoint
-- Los eventos settings.updated se emiten con withTenant; el resto de order_events sigue siendo de la app
GRANT INSERT ON order_events TO restaurante_platform;
--> statement-breakpoint
GRANT DELETE ON login_throttle, device_enroll_codes TO restaurante_platform;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_current_tenant() TO restaurante_platform;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_resolve_tenant(text) TO restaurante_platform;
--> statement-breakpoint
-- Schema platform: sin RLS por tenant, se aísla por grants. La app no tiene USAGE (nunca lo tuvo;
-- el REVOKE deja explícita la intención y cubre un grant accidental).
REVOKE ALL ON SCHEMA platform FROM PUBLIC, restaurante_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA platform TO restaurante_platform;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA platform TO restaurante_platform;
--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA platform TO restaurante_platform;
--> statement-breakpoint
-- Las tablas que agreguen migraciones futuras en platform quedan al alcance del panel sin otro GRANT
ALTER DEFAULT PRIVILEGES IN SCHEMA platform GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO restaurante_platform;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA platform GRANT USAGE ON SEQUENCES TO restaurante_platform;
--> statement-breakpoint
-- Lista de precios vigente (COP con IVA) desde el 2026-11-04
INSERT INTO platform.price_list (item, amount, effective_from) VALUES
  ('base', 99000, '2026-11-04'),
  ('qrOrdering', 29000, '2026-11-04'),
  ('cashier', 39000, '2026-11-04'),
  ('all', 149000, '2026-11-04'),
  ('installation', 800000, '2026-11-04');
--> statement-breakpoint
-- Agregados para el panel de proveedor. Corren como el dueño (sin tenant fijado y con RLS en las
-- tablas), pero solo devuelven conteos, fechas y banderas: NUNCA filas de negocio (nombres de
-- personas, ítems, montos por orden). EXECUTE solo para restaurante_platform.
CREATE FUNCTION platform_tenant_overview() RETURNS TABLE (
  id uuid, slug text, name text, status text, created_at timestamptz, modules jsonb,
  devices_active int, last_activity timestamptz, orders_7d int, has_admin boolean,
  activation_pending boolean, kind text, price_override int, billing_cycle text,
  second_site boolean, cut_day smallint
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
      ac.kind, ac.price_override, ac.billing_cycle, ac.second_site, ac.cut_day
    FROM tenants t
    LEFT JOIN platform.accounts ac ON ac.tenant_id = t.id
    LEFT JOIN LATERAL (
      SELECT e.at FROM order_events e WHERE e.tenant_id = t.id ORDER BY e.at DESC LIMIT 1
    ) ev ON true
    ORDER BY t.created_at
  $$;
--> statement-breakpoint
CREATE FUNCTION platform_devices_overview() RETURNS TABLE (
  id uuid, tenant_id uuid, tenant_slug text, tenant_name text, name text,
  created_at timestamptz, last_seen_at timestamptz, revoked_at timestamptz
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT d.id, d.tenant_id, t.slug, t.name, d.name, d.created_at, d.last_seen_at, d.revoked_at
    FROM devices d JOIN tenants t ON t.id = d.tenant_id
    ORDER BY t.slug, d.created_at
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_tenant_overview() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_devices_overview() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION platform_tenant_overview() TO restaurante_platform;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION platform_devices_overview() TO restaurante_platform;
