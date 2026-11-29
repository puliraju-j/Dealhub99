const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 80
    },

    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        maxlength: 254
    },

    password: {
        type: String,
        required: true,
        select: false
    },

    passwordResetToken: {
        type: String,
        select: false
    },

    passwordResetExpires: {
        type: Date,
        select: false
    },

    passwordChangedAt: {
        type: Date,
        select: false
    },

    addresses: [{
        fullName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 80
        },
        phone: {
            type: String,
            required: true,
            match: /^[6-9][0-9]{9}$/
        },
        addressLine1: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150
        },
        addressLine2: {
            type: String,
            trim:true,
            maxlength: 150,
            default: ""
        },
        city: {
            type: String,
            required: true,
            trim: true,
            maxlength: 60
        },
        state: {
            type: String,
            required: true,
            trim: true,
            maxlength: 60
        },
        pinCode: {
            type: String,
            required: true,
            match: /^[0-9]{6}$/
        },
        addressType: {
            type: String,
            enum: ["Home", "Work", "Other"],
            default: "Home"
        },
        isDefault: {
            type: Boolean,
            default: false
        }
    }],

    role: {
        type: String,
        enum: ["user", "staff", "admin", "superadmin"],
        default: "user",
        required: true
    }
},
{
    timestamps: true
}
);

const User = mongoose.model("User", userSchema);

module.exports = User;