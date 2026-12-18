"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ManualCronButton() {
    const [running, setRunning] = useState(false);
    const router = useRouter();

    const handleRun = async () => {
        setRunning(true);
        try {
            const res = await fetch("/api/cron/process?force=true");
            const data = await res.json();
            if (res.ok) {
                const count = Array.isArray(data.logs) ? data.logs.length : 0;
                alert(`✅ Proceso ejecutado (${count} configuraciones evaluadas).`);
                router.refresh();
            } else {
                alert(`❌ Error: ${data.error || data.message || "Fallo al ejecutar"}`);
            }
        } catch (err: any) {
            alert(`❌ Error de red: ${err.message}`);
        } finally {
            setRunning(false);
        }
    };

    return (
        <button
            type="button"
            onClick={handleRun}
            disabled={running}
            className="bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 transition disabled:opacity-50"
        >
            {running ? "Ejecutando..." : "Ejecutar Cron Manual"}
        </button>
    );
}
