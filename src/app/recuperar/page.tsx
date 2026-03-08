"use client";

import { useState } from "react";
import Link from "next/link";

export default function RecuperarPage() {
    const [correo, setCorreo] = useState("");
    const [mensaje, setMensaje] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleRecuperar = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        setMensaje("");

        try {
            const res = await fetch("/api/auth/recuperar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ correo }),
            });

            const data = await res.json();

            if (res.ok) {
                setMensaje(data.message || "Las instrucciones han sido enviadas a tu correo electrónico.");
                setCorreo("");
            } else {
                setError(data.error || "Ocurrió un error al intentar enviar el correo");
            }
        } catch (err) {
            setError("Error de conexión al servidor");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-200 font-[family-name:var(--font-geist-sans)] p-4">
            <div className="bg-white p-8 md:p-10 rounded-2xl shadow-xl w-full max-w-md border border-gray-100 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="text-center mb-6">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-50 mb-4">
                        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600"><path d="M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z" /><path d="m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10" /></svg>
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight text-gray-900">Recuperación de Clave</h2>
                    <p className="text-sm text-gray-500 mt-2">
                        Ingresa tu correo para recibir un enlace seguro temporal para cambiar la contraseña.
                    </p>
                </div>

                {error && (
                    <div className="mb-6 p-4 rounded-lg bg-red-50 border-l-4 border-red-500 text-sm text-red-700">
                        {error}
                    </div>
                )}

                {mensaje && (
                    <div className="mb-6 p-4 rounded-lg bg-green-50 border-l-4 border-green-500 text-sm text-green-700">
                        {mensaje}
                    </div>
                )}

                <form onSubmit={handleRecuperar} className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="correo">
                            Correo Electrónico
                        </label>
                        <input
                            id="correo"
                            type="email"
                            required
                            className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm shadow-sm"
                            placeholder="rubiel1985@msn.com"
                            value={correo}
                            onChange={(e) => setCorreo(e.target.value)}
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading || !!mensaje}
                        className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {loading ? "Enviando Solicitud..." : "Enviar Enlace al Correo"}
                    </button>
                </form>

                <div className="mt-6 text-center">
                    <Link href="/login" className="text-sm font-medium text-blue-600 hover:text-blue-500">
                        Volver a Iniciar Sesión
                    </Link>
                </div>
            </div>
        </div>
    );
}
