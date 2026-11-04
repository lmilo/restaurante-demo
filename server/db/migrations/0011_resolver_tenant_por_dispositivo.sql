-- Antes del login no hay tenant fijado, y devices tiene RLS: esta función (mismo patrón que
-- app_resolve_tenant / app_resolve_qr de 0001) resuelve a qué restaurante pertenece un aparato a partir
-- del sha256 de su token. Solo devuelve tenant_id y slug de un aparato vigente (no revocado); el hash es
-- un secreto de 256 bits, así que quien lo tiene ya es dueño del aparato.
CREATE FUNCTION app_resolve_device(p_token_hash text) RETURNS TABLE (tenant_id uuid, slug text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT d.tenant_id, t.slug
    FROM devices d JOIN tenants t ON t.id = d.tenant_id
    WHERE d.token_hash = p_token_hash AND d.revoked_at IS NULL
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_resolve_device(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_resolve_device(text) TO restaurante_app;
