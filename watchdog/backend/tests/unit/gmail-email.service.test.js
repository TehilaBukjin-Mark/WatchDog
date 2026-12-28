const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGmailEmailService } = require(
    '../../src/services-shared/gmail-email.service'
);

const CONFIG = {
    gmailClientId: 'test-client',
    gmailClientSecret: 'test-secret',
    gmailRefreshToken: 'test-token',
    gmailSenderEmail: 'sender@gmail.com'
};

const EMAIL = {
    to: 'recipient@example.com',
    subject: 'Upcoming payment',
    text: 'Your subscription payment is approaching'
};

function setup(t, response = { data: { id: 'message-123' } }) {
    const client = {
        setCredentials: t.mock.fn(),
        request: t.mock.fn(async () => response)
    };

    const message = Buffer.from('Test MIME message');

    const sendMail = t.mock.fn(async () => ({ message }));

    const dependencies = {
        createOAuthClient: t.mock.fn(() => client),
        createTransport: t.mock.fn(() => ({ sendMail }))
    };

    return { client, message, sendMail, dependencies };
}

test('Gmail provider sends a correctly composed message', async (t) => {
    const { client, message, sendMail, dependencies } = setup(t);

    const service = createGmailEmailService(CONFIG, dependencies);
    const result = await service.sendEmail(EMAIL);

    assert.deepEqual(client.setCredentials.mock.calls[0].arguments, [
        { refresh_token: CONFIG.gmailRefreshToken }
    ]);

    assert.deepEqual(sendMail.mock.calls[0].arguments[0], {
        from: { name: 'WatchDog', address: CONFIG.gmailSenderEmail },
        ...EMAIL
    });

    const request = client.request.mock.calls[0].arguments[0];

    assert.equal(request.method, 'POST');
    assert.equal(request.url,
        'https://gmail.googleapis.com/gmail/v1/users/sender%40gmail.com/messages/send');
    assert.equal(request.data.raw, message.toString('base64url'));
    assert.equal(request.timeout, 15000);
    assert.equal(request.retry, false);

    assert.deepEqual(result, {
        messageId: 'message-123',
        accepted: [EMAIL.to],
        rejected: []
    });
});

test('Gmail provider requires all credentials', (t) => {
    const { dependencies } = setup(t);

    for (const key of Object.keys(CONFIG)) {
        assert.throws(
            () => createGmailEmailService(
                { ...CONFIG, [key]: '' },
                dependencies
            ),
            /configuration is missing/
        );
    }

    assert.equal(dependencies.createOAuthClient.mock.callCount(), 0);
});

test('Gmail provider rejects an invalid sender', (t) => {
    const { dependencies } = setup(t);

    assert.throws(
        () => createGmailEmailService(
            { ...CONFIG, gmailSenderEmail: 'invalid' },
            dependencies
        ),
        /Invalid Gmail sender address/
    );
});

test('Gmail provider rejects invalid or multiple recipients', async (t) => {
    const { client, sendMail, dependencies } = setup(t);
    const service = createGmailEmailService(CONFIG, dependencies);

    for (const to of ['invalid', 'a@example.com,b@example.com', '']) {
        await assert.rejects(
            () => service.sendEmail({ ...EMAIL, to }),
            /Invalid email recipient/
        );
    }

    assert.equal(client.request.mock.callCount(), 0);
    assert.equal(sendMail.mock.callCount(), 0);
});

test('Gmail provider rejects responses without a message ID', async (t) => {
    const { dependencies } = setup(t, { data: {} });
    const service = createGmailEmailService(CONFIG, dependencies);

    await assert.rejects(
        () => service.sendEmail(EMAIL),
        /Gmail API send failed/
    );
});

test('Gmail provider does not expose sensitive provider errors', async (t) => {
    const { client, dependencies } = setup(t);

    client.request = t.mock.fn(async () => {
        const error = new Error('Sensitive token: test-secret');
        error.response = { status: 503 };
        throw error;
    });

    const service = createGmailEmailService(CONFIG, dependencies);

    await assert.rejects(
        () => service.sendEmail(EMAIL),
        { message: 'Gmail API send failed (503)' }
    );

    assert.equal(client.request.mock.callCount(), 1);
});

test('Gmail provider supports Hebrew notifications using real MIME encoding', async (t) => {
    const { client, dependencies } = setup(t);

    delete dependencies.createTransport;

    const service = createGmailEmailService(CONFIG, dependencies);

    await service.sendEmail({
        ...EMAIL,
        subject: '\u05ea\u05d6\u05db\u05d5\u05e8\u05ea',
        text: '\u05ea\u05e9\u05dc\u05d5\u05dd \u05e7\u05e8\u05d5\u05d1'
    });

    const raw = client.request.mock.calls[0].arguments[0].data.raw;
    const mime = Buffer.from(raw, 'base64url').toString('utf8');

    assert.match(mime, /Subject: =\?UTF-8\?/i);
    assert.match(mime, /Content-Type: text\/plain;\s*charset=utf-8/i);
});
