
const mongoose = require("mongoose")

const roleManagementStateSchema = new mongoose.Schema(
    {
        // A single shared document coordinates role-management operations.
        _id: {
            type: String,
            default: "global"
        },

        //Incremented whenever a role-management operation completes.
        version: {
            type: Number,
            default: 0,
            min: 0
        },

        locked: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
)

const RoleManagementState = mongoose.model(
    "RoleManagementState",
    roleManagementStateSchema
)

module.exports = RoleManagementState