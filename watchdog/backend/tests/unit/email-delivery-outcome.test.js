const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createGmailEmailService } =
    require('../../src/services-shared/gmail-email.service');

const notificationService =
    require('../../src/modules/notifications/notification.service');

const users = require('../../src/repositories/user.repository');
const email = require('../../src/services-shared/email.service');

const message = {
    to: 'test@example.com',
    subject: 'Test',
    text: 'Test message'
};

function createService(request, compose = async () => ({
    message: Buffer.from('test MIME')
})) {
    return createGmailEmailService({
        gmailClientId: 'test-client',
        gmailClientSecret: 'test-secret',
        gmailRefreshToken: 'test-token',
        gmailSenderEmail: 'sender@example.com'
    }, {
        createOAuthClient: () => ({
            setCredentials() {},
            request
        }),
        createTransport: () => ({
            sendMail: compose
        })
    });
}

for (const [status, expected] of [
    [401, 'not-sent'],
    [429, 'not-sent'],
    [503, 'unknown'],
    [408, 'unknown']
]) {
    test(`Gmail HTTP ${status}: ${expected}`, async () => {
        const service = createService(async () => {
            throw Object.assign(new Error('Test error'), {
                response: { status }
            });
        });

        await assert.rejects(
            service.sendEmail(message),
            error => error.deliveryOutcome === expected
        );
    });
}

test('Network failure during Gmail request is uncertain', async () => {
    const service = createService(async () => {
        throw new Error('Network timeout');
    });

    await assert.rejects(
        service.sendEmail(message),
        error => error.deliveryOutcome === 'unknown'
    );
});

test('Failure before Gmail request is safe to retry', async () => {
    const service = createService(
        async () => assert.fail('Gmail request must not start'),
        async () => { throw new Error('MIME failure'); }
    );

    await assert.rejects(
        service.sendEmail(message),
        error => error.deliveryOutcome === 'not-sent'
    );
});

test('Missing Gmail message ID is uncertain', async () => {
    const service = createService(async () => ({ data: {} }));

    await assert.rejects(
        service.sendEmail(message),
        error => error.deliveryOutcome === 'unknown'
    );
});

for (const [outcome, expected] of [
    [null, 'sent'],
    ['not-sent', 'retryable'],
    ['unknown', 'uncertain']
]) {
    test(`Notification email returns ${expected}`, async t => {
        t.mock.method(users, 'findUserById', async () => ({
            email: 'test@example.com',
            emailNotificationsEnabled: true
        }));

        t.mock.method(email, 'sendEmail', async () => {
            if (outcome) {
                throw Object.assign(new Error('Simulated error'), {
                    deliveryOutcome: outcome
                });
            }
        });

        assert.equal(await notificationService.sendNotificationEmail({
            userId: 'test',
            type: 'SubscriptionBilling',
            title: 'Test',
            message: 'Test'
        }), expected);
    });
}

test('Disabled email notifications never send mail', async t => {
    t.mock.method(users, 'findUserById', async () => ({
        email: 'test@example.com',
        emailNotificationsEnabled: false
    }));

    const send = t.mock.method(email, 'sendEmail', async () => {});

    assert.equal(await notificationService.sendNotificationEmail({
        userId: 'test',
        title: 'Test',
        message: 'Test'
    }), 'skipped');

    assert.equal(send.mock.calls.length, 0);
});
