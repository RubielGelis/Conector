"use client";

import { useEffect, useState } from "react";

interface Usuario {
    id: number;
    nombre: string;
    correo: string;
    activo: boolean;
    fecha_creado: string;
}

export default function UsuariosPage() {
    const [usuarios, setUsuarios] = useState<Usuario[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);

    const [formData, setFormData] = useState({
        nombre: "",
        correo: "",
        password: "",
        activo: true,
    });

    const loadUsuarios = async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/usuarios");
            const data = await res.json();
            if (Array.isArray(data)) {
                setUsuarios(data);
            }
        } catch (e) {
            console.error(e);
        }
        setLoading(false);
    };

    useEffect(() => {
        loadUsuarios();
    }, []);

    const openModal = (user?: Usuario) => {
        if (user) {
            setEditingId(user.id);
            setFormData({
                nombre: user.nombre,
                correo: user.correo,
                password: "", // Not showing existing password
                activo: user.activo,
            });
        } else {
            setEditingId(null);
            setFormData({
                nombre: "",
                correo: "",
                password: "",
                activo: true,
            });
        }
        setShowModal(true);
    };

    const closeModal = () => setShowModal(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const url = editingId ? `/api/usuarios/${editingId}` : "/api/usuarios";
        const method = editingId ? "PUT" : "POST";

        await fetch(url, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(formData),
        });

        closeModal();
        loadUsuarios();
    };

    const handleDelete = async (id: number) => {
        if (confirm("¿Seguro que deseas eliminar este usuario?")) {
            await fetch(`/api/usuarios/${id}`, { method: "DELETE" });
            loadUsuarios();
        }
    };

    return (
        <div className="p-8 font-[family-name:var(--font-geist-sans)] max-w-5xl mx-auto">
            <header className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 border-b pb-2 mb-2">Maestro de Usuarios</h1>
                    <p className="text-gray-500 text-sm">Administra el acceso y privilegios al orquestador</p>
                </div>
                <button
                    onClick={() => openModal()}
                    className="bg-blue-600 text-white px-5 py-2.5 rounded-md hover:bg-blue-700 transition shadow-sm font-medium flex items-center justify-center gap-2"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" x2="19" y1="8" y2="14" /><line x1="22" x2="16" y1="11" y2="11" /></svg>
                    Registrar Usuario
                </button>
            </header>

            {loading ? (
                <div className="text-center py-20 animate-pulse text-gray-500">Cargando usuarios...</div>
            ) : (
                <div className="bg-white shadow rounded-lg overflow-hidden border border-gray-200">
                    <table className="min-w-full text-sm">
                        <thead className="bg-gray-50 uppercase text-gray-500 text-xs">
                            <tr>
                                <th className="px-6 py-4 text-left font-semibold">Usuario</th>
                                <th className="px-6 py-4 text-left font-semibold">Correo</th>
                                <th className="px-6 py-4 text-left font-semibold">Estado</th>
                                <th className="px-6 py-4 text-right font-semibold">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                            {usuarios.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                                        No hay usuarios configurados.
                                    </td>
                                </tr>
                            ) : (
                                usuarios.map((u) => (
                                    <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                                        <td className="px-6 py-4 align-middle">
                                            <div className="font-medium text-gray-900">{u.nombre}</div>
                                        </td>
                                        <td className="px-6 py-4 align-middle text-gray-600">{u.correo}</td>
                                        <td className="px-6 py-4 align-middle">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${u.activo ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                                {u.activo ? 'Activo' : 'Inactivo'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 align-middle text-right">
                                            <button onClick={() => openModal(u)} className="text-blue-600 hover:text-blue-800 font-medium mr-4">Editar</button>
                                            <button onClick={() => handleDelete(u.id)} className="text-red-500 hover:text-red-700 font-medium">Eliminar</button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {showModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                            <h3 className="text-lg font-bold text-gray-900">{editingId ? "Editar Usuario" : "Nuevo Usuario"}</h3>
                            <button onClick={closeModal} className="text-gray-400 hover:text-gray-600 rounded-full p-1 transition-colors">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="p-6 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre Completo</label>
                                <input
                                    type="text"
                                    required
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 sm:text-sm shadow-sm"
                                    value={formData.nombre}
                                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Correo Electrónico</label>
                                <input
                                    type="email"
                                    required
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 sm:text-sm shadow-sm"
                                    value={formData.correo}
                                    onChange={(e) => setFormData({ ...formData, correo: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Contraseña</label>
                                <input
                                    type="password"
                                    required={!editingId}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 sm:text-sm shadow-sm"
                                    placeholder={editingId ? "Dejar vacío para no cambiar" : "Mínimo 5 caracteres"}
                                    value={formData.password}
                                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                />
                            </div>

                            <div className="flex items-center pt-2">
                                <input
                                    id="activo"
                                    type="checkbox"
                                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                                    checked={formData.activo}
                                    onChange={(e) => setFormData({ ...formData, activo: e.target.checked })}
                                />
                                <label htmlFor="activo" className="ml-2 block text-sm text-gray-900 font-medium">
                                    Usuario Activo en el Sistema
                                </label>
                            </div>

                            <div className="mt-8 flex justify-end gap-3 border-t pt-4">
                                <button type="button" onClick={closeModal} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500">
                                    Cancelar
                                </button>
                                <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-lg shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500">
                                    Guardar
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
