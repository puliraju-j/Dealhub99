

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });

const mongoose = require("mongoose")
const bcrypt = require("bcrypt")

const connectDB = require("../config/db")
const User = require("../models/User")

const migrateLegacyUser = async () => {
    try {
        await connectDB()

        const users = await User.find().select("+password")

        let rolesUpdated = 0
        let passwordsHashed = 0
        let skippedPasswords = 0

        for (const user of users) {
            let changed = false

            // Existing accounts without a role become normal users.
            if (!user.role) {
                user.role = "user"
                rolesUpdated++
                changed = true
            }

            // Never hash an existing bcrypt password again
            const isBcryptHash =
                typeof user.password === "string" &&
                /^\$2[aby]\d{2}\$/.test(user.password)

                if (
                    typeof user.password === "string" &&
                    user.password.length > 0 &&
                    !isBcryptHash
                ) {
                    user.password = await bcrypt.hash(user.password, 12)
                    passwordsHashed++
                    changed = true
                } else if (!user.password) {
                    skippedPasswords++
                }

                if (changed) {
                    await user.save()
                }
        }

        console.log("Legecy account migration completed.")
        console.log("Roles assigned:", rolesUpdated)
        console.log("Passwords hashed:", passwordsHashed)
        console.log("Accounts with missing passwords:", skippedPasswords)

    } catch (error) {
        console.error("Legacy migration failed:", error.message)
        process.exitCode = 1
    } finally {
        await mongoose.disconnect()
    }
}

migrateLegacyUser()