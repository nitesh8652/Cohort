import Context from "../models/context.model.js";
import { FactModel, MAX_HISTORY } from "../models/fact.model.js";

/**
 * @typedef {import("../types/fact.js").Fact} Fact
 * @typedef {import("../types/fact.js").FactVersion} FactVersion
 * @typedef {string | import("mongoose").Types.ObjectId} Id
 */

/** @param {Id} userId @returns {Promise<Fact[]>} The user's facts, oldest first, without removed ones. Plain objects. */
export async function listFacts(userId) {
  return FactModel.find({ user: userId, removedAt: null }).sort({ _id: 1 }).lean().exec();
}

/** @param {Id} userId @returns {Promise<Fact[]>} Facts the model removed. Plain objects. */
export async function listRemovedFacts(userId) {
  return FactModel.find({ user: userId, removedAt: { $ne: null } }).sort({ removedAt: -1 }).lean().exec();
}

/**
 * @param {Id} userId
 * @param {FactVersion[]} versions
 * @returns {Promise<Fact[]>}
 */
export async function createFacts(userId, versions) {
  return FactModel.insertMany(versions.map((version) => ({ ...version, user: userId })));
}

/**
 * Give a fact a new text and keep the old one in its history.
 * @param {Fact} fact As it was read.
 * @param {FactVersion} version
 * @returns {Promise<boolean>} `false` if the fact was changed or removed since it was read, e.g. from another chat.
 */
export async function replaceFact({ _id, user, text, savedAt, savedBy, conversation }, version) {
  const { matchedCount } = await FactModel.updateOne(
    { _id, user, text, savedAt, removedAt: null },
    { $set: version, $push: { history: { $each: [{ text, savedAt, savedBy, conversation }], $slice: -MAX_HISTORY } } },
  ).exec();
  return matchedCount === 1;
}

/**
 * Give a fact a new text and forget the old ones, as the user may be taking something out.
 * @param {Id} factId
 * @param {Id} userId Expected owner.
 * @param {FactVersion} version
 * @returns {Promise<boolean>} `false` if there is no such fact.
 */
export async function overwriteFact(factId, userId, version) {
  const { matchedCount } = await FactModel.updateOne(
    { _id: factId, user: userId, removedAt: null },
    { $set: { ...version, history: [] } },
  ).exec();
  return matchedCount === 1;
}

/**
 * Remove a fact, so that it can still be restored for a while.
 * @param {Id} factId
 * @param {Id} userId Expected owner.
 * @returns {Promise<boolean>} `false` if there is no such fact.
 */
export async function removeFact(factId, userId) {
  const { matchedCount } = await FactModel.updateOne(
    { _id: factId, user: userId, removedAt: null },
    { $set: { removedAt: new Date() } },
  ).exec();
  return matchedCount === 1;
}

/**
 * @param {Id} factId
 * @param {Id} userId Expected owner.
 * @returns {Promise<boolean>} `false` if there is no such removed fact.
 */
export async function restoreFact(factId, userId) {
  const { matchedCount } = await FactModel.updateOne(
    { _id: factId, user: userId, removedAt: { $ne: null } },
    { $set: { removedAt: null } },
  ).exec();
  return matchedCount === 1;
}

/**
 * Delete a fact and its history for good.
 * @param {Id} factId
 * @param {Id} userId Expected owner.
 * @returns {Promise<boolean>} `false` if there is no such fact.
 */
export async function deleteFact(factId, userId) {
  const { deletedCount } = await FactModel.deleteOne({ _id: factId, user: userId }).exec();
  return deletedCount === 1;
}

/**
 * Take the user's memory from before facts, which was one text. Only one caller gets it.
 * @param {Id} userId
 * @returns {Promise<{ context: string, updatedAt?: Date } | null>}
 */
export async function claimOldMemory(userId) {
  return Context.findOneAndUpdate({ user: userId, movedAt: null }, { $set: { movedAt: new Date() } }, { timestamps: false }).lean().exec();
}

/** Give the old memory back, so that it is tried again. @param {Id} userId */
export async function releaseOldMemory(userId) {
  await Context.updateOne({ user: userId }, { $set: { movedAt: null } }, { timestamps: false }).exec();
}
