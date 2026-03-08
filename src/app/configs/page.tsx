"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

export default function ConfigsPage() {
    const [configs, setConfigs] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingConfig, setEditingConfig] = useState<any>(null);

    const [formData, setFormData] = useState({
        nombre_proceso: "",
        activo: true,
        db_host: "",
        db_name: "",
        db_user: "",
        db_pass_enc: "",
        sp_consulta: "",
        sp_confirmacion: "",
        api_url_base: "",
        api_auth_url: "",
        api_auth_tipo: "BODY_TOKEN",
        api_tipo: "REST_FCF", // SOAP_FCF, REST, SOAP
        api_user: "",
        api_pass_enc: "",
        frecuencia_minutos: 15,
    });

    const loadConfigs = async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/configs");
            const data = await res.json();
            if (res.ok && Array.isArray(data)) {
                setConfigs(data);
            } else {
                setConfigs([]);
            }
        } catch (error) {
            console.error(error);
            setConfigs([]);
        }
        setLoading(false);
    };

    useEffect(() => {
        loadConfigs();
    }, []);

    const openModal = (config: any = null) => {
        if (config) {
            setEditingConfig(config);
            setFormData({
                nombre_proceso: config.nombre_proceso,
                activo: config.activo,
                db_host: config.db_host,
                db_name: config.db_name,
                db_user: config.db_user,
                db_pass_enc: config.db_pass_enc || "",
                sp_consulta: config.sp_consulta,
                sp_confirmacion: config.sp_confirmacion,
                api_url_base: config.api_url_base,
                api_auth_url: config.api_auth_url || "",
                api_auth_tipo: config.api_auth_tipo || "BODY_TOKEN",
                api_tipo: config.api_tipo,
                api_user: config.api_user || "",
                api_pass_enc: config.api_pass_enc || "",
                frecuencia_minutos: config.frecuencia_minutos || 15,
            });
        } else {
            setEditingConfig(null);
            setFormData({
                nombre_proceso: "",
                activo: true,
                db_host: "localhost",
                db_name: "",
                db_user: "sa",
                db_pass_enc: "",
                sp_consulta: "sp_GetFacturas",
                sp_confirmacion: "sp_SetFacturaEnviada",
                api_url_base: "https://api.exemplo.com/v1/",
                api_auth_url: "",
                api_auth_tipo: "BODY_TOKEN",
                api_tipo: "REST",
                api_user: "",
                api_pass_enc: "",
                frecuencia_minutos: 15,
            });
        }
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setEditingConfig(null);
    };

    const handleInputChange = (e: any) => {
        const { name, value, type, checked } = e.target;
        setFormData({
            ...formData,
            [name]: type === "checkbox" ? checked : value,
        });
    };

    const saveConfig = async () => {
        const method = editingConfig ? "PUT" : "POST";
        const url = editingConfig ? `/api/configs/${editingConfig.id}` : "/api/configs";

        try {
            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData),
            });
            if (res.ok) {
                closeModal();
                loadConfigs();
            } else {
                const err = await res.json();
                alert("Error: " + err.error);
            }
        } catch (error) {
            console.error(error);
        }
    };

    const deleteConfig = async (id: number) => {
        if (!confirm("¿Seguro que deseas eliminar este proceso? Se perderá el historial.")) return;
        try {
            const res = await fetch(`/api/configs/${id}`, { method: "DELETE" });
            if (res.ok) loadConfigs();
        } catch (error) {
            console.error(error);
        }
    };

    return (
        <div className="p-8 font-[family-name:var(--font-geist-sans)] max-w-7xl mx-auto bg-gray-50 min-h-screen">
            <header className="mb-8 flex justify-between items-center bg-white p-6 rounded-lg shadow-sm border border-gray-100">
                <div>
                    <div className="flex items-center gap-3">
                        <Link href="/" className="text-gray-500 hover:text-gray-900 border border-gray-200 rounded p-1 mb-2 inline-block">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></svg>
                        </Link>
                        <h1 className="text-2xl font-bold tracking-tight text-gray-900 mb-2">Configuraciones de API</h1>
                    </div>
                    <p className="text-gray-500">Administra los orígenes (SQL Server) y destinos (APIs)</p>
                </div>
                <button
                    onClick={() => openModal()}
                    className="bg-blue-600 text-white px-5 py-2.5 rounded-lg font-medium hover:bg-blue-700 transition shadow-sm"
                >
                    + Nueva Conexión
                </button>
            </header>

            {loading ? (
                <div className="flex justify-center py-20"><div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full"></div></div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {configs.map((config) => (
                        <div key={config.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 relative overflow-hidden group hover:shadow-md transition">
                            <div className={`absolute top-0 w-full h-1 left-0 ${config.activo ? 'bg-green-500' : 'bg-gray-300'}`}></div>
                            <div className="flex justify-between items-start mb-4">
                                <h3 className="text-xl font-bold text-gray-900 truncate pr-4">{config.nombre_proceso}</h3>
                                <span className={`px-2 py-1 flex items-center gap-1 rounded text-xs font-bold ${config.api_tipo.includes('SOAP') ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                                    {config.api_tipo}
                                </span>
                            </div>

                            <div className="space-y-2 text-sm text-gray-600 mb-6">
                                <p className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400"><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><line x1="3" x2="21" y1="9" y2="9" /><line x1="9" x2="9" y1="21" y2="9" /></svg>
                                    <span className="truncate">{config.db_host} ({config.db_name})</span>
                                </p>
                                <p className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg>
                                    <span className="truncate">{config.api_url_base}</span>
                                </p>
                                <p className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                                    Extracción c/ {config.frecuencia_minutos} min.
                                </p>
                                <p className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                                    {config.api_auth_tipo}
                                </p>
                            </div>

                            <div className="flex gap-2">
                                <button onClick={() => openModal(config)} className="flex-1 bg-gray-100 text-gray-700 py-1.5 rounded-md hover:bg-gray-200 text-sm font-medium transition">Editar</button>
                                <button onClick={() => deleteConfig(config.id)} className="px-3 bg-red-50 text-red-600 py-1.5 rounded-md hover:bg-red-100 text-sm font-medium border border-red-200 transition">Eliminar</button>
                            </div>
                        </div>
                    ))}
                    {configs.length === 0 && (
                        <div className="col-span-full text-center py-10 bg-white rounded-lg border border-gray-200">
                            <p className="text-gray-500">No hay configuraciones activas.</p>
                        </div>
                    )}
                </div>
            )}

            {/* MODAL */}
            {isModalOpen && (
                <div className="fixed inset-0 bg-black/50 flex flex-col justify-center items-center z-50 p-4">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
                            <h2 className="text-xl font-bold text-gray-900">{editingConfig ? "Editar Conexión" : "Nueva Conexión"}</h2>
                            <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto flex-1">
                            <form className="space-y-6">
                                {/* General */}
                                <div>
                                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">General</h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre Proceso</label>
                                            <input type="text" name="nombre_proceso" value={formData.nombre_proceso} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm border p-2" readOnly={!!editingConfig} />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Frecuencia (minutos)</label>
                                            <input type="number" name="frecuencia_minutos" value={formData.frecuencia_minutos} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm border p-2" />
                                        </div>
                                        <div className="flex items-center pt-6">
                                            <label className="flex items-center gap-2 cursor-pointer">
                                                <input type="checkbox" name="activo" checked={formData.activo} onChange={handleInputChange} className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500" />
                                                <span className="text-sm font-medium text-gray-700">Proceso Activo</span>
                                            </label>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t">
                                    {/* SQL Server Config */}
                                    <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                                        <h3 className="text-sm font-semibold text-blue-700 uppercase tracking-wider mb-4 flex items-center gap-2">
                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><line x1="3" x2="21" y1="9" y2="9" /><line x1="9" x2="9" y1="21" y2="9" /></svg>
                                            Origen: SQL Server
                                        </h3>
                                        <div className="space-y-4">
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Host/IP</label>
                                                    <input type="text" name="db_host" value={formData.db_host} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2" />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Base de Datos</label>
                                                    <input type="text" name="db_name" value={formData.db_name} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2" />
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Usuario SA</label>
                                                    <input type="text" name="db_user" value={formData.db_user} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2" />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Contraseña</label>
                                                    <input type="password" name="db_pass_enc" value={formData.db_pass_enc} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2" placeholder="********" />
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">SP Extracción</label>
                                                    <input type="text" name="sp_consulta" value={formData.sp_consulta} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2 text-green-700 font-mono text-xs" />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">SP Confirmación</label>
                                                    <input type="text" name="sp_confirmacion" value={formData.sp_confirmacion} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2 text-green-700 font-mono text-xs" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* API Externa Config */}
                                    <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                                        <h3 className="text-sm font-semibold text-purple-700 uppercase tracking-wider mb-4 flex items-center gap-2">
                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg>
                                            Destino: API Externa
                                        </h3>
                                        <div className="space-y-4">
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="col-span-2">
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Tipo de API y Formador</label>
                                                    <select name="api_tipo" value={formData.api_tipo} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2 bg-white">
                                                        <option value="REST">API REST</option>
                                                        <option value="SOAP">API SOAP</option>
                                                    </select>
                                                </div>
                                                <div className="col-span-2">
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Endpoint API Transaccional</label>
                                                    <input type="text" name="api_url_base" value={formData.api_url_base} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2 text-xs" />
                                                </div>
                                            </div>

                                            <div className="my-2 border-t pt-2 border-gray-200"></div>

                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="col-span-2">
                                                    <label className="block text-xs font-medium text-gray-700 mb-1">Modo de Autenticación</label>
                                                    <select name="api_auth_tipo" value={formData.api_auth_tipo} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2 bg-white">
                                                        <option value="BODY_TOKEN">BODY (POST Username/Password) -&gt; Bearer</option>
                                                        <option value="BASIC_TOKEN">BASIC AUTH (GET) -&gt; Bearer </option>
                                                        <option value="BASIC">BASIC AUTH en Transacción (Sin Bearer)</option>
                                                        <option value="NONE">Sin Autenticación</option>
                                                    </select>
                                                </div>
                                                {(formData.api_auth_tipo === "BODY_TOKEN" || formData.api_auth_tipo === "BASIC_TOKEN") && (
                                                    <div className="col-span-2">
                                                        <label className="block text-xs font-medium text-gray-700 mb-1">Endpoint de Autenticación</label>
                                                        <input type="text" name="api_auth_url" value={formData.api_auth_url} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2 text-xs" placeholder="https://api.../ServicioEDOC" />
                                                    </div>
                                                )}
                                                {formData.api_auth_tipo !== "NONE" && (
                                                    <>
                                                        <div>
                                                            <label className="block text-xs font-medium text-gray-700 mb-1">Usuario API</label>
                                                            <input type="text" name="api_user" value={formData.api_user} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2" />
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-medium text-gray-700 mb-1">Contraseña API</label>
                                                            <input type="password" name="api_pass_enc" value={formData.api_pass_enc} onChange={handleInputChange} className="w-full border-gray-300 rounded-md shadow-sm sm:text-sm border p-2" placeholder="********" />
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                            </form>
                        </div>

                        <div className="px-6 py-4 border-t bg-gray-50 flex justify-end gap-3">
                            <button onClick={closeModal} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md shadow-sm hover:bg-gray-50">Cancelar</button>
                            <button onClick={saveConfig} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md shadow-sm hover:bg-blue-700">Guardar Configuración</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
