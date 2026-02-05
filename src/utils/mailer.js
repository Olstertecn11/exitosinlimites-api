const nodemailer = require('nodemailer');
const { MAIL_USER, MAIL_HOST, MAIL_PASS } = require("../config");

const transporter = nodemailer.createTransport({
  host: MAIL_HOST || "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: {
    user: MAIL_USER || "",
    pass: MAIL_PASS || "tu_pass_aqui", // Usa variables de entorno siempre
  },
});

async function sendEventRegistrationEmail({ to, userName, eventName, eventDate, eventLocation }) {
  const mailOptions = {
    from: '"Sistema de Eventos" <olstertecn597@gmail.com>',
    to: to,
    subject: `¡Inscripción Confirmada: ${eventName}!`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; border-radius: 10px; overflow: hidden;">
        <div style="background-color: #6B46C1; color: white; padding: 20px; text-align: center;">
          <h1 style="margin: 0;">¡Ya tienes tu lugar!</h1>
          <p style="opacity: 0.9;">Tu inscripción se ha realizado con éxito</p>
        </div>
        
        <div style="padding: 30px; color: #333;">
          <p>Hola <strong>${userName}</strong>,</p>
          <p>Estamos emocionados de confirmarte que te has inscrito correctamente al siguiente evento:</p>
          
          <div style="background-color: #F7FAFC; border-left: 4px solid #6B46C1; padding: 20px; margin: 20px 0;">
            <h2 style="margin: 0 0 10px 0; color: #2D3748;">${eventName}</h2>
            <p style="margin: 5px 0;">📅 <strong>Fecha:</strong> ${eventDate}</p>
            <p style="margin: 5px 0;">📍 <strong>Lugar:</strong> ${eventLocation}</p>
          </div>

          <p>Te recomendamos llegar 15 minutos antes del inicio. ¡Nos vemos pronto!</p>
        </div>

        <div style="background-color: #EDF2F7; color: #718096; padding: 15px; text-align: center; font-size: 12px;">
          <p>Este es un correo automático, por favor no respondas a este mensaje.</p>
          <p>© 2026 Plataforma de Eventos. Todos los derechos reservados.</p>
        </div>
      </div>
    `,
  };

  return transporter.sendMail(mailOptions);
}

module.exports = { sendEventRegistrationEmail };
