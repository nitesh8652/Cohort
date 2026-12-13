import Context from "../models/context.model.js";


//upsert context
export async function upsertContext(userId, context) {
    return await Context.findOneAndUpdate(
        { user: userId },
        { context: context },
        { upsert: true, new: true }
    );
}

export async function getContextByUserId(userId){
    return Context.findOne({ user: userId });
}