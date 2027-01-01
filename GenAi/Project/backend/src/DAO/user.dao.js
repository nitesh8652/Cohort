import { UserModel } from "../models/user.model.js";

/**
 * @typedef {import("../types/user.js").UserDocument} UserDocument
 * @typedef {import("../types/user.js").RegisterInput} RegisterInput
 */

/**
 * Create and persist a new user. The password is hashed by the model hook.
 * @param {RegisterInput} input Validated registration data.
 * @returns {Promise<UserDocument>} The created user document.
 */
export async function createUser(input) {
  return UserModel.create({ ...input, emailVerified: false });
}

/**
 * Find a user by id, including their email verification code.
 * @param {string | import("mongoose").Types.ObjectId} id User id.
 * @returns {Promise<UserDocument | null>}
 */
export async function findUserWithVerification(id) {
  return UserModel.findById(id).select("+emailVerification").exec();
}

/**
 * Store a new verification code, replacing the earlier one.
 * @param {string | import("mongoose").Types.ObjectId} id User id.
 * @param {{ codeHash: string, expiresAt: Date, attempts: number, sentAt: Date }} record
 * @returns {Promise<void>}
 */
export async function saveVerificationCode(id, record) {
  await UserModel.findByIdAndUpdate(id, { emailVerification: record }).exec();
}

/** Record that the code's email wasn't sent, so a new one can be asked for at once. */
export async function markVerificationEmailFailed(id) {
  await UserModel.findByIdAndUpdate(id, { "emailVerification.sentAt": null }).exec();
}

/**
 * Use up one guess at the code, unless none are left. Atomic, so parallel
 * requests can't guess more often.
 * @param {string | import("mongoose").Types.ObjectId} id User id.
 * @param {number} maxAttempts
 * @returns {Promise<UserDocument | null>} The user with their code, or `null` when there is no code or no guess left.
 */
export async function claimVerificationAttempt(id, maxAttempts) {
  return UserModel.findOneAndUpdate(
    { _id: id, "emailVerification.attempts": { $lt: maxAttempts } },
    { $inc: { "emailVerification.attempts": 1 } },
    { returnDocument: "after" },
  )
    .select("+emailVerification")
    .exec();
}

/**
 * Mark the email verified and delete the code.
 * @param {string | import("mongoose").Types.ObjectId} id User id.
 * @returns {Promise<UserDocument | null>} The updated user.
 */
export async function markEmailVerified(id) {
  return UserModel.findByIdAndUpdate(id, { emailVerified: true, emailVerification: null }, { returnDocument: "after" }).exec();
}

/**
 * Find a user by email, including the password hash for credential checks.
 * @param {string} email Normalized email address.
 * @returns {Promise<UserDocument | null>} The user, or `null` if none exists.
 */
export async function findUserByEmail(email) {
  return UserModel.findOne({ email: email.toLowerCase() }).select("+password").exec();
}

/**
 * Find a user by id (without secrets).
 * @param {string} id User id.
 * @returns {Promise<UserDocument | null>} The user, or `null` if none exists.
 */
export async function findUserById(id) {
  return UserModel.findById(id).exec();
}

/**
 * Find a user by id, including the stored refresh token.
 * @param {string} id User id.
 * @returns {Promise<UserDocument | null>} The user, or `null` if none exists.
 */
export async function findUserByIdWithRefreshToken(id) {
  return UserModel.findById(id).select("+refreshToken").exec();
}

/**
 * Persist the user's current refresh token.
 * @param {string | import("mongoose").Types.ObjectId} id User id.
 * @param {string} refreshToken The newly issued refresh token.
 * @returns {Promise<UserDocument | null>} The updated user, or `null` if none exists.
 */
export async function updateRefreshToken(id, refreshToken) {
  return UserModel.findByIdAndUpdate(id, { refreshToken }, { returnDocument: "after" }).exec();
}

/**
 * Remove the user's stored refresh token, invalidating their session.
 * @param {string | import("mongoose").Types.ObjectId} id User id.
 * @returns {Promise<UserDocument | null>} The updated user, or `null` if none exists.
 */
export async function clearRefreshToken(id) {
  return UserModel.findByIdAndUpdate(id, { refreshToken: null }, { returnDocument: "after" }).exec();
}


