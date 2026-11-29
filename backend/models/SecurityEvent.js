
const mongoose = require("mongoose")

const securityEventSchema = new mongoose.Schema(
    {
        //User who performed or attempted the action.
        // Null is allowed when the request is unauthenticated.
        actorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
            immutable: true
        },

        // Type of security event.
        eventType: {
            type: String,
            required: true,
            enum: [
                "ROLE_CHANGE_REJECTED",
                "ROLE_CHANGE_SUCCEEDED",
                "USER_DELETE_REJECTED",
                "AUTHENTICATION_FAILED",
                "AUTHORIZATION_FAILED",
                "ADMIN_PASSWORD_RESET_REJECTED",
                "ADMIN_PASSWORD_RESET_REQUESTED",
                "COD_PAYMENT_COLLECTION_SUCCEEDED",
                "RAZORPAY_PAYMENT_SUCCEEDED",
                "RAZORPAY_PAYMENT_VERIFICATION_FAILED"
            ],
            immutable: true
        },

        // Account targeted by the attempted action, if applicable.
        targetUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
            immutable: true
        },

        //Brief explanation of the event.
        message: {
            type: String,
            required: true,
            trim: true,
            maxlength: 500,
            immutable: true
        },

        // Connects the event to the API request.
        requestId: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
            immutable: true
        }

    },
    {
        timestamps: true,
        versionKey: false
    }
)

// Find security events by actor and newest first.
securityEventSchema.index({ actorId: 1, createdAt: -1 })

// Find security events for a target account.
securityEventSchema.index({ targetUserId: 1, createdAt: -1 })

// Find events associated with an API request.
securityEventSchema.index({ requestId: 1 })

const SecurityEvent = mongoose.model(
    "SecurityEvent",
    securityEventSchema
)

module.exports = SecurityEvent