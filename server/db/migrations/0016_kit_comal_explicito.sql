-- I14: el kit de marca de Comal Azul (isotipo y tipografía del repo) se infería de `logoUrl` empezando por '/brand/',
-- una ruta que el admin de cualquier bar podía escribir. Pasa a una bandera explícita `settings.brand.kit = 'comal'`.
--
-- Regla usada: se marca a los tenants que HOY reciben el kit por la regla vigente, es decir, los que tienen
-- `settings->'brand'->>'logoUrl'` con prefijo '/brand/'. Es la misma condición que evaluaba `usesComalKit`, así que
-- la marca visible de cada bar queda igual después de migrar (en producción, el bar de demo). Si algún otro bar llegó a
-- escribir esa ruta a mano, también quedaría marcado: por eso el aviso de abajo imprime los slugs marcados en el log
-- del job «Migrar producción». Si alguno no debe tenerlo, se corrige con otra migración, nunca a mano.
DO $$
DECLARE
  marked text;
BEGIN
  SELECT string_agg(slug, ', ' ORDER BY slug) INTO marked
  FROM tenants
  WHERE settings->'brand'->>'logoUrl' LIKE '/brand/%' AND settings->'brand'->>'kit' IS DISTINCT FROM 'comal';

  UPDATE tenants
  SET settings = jsonb_set(settings, '{brand,kit}', '"comal"'::jsonb, true)
  WHERE settings->'brand'->>'logoUrl' LIKE '/brand/%' AND settings->'brand'->>'kit' IS DISTINCT FROM 'comal';

  RAISE NOTICE 'brand.kit = comal puesto en: %', COALESCE(marked, '(ningún tenant)');
END $$;
