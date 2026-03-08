const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    try {
        const admin = await prisma.usuario.findFirst();
        if (admin) {
            await prisma.usuario.update({
                where: { id: admin.id },
                data: { correo: 'rubiel1985@msn.com' }
            });
            console.log('User email updated to rubiel1985@msn.com');
        } else {
            console.log('No users found in database');
        }
    } catch (e) {
        console.error(e);
    } finally {
        await prisma.$disconnect();
    }
}
main();
