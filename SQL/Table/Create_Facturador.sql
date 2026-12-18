-- Script de creación de tabla física Facturador

CREATE TABLE "Facturador" (
    "id" SERIAL PRIMARY KEY,
    "nombre" TEXT UNIQUE NOT NULL,
    "activo" BOOLEAN DEFAULT true
);

-- Datos iniciales solicitados
INSERT INTO "Facturador" (nombre) VALUES ('GURUSOFT') ON CONFLICT DO NOTHING;
INSERT INTO "Facturador" (nombre) VALUES ('SATCOM') ON CONFLICT DO NOTHING;
INSERT INTO "Facturador" (nombre) VALUES ('FACTURE') ON CONFLICT DO NOTHING;
INSERT INTO "Facturador" (nombre) VALUES ('PT_SIESA') ON CONFLICT DO NOTHING;
