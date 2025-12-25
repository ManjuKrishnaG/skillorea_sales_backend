import nodemailer from "nodemailer";

export const sendEmail = async (options) => {
  try {
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587, 
      secure: false, 
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
      connectionTimeout: 10000, 
      greetingTimeout: 10000,
      tls: {
        rejectUnauthorized: false, 
      },
    });

    const mailOptions = {
      from: '"Skillorea Team" <info@Skillorea.com>',
      to: options.to,
      subject: options.subject,
      text: options.text || "This is the plain text version of the email.",
      html: options.html,
      replyTo: "support@Skillorea.com",
      headers: {
        "X-Priority": "3",
        "X-Mailer": "Skillorea Mailer",
      },
    };

    await transporter.sendMail(mailOptions);
  } catch (error) {
    throw new Error(`Failed to send email: ${error.message}`);
  }
};
