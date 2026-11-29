const mongoose = require("mongoose")

require("dotenv").config()

const User = require("../models/User")

// Promote an existing Admin account to Super Admin
const promoteSuperAdmin = async () => {
    let databaseConnected = false

    try{
        // 1. Check the database configuration
        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is missing from .env")
        }

        // 2. Connect to the database
        await mongoose.connect(process.env.MONGO_URI)
        databaseConnected = true

        console.log("MongoDB connected successfully")

        // 3. Identify the account to promote
        const superAdminEmail = "superadmin@gmail.com"

        const existingUser = await User.findOne({
            email: superAdminEmail
        })

        // 4. Make sure the account exists
        if (!existingUser) {
            throw new Error("Account not found")
        }

        // 5. Check the account's current role
        if (existingUser.role === "superadmin") {
            console.log(
                "Account is already a Super Admin. No changes made."
            )
            return
        }

        if (existingUser.role !== "admin") {
            throw new Error(
                "Only an existing Admin can be promoted by this script."
            )
        }

        // 6. Promote the existing Admin
        existingUser.role = "superadmin"
        await existingUser.save()

        console.log("Account promoted to Super Admin successfully.")

    } catch (error) {
       console.error("Super Admin promotion failed:", error.message)
       process.exitCode = 1

    }finally {
        // 7. Close the database connection
        if (databaseConnected) {
            try{
                await mongoose.disconnect()
                console.log("MongoDB disconnected successfully")
            } catch (error) {
                console.error(
                    "MongoDB disconnection failed:",
                    error.message
                )
                process.exitCode = 1
            }
        }
    }
}

promoteSuperAdmin()