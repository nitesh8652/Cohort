/**
 * User domain types (JSDoc). This is the single source of user types; do not
 * redefine them elsewhere — import them with `import("../types/user.js").X`.
 */

/**
 * Persisted user, mirroring `userSchema` in models/user.model.js.
 * `password` and `refreshToken` are `select: false` and only present when
 * explicitly selected.
 * @typedef {Object} User
 * @property {import("mongoose").Types.ObjectId} _id
 * @property {string} name
 * @property {string} email
 * @property {string} [password]
 * @property {string | null} [refreshToken]
 * @property {boolean} [emailVerified] `false` until verified; missing on accounts from before verification.
 * @property {{ codeHash: string, expiresAt: Date, attempts: number, sentAt: Date | null } | null} [emailVerification] Not loaded by default.
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * User document instance methods.
 * @typedef {Object} UserMethods
 * @property {(candidate: string) => Promise<boolean>} comparePassword
 */

/**
 * Hydrated Mongoose user document.
 * @typedef {import("mongoose").HydratedDocument<User, UserMethods>} UserDocument
 */

/**
 * @typedef {Object} RegisterInput
 * @property {string} name
 * @property {string} email
 * @property {string} password
 */

/**
 * @typedef {Object} LoginInput
 * @property {string} email
 * @property {string} password
 */

/**
 * Safe, client-facing user shape. Never contains password or refresh token.
 * @typedef {Object} PublicUser
 * @property {string} id
 * @property {string} name
 * @property {string} email
 * @property {boolean} emailVerified
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * @typedef {Object} TokenPair
 * @property {string} accessToken
 * @property {string} refreshToken
 */

/**
 * JWT payload carried by both access and refresh tokens.
 * @typedef {Object} TokenPayload
 * @property {string} id
 * @property {string} email
 */

export {};
