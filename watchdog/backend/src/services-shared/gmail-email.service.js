const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');
const validator = require('validator');

function createGmailEmailService(config, dependencies = {}) {
    const {
        gmailClientId,
        gmailClientSecret,
        gmailRefreshToken,
        gmailSenderEmail
    } = config;

    if (![gmailClientId, gmailClientSecret, gmailRefreshToken, gmailSenderEmail]
        .every(value => typeof value === 'string' && value.trim())) {
        throw new Error('Gmail API configuration is missing');
    }

    const sender = gmailSenderEmail.trim();

    if (!validator.isEmail(sender)) {
        throw new Error('Invalid Gmail sender address');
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
            throw new Error('Invalid email recipient');
        }

        const recipient = to.trim();

        try {
            const message = await composer.sendMail({
                from: { name: 'WatchDog', address: sender },
                to: recipient,
                subject,
                text
            });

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

            throw new Error(
                'Gmail API send failed' +
                (Number.isInteger(status) ? ' (' + status + ')' : '')
            );
        }
    }

    return { sendEmail };
}

module.exports = { createGmailEmailService };
