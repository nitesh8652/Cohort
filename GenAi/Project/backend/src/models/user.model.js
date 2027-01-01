import bcrypt from "bcryptjs";
import mongoose from "mongoose";

const SALT_ROUNDS = 10;

/**
 * User schema. `password` and `refreshToken` are excluded from queries unless
 * explicitly selected.
 */
export const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 50 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: { type: String, required: true, minlength: 8, select: false },
    refreshToken: { type: String, default: null, select: false },
    // `false` until the email is verified. Accounts from before verification don't have it, and count as verified.
    emailVerified: { type: Boolean },
    emailVerification: {
      type: {
        codeHash: String, // keyed hash, never the code itself
        expiresAt: Date,
        attempts: Number, // wrong and right guesses at this code
        sentAt: Date, // `null` when the email failed, so a new code can be asked for at once
      },
      default: undefined,
      select: false,
    },
  },
  { timestamps: true },
);

/**
 * Hash the password with bcrypt whenever it is created or changed.
 */
userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

/**
 * Compare a plain-text candidate against the stored hash. The document must
 * have been loaded with `+password`.
 * @param {string} candidate Plain-text password.
 * @returns {Promise<boolean>} Whether the password matches.
 */
userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

/** @type {import("mongoose").Model<import("../types/user.js").User, {}, import("../types/user.js").UserMethods>} */
export const UserModel = mongoose.model("User", userSchema);
