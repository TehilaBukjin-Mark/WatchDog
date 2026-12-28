const nodemailer = require('nodemailer');
const env = require('../config/env');

let transporter;
let gmailService;

function getTransporter() {
    if (!env.smtpHost) {
    throw new Error('SMTP host is missing');
    }

    if (!(env.smtpUser && env.smtpPass)) {
        throw new Error('SMTP credentials are missing');
    }

    if (!transporter) {
        transporter = nodemailer.createTransport({
            host: env.smtpHost,
            port: env.smtpPort,
            secure: env.smtpPort === 465,
            auth: {
                user: env.smtpUser,
                pass: env.smtpPass
            }
        });
    }

    return transporter;
}

async function sendEmail({ to, subject, text }) {
    const provider = env.emailProvider || 'nodemailer';

    if (provider === 'gmail-api') {
        if (!gmailService) {
            const { createGmailEmailService } = require('./gmail-email.service');
            gmailService = createGmailEmailService(env);
        }

        return gmailService.sendEmail({ to, subject, text });
    }

    if (provider !== 'nodemailer') {
        throw new Error('Unsupported email provider');
    }

    const mailTransporter = getTransporter();

    const result = await mailTransporter.sendMail({
        from: env.emailFrom,
        to,
        subject,
        text
    });

    if (result.accepted.length === 0) {
        throw new Error('Email recipient was not accepted');}


    return result;
}

module.exports = {
    sendEmail
};
