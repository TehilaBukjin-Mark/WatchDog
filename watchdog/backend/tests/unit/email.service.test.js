const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const nodemailerPath = require.resolve('nodemailer');
const envPath = require.resolve('../../src/config/env');
const emailServicePath = require.resolve(
    '../../src/services-shared/email.service'
);

const originalNodemailerCache = require.cache[nodemailerPath];
const originalEnvCache = require.cache[envPath];
const originalEmailServiceCache = require.cache[emailServicePath];

const mockNodemailer = {};

const mockEnv = {
    smtpHost: 'smtp.example.com',
    smtpPort: 587,
    smtpUser: 'test-user',
    smtpPass: 'test-password',
    emailFrom: 'noreply@watchdog.app'
};

const EMAIL_DATA = {
    to: 'user@example.com',
    subject: 'Upcoming payment',
    text: 'Your subscription payment is approaching'
};

let emailService;

beforeEach(() => {
    for (const key of Object.keys(mockNodemailer)) {
        delete mockNodemailer[key];
    }

    mockEnv.smtpHost = 'smtp.example.com';
    mockEnv.smtpPort = 587;
    mockEnv.smtpUser = 'test-user';
    mockEnv.smtpPass = 'test-password';

    require.cache[nodemailerPath] = {
        id: nodemailerPath,
        filename: nodemailerPath,
        loaded: true,
        exports: mockNodemailer
    };

    require.cache[envPath] = {
        id: envPath,
        filename: envPath,
        loaded: true,
        exports: mockEnv
    };

    delete require.cache[emailServicePath];

    emailService = require(emailServicePath);
});

after(() => {
    if (originalNodemailerCache) {
        require.cache[nodemailerPath] = originalNodemailerCache;
    } else {
        delete require.cache[nodemailerPath];
    }

    if (originalEnvCache) {
        require.cache[envPath] = originalEnvCache;
    } else {
        delete require.cache[envPath];
    }

    if (originalEmailServiceCache) {
        require.cache[emailServicePath] = originalEmailServiceCache;
    } else {
        delete require.cache[emailServicePath];
    }
});


// Test 1: Successful email sending

test('sendEmail sends email using the configured SMTP transporter', async (t) => {
    const response = {
        accepted: [EMAIL_DATA.to],
        rejected: []
    };

    const mockSendMail = t.mock.fn(async () => response);

    mockNodemailer.createTransport = t.mock.fn(() => ({
        sendMail: mockSendMail
    }));

    const result = await emailService.sendEmail(EMAIL_DATA);

    assert.equal(
        mockNodemailer.createTransport.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNodemailer.createTransport.mock.calls[0].arguments,
        [{
            host: mockEnv.smtpHost,
            port: mockEnv.smtpPort,
            secure: false,
            auth: {
                user: mockEnv.smtpUser,
                pass: mockEnv.smtpPass
            }
        }]
    );

    assert.equal(mockSendMail.mock.callCount(), 1);

    assert.deepEqual(
        mockSendMail.mock.calls[0].arguments,
        [{
            from: mockEnv.emailFrom,
            ...EMAIL_DATA
        }]
    );

    assert.deepEqual(result, response);
});


// Test 2: Missing SMTP credentials

test('sendEmail rejects when SMTP credentials are missing', async (t) => {
    mockEnv.smtpUser = '';
    mockEnv.smtpPass = '';

    mockNodemailer.createTransport = t.mock.fn();

    await assert.rejects(
        () => emailService.sendEmail(EMAIL_DATA),
        {
            message: 'SMTP credentials are missing'
        }
    );

    assert.equal(
        mockNodemailer.createTransport.mock.callCount(),
        0
    );
});


// Test 3: SMTP provider failure

test('sendEmail propagates SMTP provider errors', async (t) => {
    const mockSendMail = t.mock.fn(async () => {
        throw new Error('SMTP provider unavailable');
    });

    mockNodemailer.createTransport = t.mock.fn(() => ({
        sendMail: mockSendMail
    }));

    await assert.rejects(
        () => emailService.sendEmail(EMAIL_DATA),
        {
            message: 'SMTP provider unavailable'
        }
    );

    assert.equal(mockSendMail.mock.callCount(), 1);
});


// Test 4: Recipient not accepted

test('sendEmail rejects when no recipient is accepted', async (t) => {
    const mockSendMail = t.mock.fn(async () => ({
        accepted: [],
        rejected: [EMAIL_DATA.to]
    }));

    mockNodemailer.createTransport = t.mock.fn(() => ({
        sendMail: mockSendMail
    }));

    await assert.rejects(
        () => emailService.sendEmail(EMAIL_DATA),
        {
            message: 'Email recipient was not accepted'
        }
    );

    assert.equal(mockSendMail.mock.callCount(), 1);
});
test('sendEmail rejects when SMTP host is missing', async (t) => {
    mockEnv.smtpHost = '';

    mockNodemailer.createTransport = t.mock.fn();

    await assert.rejects(
        () => emailService.sendEmail(EMAIL_DATA),
        {
            message: 'SMTP host is missing'
        }
    );

    assert.equal(mockNodemailer.createTransport.mock.callCount(), 0);
});

test('sendEmail sets secure=true when smtpPort is 465', async (t) => {
    mockEnv.smtpPort = 465;

    const mockSendMail = t.mock.fn(async () => ({
        accepted: [EMAIL_DATA.to],
        rejected: []
    }));

    mockNodemailer.createTransport = t.mock.fn(() => ({
        sendMail: mockSendMail
    }));

    await emailService.sendEmail(EMAIL_DATA);

    assert.equal(
        mockNodemailer.createTransport.mock.calls[0].arguments[0].secure,
        true
    );
});

test('routes email to Gmail API and reuses the provider', async (t) => {
    const gmailPath = require.resolve(
        '../../src/services-shared/gmail-email.service'
    );
    const originalCache = require.cache[gmailPath];

    const response = {
        messageId: 'gmail-test',
        accepted: [EMAIL_DATA.to],
        rejected: []
    };

    const sendEmail = t.mock.fn(async () => response);
    const createGmailEmailService = t.mock.fn(() => ({ sendEmail }));

    mockEnv.emailProvider = 'gmail-api';
    mockNodemailer.createTransport = t.mock.fn();

    require.cache[gmailPath] = {
        id: gmailPath,
        filename: gmailPath,
        loaded: true,
        exports: { createGmailEmailService }
    };

    try {
        assert.deepEqual(await emailService.sendEmail(EMAIL_DATA), response);
        assert.deepEqual(await emailService.sendEmail(EMAIL_DATA), response);

        assert.equal(createGmailEmailService.mock.callCount(), 1);
        assert.equal(sendEmail.mock.callCount(), 2);
        assert.deepEqual(sendEmail.mock.calls[0].arguments, [EMAIL_DATA]);
        assert.equal(mockNodemailer.createTransport.mock.callCount(), 0);
    } finally {
        delete mockEnv.emailProvider;

        if (originalCache) {
            require.cache[gmailPath] = originalCache;
        } else {
            delete require.cache[gmailPath];
        }
    }
});

test('rejects unsupported email providers', async (t) => {
    mockEnv.emailProvider = 'invalid-provider';
    mockNodemailer.createTransport = t.mock.fn();

    try {
        await assert.rejects(
            () => emailService.sendEmail(EMAIL_DATA),
            /Unsupported email provider/
        );

        assert.equal(mockNodemailer.createTransport.mock.callCount(), 0);
    } finally {
        delete mockEnv.emailProvider;
    }
});
