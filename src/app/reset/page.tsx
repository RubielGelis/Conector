"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

function ResetPasswordForm() {
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [mensaje, setMensaje] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const router = useRouter();
    const searchParams = useSearchParams();
    const token = searchParams.get("token");

    const handleReset = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        setMensaje("");

        if (newPassword !== confirmPassword) {
            setError("Las contraseñas no coinciden");
            setLoading(false);
            return;
        }

        try {
            const res = await fetch("/api/auth/reset", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, newPassword }),
            });

            const data = await res.json();

            if (res.ok) {
                setMensaje(data.message || "Tu contraseña ha sido actualizada.");
                setTimeout(() => router.push("/login"), 3000);
            } else {
                setError(data.error || "Ocurrió un error o el enlace expiró");
            }
        } catch (err) {
            setError("Error de conexión al servidor");
        } finally {
            setLoading(false);
        }
    };

    if (!token) {
        return (
            <div className="text-center">
                <h2 className="text-xl font-bold tracking-tight text-gray-900 mb-2">Enlace Inválido</h2>
                <p className="text-sm text-gray-500 mb-6">El enlace no contiene un token de recuperación válido. Por favor solicita uno nuevo.</p>
                <Link href="/recuperar" className="text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-md">
                    Solicitar nuevo enlace
                </Link>
            </div>
        );
    }

    return (
        <>
            <div className="text-center mb-6">
                <h2 className="text-2xl font-bold tracking-tight text-gray-900">Nueva Contraseña</h2>
                <p className="text-sm text-gray-500 mt-2">
                    Ingresa y confirma tu nueva contraseña de acceso.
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
                    <div className="mt-2 font-semibold">Redirigiendo al login...</div>
                </div>
            )}

            {!mensaje && (
                <form onSubmit={handleReset} className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Nueva Contraseña
                        </label>
                        <input
                            type="password"
                            required
                            className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm shadow-sm"
                            placeholder="********"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Confirmar Contraseña
                        </label>
                        <input
                            type="password"
                            required
                            className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm shadow-sm"
                            placeholder="********"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {loading ? "Actualizando..." : "Actualizar Contraseña y Entrar"}
                    </button>
                </form>
            )}
        </>
    );
}

export default function ResetPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-200 font-[family-name:var(--font-geist-sans)] p-4">
            <div className="bg-white p-8 md:p-10 rounded-2xl shadow-xl w-full max-w-md border border-gray-100 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <Suspense fallback={<div className="text-center py-10">Cargando...</div>}>
                    <ResetPasswordForm />
                </Suspense>
            </div>
        </div>
    );
}
