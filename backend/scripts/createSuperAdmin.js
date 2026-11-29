const mongoose = require("mongoose")
const bcrypt = require("bcrypt")
require("dotenv").config()

const User = require("../models/User")

const createSuperAdmin = async () => {
    let databaseConnected = false

    try {
        //Validate required environment variables
        if(!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is missing from .env")
        }

        if (!process.env.SUPER_ADMIN_PASSWORD) {
            throw new Error("SUPER_ADMIN_PASSWORD is missing from .env")
        }

        //Connect to MongoDB
        await mongoose.connect(process.env.MONGO_URI)
        databaseConnected = true
        console.log("MongoDB connected successfully")

        //Define the superadmin account details
        const superAdminEmail = "superadmin@gmail.com"
        const superAdminName = "Super Admin"
        const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD

        //Check whether this email already exists
        const existingUser = await User.findOne({ email: superAdminEmail })

        if (existingUser) {
            if(existingUser.role === "superadmin"){
                console.log("Superadmin already exists. No changes made.")
                return
            }

            if (existingUser.role === "admin") {
                throw new Error(
                    "An admin already uses this email. Verify the account, then use the promotion script if appropriate."
                )
            }

            throw new Error(
                "This email already belongs to a non-admin user. No changes made."
            )
        }

        //Hash the password before saving it
        const hashedSuperAdminPassword = await bcrypt.hash(superAdminPassword, 12)

        //Create the superadmin account
        await User.create({
            name: superAdminName,
            email: superAdminEmail,
            password: hashedSuperAdminPassword,
            role: "superadmin"
        })

        console.log("Super-admin created successfully.")

    } catch (error) {
        console.error("Super-admin setup failed:", error.message)
        process.exitCode = 1
    }finally{
        //Close the database connection

        if(databaseConnected){
            try {
                await mongoose.disconnect()
                console.log("mongoDB disconnected successfully")
            } catch (error) {
                console.error(
                    "MongoDB disconnection failed:", error.message
                )
                process.exitCode = 1
            }
        }
    }
}

createSuperAdmin()