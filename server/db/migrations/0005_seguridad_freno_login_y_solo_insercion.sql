CREATE TABLE "login_throttle" (
	"tenant_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"fails" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_fail_at" timestamp with time zone,
	CONSTRAINT "login_throttle_tenant_id_subject_pk" PRIMARY KEY("tenant_id","subject")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "session_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "login_throttle" ADD CONSTRAINT "login_throttle_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_amount_positive" CHECK ("cash_movements"."amount" > 0);--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_opening_float_non_negative" CHECK ("cash_sessions"."opening_float" >= 0);--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_qty_positive" CHECK ("order_items"."qty" > 0);--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_amounts_non_negative" CHECK ("order_items"."line_total" >= 0 and "order_items"."tax_amount" >= 0);--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_amount_positive" CHECK ("payment_allocations"."amount" > 0);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount" > 0);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tip_change_non_negative" CHECK ("payments"."tip_amount" >= 0 and "payments"."change_amount" >= 0);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_non_negative" CHECK ("payments"."received_amount" is null or "payments"."received_amount" >= 0);--> statement-breakpoint
-- A mano: aislamiento del freno de login (mismo patrón de 0001)
ALTER TABLE login_throttle ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE login_throttle FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON login_throttle USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON login_throttle TO restaurante_app;
--> statement-breakpoint
-- Lo emitido no se reescribe ni se borra: documentos fiscales, pagos, sus
-- asignaciones, movimientos de caja y el log de eventos son de solo inserción
-- para la app. Un pago se reversa marcando voided_at/void_reason, nunca editando el monto.
REVOKE UPDATE, DELETE, TRUNCATE ON fiscal_documents, payments, payment_allocations, order_events, cash_movements FROM restaurante_app;
--> statement-breakpoint
GRANT UPDATE (voided_at, void_reason) ON payments TO restaurante_app;
--> statement-breakpoint
-- El reinicio de la demo es lo único que borra esas filas: corre como el dueño,
-- solo sobre el tenant fijado en la transacción y solo si es el tenant de demo.
CREATE FUNCTION app_reset_append_only() RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  t uuid := app_current_tenant();
BEGIN
  IF t IS NULL THEN
    RAISE EXCEPTION 'app_reset_append_only: sin tenant fijado' USING ERRCODE = '42501';
  END IF;
  -- Sin fila de tenant (primera siembra) no hay nada que borrar
  IF EXISTS (SELECT 1 FROM tenants WHERE id = t AND slug <> 'demo') THEN
    RAISE EXCEPTION 'app_reset_append_only: solo el tenant de demo se reinicia' USING ERRCODE = '42501';
  END IF;
  DELETE FROM payment_allocations WHERE tenant_id = t;
  DELETE FROM fiscal_documents WHERE tenant_id = t;
  DELETE FROM payments WHERE tenant_id = t;
  DELETE FROM cash_movements WHERE tenant_id = t;
  DELETE FROM order_events WHERE tenant_id = t;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_reset_append_only() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_reset_append_only() TO restaurante_app;
--> statement-breakpoint
-- pg_temp al final: un objeto temporal del llamador no puede suplantar una tabla (doc de PG, SECURITY DEFINER)
ALTER FUNCTION app_resolve_tenant(text) SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_resolve_qr(text) SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_list_tenants() SET search_path = public, pg_temp;
