-- El reinicio de solo-inserción (0005) pasa a aceptar los dos tenants de demo. Cualquier otro slug
-- sigue recibiendo 42501: la lista es cerrada y vive aquí, no en un parámetro.
CREATE OR REPLACE FUNCTION app_reset_append_only() RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  t uuid := app_current_tenant();
BEGIN
  IF t IS NULL THEN
    RAISE EXCEPTION 'app_reset_append_only: sin tenant fijado' USING ERRCODE = '42501';
  END IF;
  -- Sin fila de tenant (primera siembra) no hay nada que borrar
  IF EXISTS (SELECT 1 FROM tenants WHERE id = t AND slug NOT IN ('demo', 'demo-simple')) THEN
    RAISE EXCEPTION 'app_reset_append_only: solo los tenants de demo se reinician' USING ERRCODE = '42501';
  END IF;
  DELETE FROM payment_allocations WHERE tenant_id = t;
  DELETE FROM fiscal_documents WHERE tenant_id = t;
  DELETE FROM payments WHERE tenant_id = t;
  DELETE FROM cash_movements WHERE tenant_id = t;
  DELETE FROM order_events WHERE tenant_id = t;
END $$;
