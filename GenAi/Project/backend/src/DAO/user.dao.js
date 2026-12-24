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
  return UserModel.create(input);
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


