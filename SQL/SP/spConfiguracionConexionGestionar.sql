-- =============================================
-- Author:      Antigravity
-- Create date: 2026-04-01
-- Description: Stored Procedure para la gestión de Configuraciones de Conexión (CRUD)
-- =============================================

CREATE OR REPLACE PROCEDURE "spConfiguracionConexionGestionar"(
    IN p_accion VARCHAR, -- 'INSERT', 'UPDATE', 'DELETE'
    IN p_id INTEGER DEFAULT NULL,
    IN p_nombre_proceso TEXT DEFAULT NULL,
    IN p_activo BOOLEAN DEFAULT TRUE,
    IN p_db_host TEXT DEFAULT NULL,
    IN p_db_name TEXT DEFAULT NULL,
    IN p_db_user TEXT DEFAULT NULL,
    IN p_db_pass_enc TEXT DEFAULT NULL,
    IN p_sp_consulta TEXT DEFAULT NULL,
    IN p_sp_confirmacion TEXT DEFAULT NULL,
    IN p_api_url_base TEXT DEFAULT NULL,
    IN p_api_auth_url TEXT DEFAULT NULL,
    IN p_api_auth_tipo TEXT DEFAULT 'BODY_TOKEN',
    IN p_api_tipo TEXT DEFAULT 'REST',
    IN p_api_user TEXT DEFAULT NULL,
    IN p_api_pass_enc TEXT DEFAULT NULL,
    IN p_frecuencia_minutos INTEGER DEFAULT 15,
    OUT p_res_id INTEGER,
    OUT p_res_msj TEXT
)
LANGUAGE plpgsql
AS $$
BEGIN
    -- ACCIÓN: INSERT
    IF p_accion = 'INSERT' THEN
        INSERT INTO "ConfiguracionConexion" (
            "nombre_proceso", "activo", "db_host", "db_name", "db_user", 
            "db_pass_enc", "sp_consulta", "sp_confirmacion", "api_url_base", 
            "api_auth_url", "api_auth_tipo", "api_tipo", "api_user", 
            "api_pass_enc", "frecuencia_minutos"
        ) VALUES (
            p_nombre_proceso, p_activo, p_db_host, p_db_name, p_db_user, 
            p_db_pass_enc, p_sp_consulta, p_sp_confirmacion, p_api_url_base, 
            p_api_auth_url, p_api_auth_tipo, p_api_tipo, p_api_user, 
            p_api_pass_enc, p_frecuencia_minutos
        ) RETURNING id INTO p_res_id;
        
        p_res_msj := 'Configuración creada satisfactoriamente.';

    -- ACCIÓN: UPDATE
    ELSIF p_accion = 'UPDATE' THEN
        IF p_id IS NULL THEN
            p_res_msj := 'Error: El ID es obligatorio para actualizar.';
            RETURN;
        END IF;

        UPDATE "ConfiguracionConexion" SET
            "nombre_proceso" = COALESCE(p_nombre_proceso, "nombre_proceso"),
            "activo" = COALESCE(p_activo, "activo"),
            "db_host" = COALESCE(p_db_host, "db_host"),
            "db_name" = COALESCE(p_db_name, "db_name"),
            "db_user" = COALESCE(p_db_user, "db_user"),
            "db_pass_enc" = COALESCE(p_db_pass_enc, "db_pass_enc"),
            "sp_consulta" = COALESCE(p_sp_consulta, "sp_consulta"),
            "sp_confirmacion" = COALESCE(p_sp_confirmacion, "sp_confirmacion"),
            "api_url_base" = COALESCE(p_api_url_base, "api_url_base"),
            "api_auth_url" = COALESCE(p_api_auth_url, "api_auth_url"),
            "api_auth_tipo" = COALESCE(p_api_auth_tipo, "api_auth_tipo"),
            "api_tipo" = COALESCE(p_api_tipo, "api_tipo"),
            "api_user" = COALESCE(p_api_user, "api_user"),
            "api_pass_enc" = COALESCE(p_api_pass_enc, "api_pass_enc"),
            "frecuencia_minutos" = COALESCE(p_frecuencia_minutos, "frecuencia_minutos")
        WHERE id = p_id;
        
        p_res_id := p_id;
        p_res_msj := 'Configuración actualizada satisfactoriamente.';

    -- ACCIÓN: DELETE
    ELSIF p_accion = 'DELETE' THEN
        IF p_id IS NULL THEN
            p_res_msj := 'Error: El ID es obligatorio para eliminar.';
            RETURN;
        END IF;

        -- Eliminar transacciones relacionadas primero (si existe integridad referencial)
        DELETE FROM "Transaccion" WHERE config_id = p_id;
        DELETE FROM "ConfiguracionConexion" WHERE id = p_id;
        
        p_res_id := p_id;
        p_res_msj := 'Configuración eliminada satisfactoriamente.';
        
    ELSE
        p_res_msj := 'Error: Acción no reconocida.';
    END IF;

EXCEPTION WHEN OTHERS THEN
    p_res_id := -1;
    p_res_msj := 'Error SQL: ' || SQLERRM;
END;
$$;
