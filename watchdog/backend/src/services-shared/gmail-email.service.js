const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');
const validator = require('validator');
const { markEmailOutcome } = require('../utils/email-delivery-outcome');

function createGmailEmailService(config, dependencies = {}) {
    const {
        gmailClientId,
        gmailClientSecret,
        gmailRefreshToken,
        gmailSenderEmail
    } = config;

    if (![gmailClientId, gmailClientSecret, gmailRefreshToken, gmailSenderEmail]
        .every(value => typeof value === 'string' && value.trim())) {
        throw markEmailOutcome(new Error('Gmail API configuration is missing'), 'not-sent');
    }

    const sender = gmailSenderEmail.trim();

    if (!validator.isEmail(sender)) {
        throw markEmailOutcome(new Error('Invalid Gmail sender address'), 'not-sent');
    }

    const createClient = dependencies.createOAuthClient ||
        (options => new OAuth2Client(options));

    const createTransport = dependencies.createTransport ||
        (options => nodemailer.createTransport(options));

    const client = createClient({
        clientId: gmailClientId,
        clientSecret: gmailClientSecret
    });

    client.setCredentials({
        refresh_token: gmailRefreshToken
    });

    const composer = createTransport({
        streamTransport: true,
        buffer: true,
        newline: 'windows',
        disableFileAccess: true,
        disableUrlAccess: true
    });

    async function sendEmail({ to, subject, text }) {
        if (typeof to !== 'string' || !validator.isEmail(to.trim())) {
            throw markEmailOutcome(new Error('Invalid email recipient'), 'not-sent');
        }

        const recipient = to.trim();

        let requestStarted = false;

        try {
            const message = await composer.sendMail({
                from: { name: 'WatchDog', address: sender },
                to: recipient,
                subject,
                text
            });

            requestStarted = true;
            const response = await client.request({
                url: 'https://gmail.googleapis.com/gmail/v1/users/' +
                    encodeURIComponent(sender) + '/messages/send',
                method: 'POST',
                data: {
                    raw: message.message.toString('base64url')
                },
                timeout: 15000,
                retry: false
            });

            if (!response.data?.id) {
                throw new Error('Missing Gmail message ID');
            }

            return {
                messageId: response.data.id,
                accepted: [recipient],
                rejected: []
            };
        } catch (error) {
            const status = error.response?.status;

            const rejected = [400, 401, 403, 404, 429].includes(status);
            const outcome = !requestStarted || rejected
                ? 'not-sent'
                : 'unknown';

            throw markEmailOutcome(
                new Error(
                    'Gmail API send failed' +
                    (Number.isInteger(status) ? ' (' + status + ')' : '')
                ),
                outcome
            );
        }
    }

    return { sendEmail };
}

module.exports = { createGmailEmailService };
