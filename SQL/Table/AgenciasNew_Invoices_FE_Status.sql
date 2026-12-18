-- ============================================================================
-- Script DDL para ejecutar en la base de datos PostgreSQL de AgenciasNew
-- Agrega trazabilidad de Facturación Electrónica a la tabla "Invoices"
-- ============================================================================

ALTER TABLE "Invoices"
    ADD COLUMN IF NOT EXISTS fe_facturador VARCHAR(50),
    ADD COLUMN IF NOT EXISTS fe_estado VARCHAR(30) DEFAULT 'PENDIENTE',
    ADD COLUMN IF NOT EXISTS fe_cufe TEXT,
    ADD COLUMN IF NOT EXISTS fe_ultimo_error TEXT,
    ADD COLUMN IF NOT EXISTS fe_fecha_envio TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS fe_intentos INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_invoices_fe_pendientes
    ON "Invoices" (fe_estado, fe_facturador, id)
    WHERE fe_estado IS NULL OR fe_estado IN ('PENDIENTE', 'ERROR');

-- Ejemplo de registro de facturadores en la tabla "Interfaces" de AgenciasNew
-- (Activa solo el facturador principal con inactivo = false, o asigna por sucursal en SystemParameter)
INSERT INTO "Interfaces" (code, name, inactivo, bl_genera_archivoplano, bl_job, bl_facturador)
VALUES
    ('PT_SIESA', 'PT Siesa Facturación Electrónica', false, false, false, true),
    ('FACTURE', 'Facture (Estela) Facturación Electrónica', true, false, false, true)
ON CONFLICT (code) DO UPDATE
SET bl_facturador = true;
