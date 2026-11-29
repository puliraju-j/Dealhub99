
const mongoose = require("mongoose")

const sellerSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true
        },

        storeName: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 100
        },

        businessDescription: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ""
        },

        contactPhone: {
            type: String,
            required: true,
            trim: true,
            match: /^[6-9]\d{9}$/
        },

        businessAddress: {
            type: String,
            required: true,
            trim: true,
            maxlength: 300
        },

        status: {
            type: String,
            enum: [
                "PENDING",
                "APPROVED",
                "REJECTED",
                "SUSPENDED"
            ],
            default: "PENDING",
            required: true
        },

        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        reviewedAt: {
            type: Date,
            default: null
        },

        rejectionReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
)

sellerSchema.index({ status: 1, createdAt: -1 })

module.exports = mongoose.model("Seller", sellerSchema)