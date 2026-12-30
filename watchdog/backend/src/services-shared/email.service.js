const nodemailer = require('nodemailer');
const env = require('../config/env');
const { markEmailOutcome } = require('../utils/email-delivery-outcome');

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
            try {
                gmailService = createGmailEmailService(env);
            } catch (error) {
                throw markEmailOutcome(error, 'not-sent');
            }
        }

        return gmailService.sendEmail({ to, subject, text });
    }

    if (provider !== 'nodemailer') {
        throw markEmailOutcome(new Error('Unsupported email provider'), 'not-sent');
    }

    let mailTransporter;

    try {
        mailTransporter = getTransporter();
    } catch (error) {
        throw markEmailOutcome(error, 'not-sent');
    }

    let result;

    try {
        result = await mailTransporter.sendMail({
            from: env.emailFrom,
            to,
            subject,
            text
        });
    } catch (error) {
        const notSent = error.code === 'EAUTH' ||
            error.command === 'CONN';

        throw markEmailOutcome(error, notSent ? 'not-sent' : 'unknown');
    }

    if (result.accepted.length === 0) {
        throw markEmailOutcome(
            new Error('Email recipient was not accepted'),
            'not-sent'
        );
    }


    return result;
}

module.exports = {
    sendEmail
};
