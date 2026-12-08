const User = require('../models/user.model');

// prefix with + to explicitly include select: false fields when needed
const SECRET_FIELDS =
  '+passwordHash +resetPasswordToken +resetPasswordExpires +emailVerificationToken +emailVerificationExpires';

const normalizeEmail = (email) => {
  if (typeof email !== 'string') {
    return email;
  }
  return email.toLowerCase().trim();
};

const createUser = async (userData) => {
  const payload = {
    ...userData,
    email: normalizeEmail(userData.email),
  };
  // duplicate email (code 11000) bubbles up to the service layer (handle later in the service layer)
  // use toJSON() to exclude select: false fields
  const createdUser = await User.create(payload);
  return createdUser.toJSON();
};

// options.includeSecrets is a boolean that determines if the user's password hash, reset password token, email verification token, and email verification expires should be included in the query
const findUserById = async (userId, options = { includeSecrets: false }) => {
  const query = User.findById(userId);
  if (options.includeSecrets) {
    query.select(SECRET_FIELDS);
  }
  return query;
};

// options.includeSecrets is a boolean that determines if the user's password hash, reset password token, email verification token, and email verification expires should be included in the query
const findUserByEmail = async (email, options = { includeSecrets: false }) => {
  const query = User.findOne({ email: normalizeEmail(email) });
  if (options.includeSecrets) {
    query.select(SECRET_FIELDS);
  }
  return query;
};

const findUserByResetTokenHash = async (tokenHash) => {
    // guard against matching users with null token fields
    if (!tokenHash) {
      return null;
    }
    return User.findOne({ resetPasswordToken: tokenHash }).select(SECRET_FIELDS);
};
  
const findUserByEmailVerificationHash = async (tokenHash) => {
    // guard against matching users with null token fields
    if (!tokenHash) {
      return null;
    }
    return User.findOne({ emailVerificationToken: tokenHash }).select(SECRET_FIELDS);
};

const updateUserById = async (userId, updateFields) => {
  const fieldsToUpdate = { ...updateFields };
  // prevent mutating _id so existing subscription relations stay intact
  delete fieldsToUpdate._id;
  if (fieldsToUpdate.email !== undefined) {
    fieldsToUpdate.email = normalizeEmail(fieldsToUpdate.email);
  }
  if (fieldsToUpdate.pendingEmail !== undefined && fieldsToUpdate.pendingEmail !== null) {
    fieldsToUpdate.pendingEmail = normalizeEmail(fieldsToUpdate.pendingEmail);
  }
  return User.findByIdAndUpdate(
    userId,
    { $set: fieldsToUpdate },
    { new: true, runValidators: true }
  );
};

module.exports = {
  createUser,
  findUserById,
  findUserByEmail,
  findUserByResetTokenHash,
  findUserByEmailVerificationHash,
  updateUserById,
};