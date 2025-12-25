import mongoose, { mongo } from "mongoose";

export const registerSchema = new mongoose.Schema({
    cognito_sub: { type: String, required: true, unique: true },

    firstName: {
        type: String,
        required: true
    },
    lastName: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true,
        unique : true,
    },
    phoneNumber: {
        type: Number,
        required: true,
        unique : true
    },
    password : {
        type : String,
        required : true,
    },
  profile_img: { type: String, required: false },

    country_id: { type: String, required: false },
    country_name: { type: String, required: false },
    state_id: { type: String, required: false },
    state_name: { type: String, required: false },
    city_id: { type: String, required: false },
    city_name: { type: String, required: false },
    emailVerified: { type: Boolean, default: false },
    mobileVerified: { type: Boolean, default: false },
    user_confirmation: { type: Boolean, default: false },
    status: {
        type: Number,
        required: true,
        enum: [1, 2, 3, 4],
        default: 1,
    },
})


const registerModel = mongoose.model("sales_register_model", registerSchema)
export default registerModel