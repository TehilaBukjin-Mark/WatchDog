const { OAuth2Client } = require('google-auth-library');

const TEST_CLIENT_ID =
  'watchdog-e2e.apps.googleusercontent.com';

// Never enable this fixture outside an isolated test environment.
if (
  process.env.NODE_ENV !== 'test' ||
  process.env.GOOGLE_CLIENT_ID !== TEST_CLIENT_ID ||
  !/^mongodb:\/\/127\.0\.0\.1:27017\/watchdog_e2e_google_[a-f0-9]{32}$/
    .test(process.env.MONGO_URI || '')
) {
  throw new Error('Unsafe Google E2E environment');
}

OAuth2Client.prototype.verifyIdToken = async function ({
  idToken,
  audience,
}) {
  if (audience !== TEST_CLIENT_ID) {
    throw new Error('Invalid audience');
  }

  if (!idToken.startsWith('watchdog-e2e:')) {
    throw new Error('Invalid test credential');
  }

  const encoded = idToken.slice('watchdog-e2e:'.length);

  const payload = JSON.parse(
    Buffer.from(encoded, 'base64url').toString('utf8')
  );

  return {
    getPayload: () => payload,
  };
};