const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    try {
        await prisma.configuracionConexion.updateMany({
            where: { api_tipo: 'REST_FCF' },
            data: { api_tipo: 'REST' }
        });
        await prisma.configuracionConexion.updateMany({
            where: { api_tipo: 'SOAP_FCF' },
            data: { api_tipo: 'SOAP' }
        });
        console.log('Successfully updated existing API types to REST and SOAP');
    } catch (e) {
        console.error(e);
    } finally {
        await prisma.$disconnect();
    }
}
main();
