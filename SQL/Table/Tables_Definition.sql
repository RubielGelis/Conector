-- Script de creación de tablas iniciales (PostgreSQL - Prisma compatible)

-- Tabla: ConfiguracionConexion
/*
CREATE TABLE "ConfiguracionConexion" (
    "id" SERIAL PRIMARY KEY,
    "nombre_proceso" TEXT UNIQUE NOT NULL,
    "activo" BOOLEAN DEFAULT true,
    "db_host" TEXT NOT NULL,
    "db_name" TEXT NOT NULL,
    "db_user" TEXT NOT NULL,
    "db_pass_enc" TEXT NOT NULL,
    "sp_consulta" TEXT NOT NULL,
    "sp_confirmacion" TEXT NOT NULL,
    "api_url_base" TEXT NOT NULL,
    "api_auth_url" TEXT,
    "api_auth_tipo" TEXT DEFAULT 'BODY_TOKEN',
    "api_tipo" TEXT NOT NULL,
    "api_user" TEXT,
    "api_pass_enc" TEXT,
    "frecuencia_minutos" INTEGER DEFAULT 15,
    "token_actual" TEXT,
    "token_expiracion" TIMESTAMP,
    "ultima_ejecucion" TIMESTAMP
);
*/

-- Tabla: Transaccion
/*
CREATE TABLE "Transaccion" (
    "id" SERIAL PRIMARY KEY,
    "config_id" INTEGER REFERENCES "ConfiguracionConexion"(id),
    "req_payload" TEXT NOT NULL,
    "res_payload" TEXT,
    "status_code" INTEGER,
    "latencia_ms" INTEGER,
    "fecha" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
*/

-- Tabla: LogAuditoria
/*
CREATE TABLE "LogAuditoria" (
    "id" SERIAL PRIMARY KEY,
    "usuario_id" INTEGER,
    "accion" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "metadata" JSONB,
    "fecha" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
*/

-- Tabla: Usuario
/*
CREATE TABLE "Usuario" (
    "id" SERIAL PRIMARY KEY,
    "correo" TEXT UNIQUE NOT NULL,
    "nombre" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "activo" BOOLEAN DEFAULT true,
    "reset_token" TEXT,
    "reset_token_expira" TIMESTAMP,
    "fecha_creado" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
*/
