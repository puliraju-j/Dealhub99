const mongoose = require("mongoose")

const roles = ["user", "staff", "admin", "superadmin"]

const roleChangeLogSchema = new mongoose.Schema(
    {
        // The Super Admin who performed the change
        actorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true
        },

        // The account whose role was changed
        targetUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true

        },

        // Role before the change
        oldRole: {
            type: String,
            enum: roles,
            required: true,
            immutable: true
        },

        // Role after the change
        newRole: {
            type: String,
            enum: roles,
            required: true,
            immutable: true
        },

        // Why the change was approved
        reason: {
            type: String,
            required: true,
            trim: true,
            minlength: 3,
            maxlength: 500,
            immutable: true
        },

        //Helps connect the record to the original API request
        requestId: {
            type: String,
            required: true,
            immutable: true

        }
    },
    {
        timestamps: true,
        versionKey: false
    }
)

//Find a user's role-change history efficiently
roleChangeLogSchema.index({ targetUserId: 1, createdAt: -1})

// Find changes made by a particular Super Admin.
roleChangeLogSchema.index({ actorId: 1, createdAt: -1})
roleChangeLogSchema.index({ requestId: 1 }, { unique: true})

const RoleChangeLog = mongoose.model(
    "RoleChangeLog",
    roleChangeLogSchema
)

module.exports = RoleChangeLog