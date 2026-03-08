const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    try {
        const users = await prisma.usuario.findMany();
        console.log("Users in DB:");
        console.log(users);
        if (users.length === 0) {
            console.log("NO USERS FOUND.");
            const bcrypt = require('bcrypt');
            const hashedDefault = await bcrypt.hash('12345', 10);
            await prisma.usuario.create({
                data: {
                    correo: 'rubiel1985@msn.com',
                    nombre: 'Administrador',
                    password_hash: hashedDefault,
                }
            });
            console.log("Created the user right now!");
        }
    } catch (e) {
        console.error(e);
    } finally {
        await prisma.$disconnect();
    }
}
main();
