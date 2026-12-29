import { UsageModel } from "../models/usage.model.js";

/** @typedef {string | import("mongoose").Types.ObjectId} Id */

const DUPLICATE_KEY = 11000;

/**
 * Add to what a user has used, in one step so that messages sent at once are all counted.
 * @param {{ user: Id, model: string, day: string }} key
 * @param {number} amount Negative to give some back.
 * @param {Date} expiresAt When the record may be deleted.
 * @returns {Promise<number>} The new total.
 */
export async function addUsage(key, amount, expiresAt) {
  const add = () =>
    UsageModel.findOneAndUpdate(
      key,
      { $inc: { used: amount }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: "after" },
    )
      .lean()
      .exec();
  try {
    return (await add()).used;
  } catch (error) {
    // Two first messages of the day both tried to create the record. Now it exists.
    if (error?.code !== DUPLICATE_KEY) throw error;
    return (await add()).used;
  }
}

/**
 * @param {Id} userId
 * @param {string} day
 * @returns {Promise<{ model: string, used: number }[]>} Only models used that day.
 */
export async function findUsage(userId, day) {
  return UsageModel.find({ user: userId, day }).lean().exec();
}
