import prisma from "@/lib/prisma";

export default async function Home() {
  const transacciones = await prisma.transaccion.findMany({
    take: 100,
    orderBy: { fecha: "desc" },
    include: {
      config: true,
    },
  });

  return (
    <div className="p-8 font-[family-name:var(--font-geist-sans)] max-w-7xl mx-auto">
      <header className="mb-8 flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 border-b pb-2 mb-2">Conector Integral Admin</h1>
          <p className="text-gray-500">Dashboard y visualizador de transacciones orquestadas</p>
        </div>
        <div className="flex gap-4">
          <a href="/configs" className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition">Gestionar Conexiones</a>
          <button className="bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 transition">Ejecutar Cron Manual</button>
        </div>
      </header>

      <main>
        <div className="bg-white shadow rounded-lg overflow-hidden border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left font-semibold text-gray-900">ID</th>
                <th scope="col" className="px-6 py-3 text-left font-semibold text-gray-900">Proceso</th>
                <th scope="col" className="px-6 py-3 text-left font-semibold text-gray-900">Fecha</th>
                <th scope="col" className="px-6 py-3 text-left font-semibold text-gray-900">Latencia / Status</th>
                <th scope="col" className="px-6 py-3 text-left font-semibold text-gray-900">Detalle & Reintento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {transacciones.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-4 text-center text-gray-500">
                    No hay transacciones registradas aún.
                  </td>
                </tr>
              ) : transacciones.map((tx) => (
                <tr key={tx.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-gray-900 font-medium">{tx.id}</td>
                  <td className="px-6 py-4 whitespace-nowrap">{tx.config?.nombre_proceso || `Config ${tx.config_id}`}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-gray-500">{new Date(tx.fecha).toLocaleString()}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1.5 py-0.5 px-2 rounded-md text-xs font-medium ${tx.status_code && tx.status_code >= 200 && tx.status_code < 300 ? 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20' : 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10'}`}>
                      {tx.status_code || 'Err'}
                    </span>
                    <span className="ml-2 text-gray-500 text-xs">{tx.latencia_ms} ms</span>
                  </td>
                  <td className="px-6 py-4 align-top">
                    {/* Basic visualizer for Payload that could be extracted to a separate Client Component */}
                    <details className="mt-1 cursor-pointer">
                      <summary className="text-blue-600 hover:text-blue-800 font-medium">Ver Payload</summary>
                      <pre className="mt-2 text-xs bg-gray-900 text-gray-100 p-2 rounded-md overflow-x-auto max-w-xs md:max-w-md lg:max-w-lg mb-2">
                        {tx.req_payload}
                      </pre>
                      <button className="text-xs bg-orange-500 text-white rounded px-2 py-1 mt-1 hover:bg-orange-600">Reintento Manual</button>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
