-- Rol con el que se conecta la app: sin ownership, sin superusuario y sin
-- BYPASSRLS, para que las políticas RLS se apliquen siempre.
CREATE ROLE restaurante_app LOGIN PASSWORD 'restaurante_app_dev'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE DATABASE restaurante_test OWNER restaurante;

GRANT CONNECT ON DATABASE restaurante TO restaurante_app;
GRANT CONNECT ON DATABASE restaurante_test TO restaurante_app;
