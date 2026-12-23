const { OAuth2Client } = require('google-auth-library');
const env = require('../config/env');
const { AppError } = require('../utils/AppError');

const googleClient = new OAuth2Client();

const invalidCredential = () =>
  new AppError(
    401,
    'INVALID_GOOGLE_CREDENTIAL',
    'Google authentication failed. Please try again.'
  );

const verifyGoogleCredential = async (credential) => {
  if (!env.googleClientId) {
    throw new AppError(
      503,
      'GOOGLE_AUTH_UNAVAILABLE',
      'Google authentication is currently unavailable'
    );
  }

  if (
    typeof credential !== 'string' ||
    !credential.trim() ||
    credential.length > 10000
  ) {
    throw invalidCredential();
  }

  let payload;

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential.trim(),
      audience: env.googleClientId,
    });

    payload = ticket.getPayload();
  } catch {
    throw invalidCredential();
  }

  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    !payload.sub.trim() ||
    typeof payload.email !== 'string' ||
    !payload.email.trim() ||
    payload.email_verified !== true
  ) {
    throw invalidCredential();
  }

  const email = payload.email.toLowerCase().trim();

  // Google is authoritative for Gmail and verified Workspace addresses.
  const isAuthoritativeEmail =
    email.endsWith('@gmail.com') ||
    (typeof payload.hd === 'string' && Boolean(payload.hd.trim()));

  if (!isAuthoritativeEmail) {
    throw new AppError(
      403,
      'GOOGLE_EMAIL_VERIFICATION_REQUIRED',
      'Please use a Gmail or Google Workspace account'
    );
  }

  const rawName =
    typeof payload.name === 'string'
      ? payload.name.trim()
      : '';

  const name =
    rawName.length >= 2
      ? rawName.slice(0, 100)
      : 'Google User';

  return {
    googleId: payload.sub,
    email,
    name,
  };
};

module.exports = {
  verifyGoogleCredential,
};