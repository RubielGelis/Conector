const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
        user: 'rubiel1985@gmail.com',
        pass: 'dijevekyghvtrssu'
    }
});

transporter.verify(function (error, success) {
    if (error) {
        console.log("Email Config Error:", error);
    } else {
        console.log("Server is ready to take our messages");
    }
});
