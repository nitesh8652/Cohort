import mongoose from "mongoose";

const contextSchema = new mongoose.Schema({
    user:{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required:true,
        unique:true
    },
    context: {
        type:String,
        required:true
    }
},{
    timestamps:true
})

const Context = mongoose.model("Context", contextSchema)
export default Context