-- Migración para habilitar soporte multi-motor (MSSQL / POSTGRES) y headers extra en Conector
ALTER TABLE "ConfiguracionConexion"
    ADD COLUMN IF NOT EXISTS "db_motor" TEXT NOT NULL DEFAULT 'MSSQL',
    ADD COLUMN IF NOT EXISTS "db_port" INTEGER,
    ADD COLUMN IF NOT EXISTS "db_schema" TEXT DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS "api_extra_headers" JSONB;

-- Asegurar catálogo de facturadores electrónicos
INSERT INTO "Facturador" (nombre, activo) VALUES ('PT_SIESA', true) ON CONFLICT (nombre) DO NOTHING;
INSERT INTO "Facturador" (nombre, activo) VALUES ('FACTURE', true) ON CONFLICT (nombre) DO NOTHING;
