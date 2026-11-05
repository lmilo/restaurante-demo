-- Rol con el que se conecta la app: sin ownership, sin superusuario y sin
-- BYPASSRLS, para que las políticas RLS se apliquen siempre.
CREATE ROLE restaurante_app LOGIN PASSWORD 'restaurante_app_dev'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE DATABASE restaurante_test OWNER restaurante;

GRANT CONNECT ON DATABASE restaurante TO restaurante_app;
GRANT CONNECT ON DATABASE restaurante_test TO restaurante_app;

-- Rol del panel de proveedor: igual de restringido que la app (RLS le aplica), pero con grants propios
-- y acceso al schema `platform` (lo crea la migración 0012). Si el volumen ya existía, `pnpm db:dev-roles`.
CREATE ROLE restaurante_platform LOGIN PASSWORD 'restaurante_platform_dev'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT CONNECT ON DATABASE restaurante TO restaurante_platform;
GRANT CONNECT ON DATABASE restaurante_test TO restaurante_platform;
