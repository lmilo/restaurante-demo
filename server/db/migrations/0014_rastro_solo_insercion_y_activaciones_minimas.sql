-- ============================================================================
-- A mano (auditoría 2026-11-05, I1 e I3). SQL que drizzle-kit no genera.
-- ============================================================================

-- I1: el rastro del panel es solo de inserción para el rol del panel (SELECT e INSERT siguen).
-- 0012 le dio UPDATE y DELETE a todo el schema platform; aquí se cierra para audit_log.
-- Defensivo como 0012: si el rol no existe (entornos sin él), no hay nada que revocar.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'restaurante_platform') THEN
    REVOKE UPDATE, DELETE ON platform.audit_log FROM restaurante_platform;
  END IF;
END $$;
--> statement-breakpoint
-- I3: la app solo consume la activación (used_at). RLS no limita columnas, así que se limita por GRANT.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'restaurante_app') THEN
    REVOKE UPDATE ON tenant_activations FROM restaurante_app;
    GRANT UPDATE (used_at) ON tenant_activations TO restaurante_app;
  END IF;
END $$;
