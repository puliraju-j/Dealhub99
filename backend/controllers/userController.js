
const mongoose = require("mongoose")
const User = require("../models/User")
const RoleChangeLog = require("../models/RoleChangeLog")
const SecurityEvent = require("../models/SecurityEvent")
const RoleManagementState = require("../models/RoleManagementState")

const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken")
const crypto = require("crypto")
const transporter = require("../config/mailer")



// Reusable validation constants and functions
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const allowedRoles = ["user", "staff", "admin", "superadmin"];

const MAX_PAGE_SIZE = 100;
const MIN_PASSWORD_LENGTH = 8

// Escape special characters before using user input in a regex.
const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// Generate a request ID for tracking and audit records.
const createRequestId = () => crypto.randomUUID()

// Record supplementary security events.
// RoleChangeLog is the mandatory audit record for successful role changes.
const recordSecurityEvent = async (
    { actorId = null,
      targetUserId = null,
      eventType,
      message,
      requestId
    }) => {
        try{
            await SecurityEvent.create({
                actorId,
                targetUserId,
                eventType,
                message,
                requestId
            })
        } catch (error) {
            console.error("Security event logging failed:", error.message)
        }
    }


// Compare requester and target IDs safely.
const canManageUser = (requester, targetUser) => {
    if (!requester || !targetUser) return false

    //Users can access their own profiles
    if (requester.id === targetUser._id.toString()) {
        return true
    }

    //Superadmin can manage other accounts
    if (requester.role === "superadmin") {
        return true
    }

    //Admin can manage non-superadmin accounts
    if (
        requester.role === "admin" &&
        ["staff", "user"].includes(targetUser.role)
    ) {
        return true
    }

    return false
}

// Update a shared document inside a transaction.
// This makes concurrent role-management operations contend on.
// The same MongoDB document, helping serialize critical changes.
const updateRoleManagementState = async (session) => {
    await RoleManagementState.updateOne(
        { _id: "global"},
        {
            $inc: { version: 1},
            $setOnInsert: { locked: false }
        },
        {
            upsert: true,
            session
        }
    )
}

// 1. Register a new user
// POST /api/users/register

const createUser = async (req, res) => {
    try {
        const { name, email, password } = req.body || {}

            if (
                typeof name !== "string" ||
                typeof email !== "string" ||
                typeof password !== "string" ||
                !name.trim() ||
                !email.trim() ||
                !password
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Name, email, and password are required"
                })
        }

        const normalizedEmail = email.trim().toLowerCase()

        if (!emailPattern.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address"
            })
        }

        if (password.length < MIN_PASSWORD_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`
            })
        }

        //prevent duplicate email registration
        const existingUser = await User.findOne({ email: normalizedEmail })

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered"
            })
        }

        const hashedPassword = await bcrypt.hash(password, 12)

        // Public registration must always create a normal user.
        // Never accept a role from req.body.
        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role: "user"
        })

        const userResponse = await User.findById(user._id).select("-password -addresses")
        return res.status(201).json({
            success: true,
            message: "User created successfully",
            user: userResponse
        })
    } catch (error) {
        console.error("Create user error:", error.message)

        //Handle duplicate-email database errors
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered"
            })
        }

        return res.status(500).json({
            success: false,
            message: "Failed to create user"
        })

    }
}

// get all users

// GET /api/users/get

const getUsers = async (req, res) => {
    try {

        //filter
        const filter = {}

        //search by name
        if (req.query.name !== undefined) {
            if (typeof req.query.name !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid name search"
                })
            }
            const nameSearch = req.query.name.trim()

            if (nameSearch) {
                filter.name = {
                    $regex: escapeRegex(nameSearch),
                    $options: "i"
                }
            }
        }


        //search by email
        if(req.query.email !== undefined) {
            if (typeof req.query.email !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid email search"
                })
            }

            const emailSearch = req.query.email.trim()

            if (emailSearch) {
                filter.email = {
                    $regex: escapeRegex(emailSearch),
                    $options: "i"
                }
            }
        }

        //filter role
        if (req.query.role !== undefined) {
          if (
            typeof req.query.role !== "string" ||
            !allowedRoles.includes(req.query.role)
          ) {
            return res.status(400).json({
                success: false,
                message: "Invalid role filter"
            })
        }
        filter.role = req.query.role
    }

    // Admins must not view superadmin accounts.
    if (req.user.role === "admin") {
        if (req.query.role === "superadmin") {
            return res.status(403).json({
                success: false,
                message: "Admins cannot view superadmin accounts"
            })
        }

        if (req.query.role === undefined) {
            filter.role = { $ne: "superadmin"}
        }
    }

        // Validate pagination values.
        const page = req.query.page === undefined
            ? 1
            : Number(req.query.page)

        const limit = req.query.limit === undefined
            ? 10
            : Number(req.query.limit)

        if (
            !Number.isSafeInteger(page) ||
            !Number.isSafeInteger(limit) ||
            page < 1 ||
            limit < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Page and limit must be positive integers"
            })
        }

        const safeLimit = Math.min(limit, MAX_PAGE_SIZE)
        const skip = (page - 1) * safeLimit

        if (!Number.isSafeInteger(skip)) {
        return res.status(400).json({
            success: false,
            message: "Invalid pagination values"
        })
        }

        if (
            req.query.sort !== undefined &&
            req.query.sort !== "asc" &&
            req.query.sort !== "desc"
        ) {
            return res.status(400).json({
                success: false,
                message: "Sort must be either asc or desc"
            })
        }

        const sort = req.query.sort === "desc" ? -1 : 1

        const totalUsers = await User.countDocuments(filter)

        const users = await User.find(filter)
            .select("-password -addresses")
            .sort({ name: sort, _id: 1 })
            .skip(skip)
            .limit(safeLimit)

        return res.status(200).json({
            success: true,
            count: users.length,
            totalUsers,
            currentPage: page,
            totalPages: Math.ceil(totalUsers / safeLimit),
            users
        });

    } catch (error) {
        console.error("Get users error: ", error.message);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch users"
        });
    }
};

// get user by id
// GET /api/users/:id


const getUserById = async (req, res) => {
    try {
        const { id } = req.params

        if  (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            })
        }
        const user = await User.findById(id).select("-password -addresses");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        //permission check
        if (!canManageUser(req.user, user)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to view this account"
            })
        }

        return res.status(200).json({
            success: true,
            user
        });

    } catch (error) {
        console.error("Get user error:",error.message);

         return res.status(500).json({
            success: false,
            message: "Failed to fetch user"
        });
    }
};

// update user
// PUT /api/users/:id

const updateUser = async (req, res) => {
    try {
        const { id } = req.params

        const allowedUpdateFields = ["name", "email"]

        if (
            !req.body ||
            typeof req.body !== "object" ||
            Array.isArray(req.body)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid update data"
            })
        }

        const unsupportedFields = Object.keys(req.body).filter(
            field => !allowedUpdateFields.includes(field)
        )

        if (unsupportedFields.length > 0) {
            return res.status(400).json({
                success: false,
                message: `Unsupported fields: ${unsupportedFields.join(", ")}`
            })
        }

        const { name, email } = req.body

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            })
        }

        //1. Find the targer user
        const targetUser = await User.findById(id)

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            })
        }

        // 2. Check permission
        if (!canManageUser(req.user, targetUser)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to update this account"
            })
        }

        // 3. Validate and prepare updates
        const updateData = {}
        //update name.
        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Name cannot be empty"
                })
            }

            updateData.name = name.trim()
        }

        //Update email
        if (email !== undefined) {
            if (typeof email !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid email address"
                })
            }

            const normalizedEmail = email.trim().toLowerCase()


            if (!emailPattern.test(normalizedEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Please enter a valid email address"
                })
            }

            const existingEmail = await User.findOne({
                email: normalizedEmail,
                _id: { $ne: id }
            })

            if (existingEmail) {
                return res.status(409).json({
                    success: false,
                    message: "Email is already registered"
                })
            }

            updateData.email = normalizedEmail
        }



         if (Object.keys(updateData).length === 0) {
            return res.status(400).json({
                success: false,
                message: "Provide at least one valid field to update"
            })
         }

         // Role is intentionally not accepted here.
         // Role changes must use the protected role-management endpoint.
         Object.assign(targetUser, updateData)

         await targetUser.save()

         // 5. Return user without password
         const updateUser = await User.findById(id).select("-password -addresses")

         return res.status(200).json({
            success: true,
            message: "User updated successfully",
            user: updateUser
         })

    } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({
                    success: false,
                    message: "Email is already registered"
                })
            }

            if (error.name === "ValidationError") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user details"
                })
            }

            console.error("Update user error:", error.message)

            return res.status(500).json({
                success: false,
                message: "Failed to update user"
            })
    }
}

// delete user


const deleteUser = async (req, res) => {
    const requestId = createRequestId()

    let session = null
    let outcome = null

    try {
        session = await mongoose.startSession()

        const { id } = req.params

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID",
                requestId
            })
        }

        await session.withTransaction(async () => {
            // Serialize critical role/deletion operations.
            await updateRoleManagementState(session)


        // 1. Find the target user
        const targetUser = await User.findById(id).session(session)

        if (!targetUser) {
            outcome = {
                status: 404,
                message: "User not found"
            }
            return
        }

        // 2. Check whether the requester can manage this account.
        if(!canManageUser(req.user, targetUser)) {
            outcome = {
                status: 403,
                message: "You do not have permission to delete this account"
            }
            return
        }

        // Prevent users from deleting own accounts through this endpoint.
        if (String(req.user.id) === String(targetUser._id)) {
            outcome = {
                status: 403,
                message: "You cannot delete your own account"
            }
            return
        }

        // 3. Prevent deleting the last superadmin
        if (targetUser.role === "superadmin") {
            const superAdminCount = await User.countDocuments({
                role: "superadmin"
            }).session(session)

            if(superAdminCount <= 1) {
               outcome = {
                status: 400,
                message: "Cannot delete the last superadmin"
               }
               return
            }
        }

        // 4.Delete the target user
        await User.deleteOne(
             { _id: targetUser._id },
             { session }
        )

        outcome ={
            status: 200,
            message: "User deleted successfully"
        }
        })

    // Send the response only after the transactio is complete.
    if (!outcome) {
        throw new Error("Delete operation completed without an outcome")
    }

    if (outcome.status !== 200) {

        // Record rejected deletion attempts as supplementary security events.

        if (
            outcome.status === 400 ||
            outcome.status === 403
        ){
            await recordSecurityEvent({
                actorId: req.user?.id || null,
                targetUserId: id,
                eventType: "USER_DELETE_REJECTED",
                message: outcome.message,
                requestId
            })
        }

        return res.status(outcome.status).json({
            success: false,
            message: outcome.message,
            requestId
        })
    }

    return res.status(200).json({
        success: true,
        message: outcome.message,
        requestId
    })

    } catch (error) {
        console.error("Delete user error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Failed to delete user",
            requestId
        })
    } finally {
        if (session) {
        await session.endSession()
        }
    }
}

//login user
//POST /api/users/login

const loginUser = async (req, res) =>{
    const requestId = createRequestId()

    try {
        const { email, password} = req.body || {}

        //input validation
        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password ) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            })
        }

        const normalizedEmail = email.trim().toLowerCase()

            if (!emailPattern.test(normalizedEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid email or password"
                })
            }

        // Explicitly select password because the User schema
        // should define password with select: false.
        const user = await User.findOne({
            email: normalizedEmail }).select("+password")

        if(!user){
            await recordSecurityEvent({
                eventType: "AUTHENTICATION_FAILED",
                message: "Login failed",
                requestId
            })

            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
                requestId
            })
        }

        const passwordMatch = await bcrypt.compare(
            password,
            user.password
        )

        if(!passwordMatch){
            await recordSecurityEvent({
                targetUserId: user._id,
                eventType: "AUTHENTICATION_FAILED",
                message: "Login failed",
                requestId
            })

            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
                requestId
            })
        }

        if (!process.env.JWT_SECRET) {
            console.error("JWT_SECRET is missing")

            return res.status(500).json({
                success: false,
                message: "Authentication server is not configured"
            })
        }

        const token = jwt.sign(
            { id: user._id, role: user.role },
            process.env.JWT_SECRET,
            {expiresIn: "1d"}
        )

        const userResponse = await User.findById(user._id).select("-password -addresses")

        return res.status(200).json({
            success: true,
            message: "Login successful!",
            token,
            user: userResponse
        })
    } catch (error) {
        console.error("Login error:", error.message)

        return res.status(500).json({
            success: false,
            message: "Login failed",
            requestId
        })

    }
}

// Change logged-in user's password
// POST /api/users/change-password

const changePassword = async (req, res) => {
    try {
        const {
            currentPassword,
            newPassword,
            confirmNewPassword
        } = req.body || {}

        // Validate required fields.
        if (
            typeof currentPassword !== "string" ||
            typeof newPassword !== "string" ||
            typeof confirmNewPassword !== "string" ||
            !currentPassword ||
            !newPassword ||
            !confirmNewPassword
        ) {
            return res.status(400).json({
                success: false,
                message: "All password fields are required"
            })
        }

        // Validate new password length.
        if (newPassword.length < MIN_PASSWORD_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long`
            })
        }

        // Confirm both new passwords match.
        if (newPassword !== confirmNewPassword) {
            return res.status(400).json({
                success: false,
                message: "New password and confirmation do not match"
            })
        }

        // Find the currently authenticated user.
        // Explicitly select password because it should be select:false.
        const user = await User.findById(req.user.id).select("+password")

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            })
        }

        // Verify the current password.
        const currentPasswordMatch = await bcrypt.compare(
            currentPassword,
            user.password
        )

        if (!currentPasswordMatch) {
            return res.status(401).json({
                success: false,
                message: "Current password is incorrect"
            })
        }

        // Prevent reusing the current password.
        if (currentPassword === newPassword) {
            return res.status(400).json({
                success: false,
                message: "New password must be different from the current password"
            })
        }

        // Hash the new password.
        const hashedPassword = await bcrypt.hash(newPassword, 12)

        user.password = hashedPassword
        user.passwordChangedAt = new Date()

        // Invalidate any outstanding passsword reset token.
        user.passwordResetToken = undefined
        user.passwordResetExpires = undefined

        await user.save()

        return res.status(200).json({
            success: true,
            message: "Password changed successfully. Please log in again."
        })

    } catch (error) {
        console.error("Change password error:", error.message)

        return res.status(500).json({
            success: false,
            message: "Unable to change password"
        })
    }
}

// Admin-initiated password reset
// POST /api/users/:id/admin-reset-password

const adminResetPassword = async (req, res) => {
    const requestId = createRequestId()

    try{
        const { id } = req.params

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            })
        }

        // Only admins and superadmins can initiate this action.
        if (!["admin", "superadmin"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission",
                requestId
            })
        }

        // Prevent using this endpoint on your own account.
        if (String(req.user.id) === String(id)) {
            return res.status(403).json({
                success: false,
                message: "Use the change-password endpoint for your own account",
                requestId
            })
        }

        const targetUser = await User.findById(id)

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: "User not found",
                requestId
            })
        }

        // Admin can manage user/staff.
        // Superadmin can manage user/staff/admin.
        const allowedTargetRoles = req.user.role === "superadmin"
            ? ["user", "staff", "admin"]
            : ["user", "staff"]

        if (!allowedTargetRoles.includes(targetUser.role)) {
            await recordSecurityEvent({
                actorId: req.user.id,
                targetUserId: targetUser._id,
                eventType: "ADMIN_PASSWORD_RESET_REJECTED",
                message: "Password reset not permitted for target role",
                requestId
            })

            return res.status(403).json({
                success: false,
                message: "You cannot reset the password for this account",
                requestId
            })
        }

        // Generate a secure reset token.
        const resetToken = crypto.randomBytes(32).toString("hex")

        const hashedToken = crypto
                .createHash("sha256")
                .update(resetToken)
                .digest("hex")

            targetUser.passwordResetToken = hashedToken
            targetUser.passwordResetExpires = Date.now() + 10 * 60 * 1000

            await targetUser.save()

            const resetUrl =
                `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`

            try {
                await transporter.sendMail({
                    from: process.env.EMAIL_USER,
                    to: targetUser.email,
                    subject: "DealHub99 Password Reset",
                    text: `An administrator requested a password reset for your account. Use this link within 10 minutes: ${resetUrl}`,
                    html: `
                        <h2>DealHub99 Password Reset</h2>
                        <p>An administarator requested a password reset for your account.</p>
                        <p><a href="${resetUrl}">Reset Password</a></p>
                        <p>If you did not expect this, contact DealHub99 support.</p>
                    `
                })
            } catch (emailError) {
                targetUser.passwordResetToken = undefined
                targetUser.passwordResetExpires = undefined
                await targetUser.save()

                throw emailError
            }

            await recordSecurityEvent({
                actorId: req.user.id,
                targetUserId: targetUser._id,
                eventType: "ADMIN_PASSWORD_RESET_REQUESTED",
                message: "Aadministrative password reset email sent",
                requestId
            })

            return res.status(200).json({

                success: true,
                message: "Password reset email sent successfully",
                requestId
            })
        } catch (error) {
            console.error("Admin password reset error:", error.message)

            return res.status(500).json({
                success: false,
                message: "Unable to send password reset email",
                requestId
            })
    }

}

// Get logged-in user's profile
// GET /api/ users/profile

const getProfile = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select("-password -addresses");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Profile fetched successfully",
            user
        });

    } catch (error) {
        console.error("Get profile error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch profile"
        });
    }
};

// admin dashboard test endpoint
// GET /api/users/admin

const adminController = (req, res) => {
    return res.status(200).json({
        success: true,
        message: "Welcome Admin !"
    });
};

//update a user's role
// PUT /api/users/:id/role
// Superadmin only

const updateUserRole = async (req, res) => {
    const requestId = createRequestId()

    let session = null
    let outcome = null

    try {

        session = await mongoose.startSession()

        // Only superadmins can change roles.
        // Check superadmin permission in the controller too.
        // Route middleware should also enforce this.
        if (!req.user || req.user.role !== "superadmin") {
            await recordSecurityEvent({
               actorId: req.user?.id || null,
               eventType: "AUTHORIZATION_FAILED",
               message: "Unauthorized role-change attempt",
               requestId
          })

            return res.status(403).json({
                success: false,
                message: "Only superadmins can change user roles",
                requestId
            })
        }

        const { id } = req.params
        const { role,reason } = req.body || {}

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID",
                requestId
            })
        }

        if (
            typeof role !== "string" ||
            !allowedRoles.includes(role)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid role",
                requestId
            })
        }

        if (
            typeof reason !== "string" ||
            reason.trim().length < 3 ||
            reason.trim().length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "A reason of 3 to 500 characters is required",
                requestId
            })
        }


        //Prevent changes to the actor's own role.
        if (String(req.user.id) === String(id)) {
            await recordSecurityEvent({
                actorId: req.user.id,
                targetUserId: id,
                eventType: "ROLE_CHANGE_REJECTED",
                message: "Attempted to change own role",
                requestId
        })

            return res.status(403).json({
                success: false,
                message: "You cannot change your own role",
                requestId
            })
        }

        await session.withTransaction(async () => {
            // Serialize role changes and usr deletions.
            await updateRoleManagementState(session)

            const targetUser = await User.findById(id).session(session)

            if (!targetUser) {
                outcome = {
                    status: 404,
                    message: "User not found"
                }
                return
            }

            if (targetUser.role === role) {
                outcome = {
                    status: 200,
                    message: "User already has this role",
                    unchanged: true
                }
                return
            }

            const oldRole = targetUser.role

            // Never demote the final superadmin.
            if (
                oldRole === "superadmin" &&
                role !== "superadmin"
            ) {
                const superAdminCount = await User.countDocuments({
                    role: "superadmin"
                }).session(session)

                if (superAdminCount <= 1) {
                    outcome = {
                        status: 400,
                        message: "Cannot demote the last superadmin"
                    }
                    return
                }
            }

            // Update the user's role.
            targetUser.role = role

            await targetUser.save({ session })

            // Record the role change in the same transaction.
            // If this audit record fails, the role change is rolled back.
            await RoleChangeLog.create([{
                actorId: req.user.id,
                targetUserId: targetUser._id,
                oldRole,
                newRole: role,
                reason: reason.trim(),
                requestId
            }],
            { session }
        )

        outcome = {
            status: 200,
            message: "User role updated successfully",
            changed: true
        }

        })

        if (!outcome) {
            throw new Error("Role update operation completed without an outcome")
        }

        if (outcome.status !== 200) {
            if (outcome.status === 400) {
                await recordSecurityEvent({
                    actorId: req.user.id,
                    targetUserId: id,
                    eventType: "ROLE_CHANGE_REJECTED",
                    message: outcome.message,
                    requestId
                })
            }

            return res.status(outcome.status).json({
                success: false,
                message: outcome.message,
                requestId
            })
        }

        // Supplementary event log after the mandatory audit transaction.
        if (outcome.changed) {
            await recordSecurityEvent({
                actorId: req.user.id,
                targetUserId: id,
                eventType: "ROLE_CHANGE_SUCCEEDED",
                message: outcome.message,
                requestId
            })
        }

        const updatedUser = await User.findById(id).select("-password -addresses")
        return res.status(200).json({
            success: true,
            message: outcome.message,
            user: updatedUser,
            requestId
        })
        } catch (error) {
            console.error("Update user role error:", error.message)
            return res.status(500).json({
                success: false,
                message: "Failed to update user role",
                requestId
            })
        } finally {
            if (session) {
            await session.endSession()
            }
        }
    }

// POST /api/users/forgot-password
const forgotPassword = async (req, res) => {
    try {
        const { email } = req.body || {}

        if (typeof email !== "string" || !email.trim()) {
            return res.status(400).json({
                success: false,
                message: "Please provide your registered email"
            })
        }

        const normalizedEmail = email.trim().toLowerCase()

        const user = await User.findOne({
            email: normalizedEmail
        })

        // Always return the same message whethet the account exists or not.
        const responseMessage =
        "If an account exists with this email, a password reset link has been sent."

        if (!user) {
            return res.status(200).json({
                success: true,
                message: responseMessage
            })
        }

        // Generate a secure random token.
        const resetToken = crypto.randomBytes(32).toString("hex")

        // Store only the SHA-256 hash in MongoDB.
        const hashedToken = crypto
            .createHash("sha256")
            .update(resetToken)
            .digest("hex")

            user.passwordResetToken = hashedToken

            // Token expires after 10 minutes
            user.passwordResetExpires = Date.now() + 10 * 60 * 1000

            await user.save()

            const resetUrl =
                `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`

            try {
                await transporter.sendMail({
                    from: process.env.EMAIL_USER,
                    to: user.email,
                    subject: "DealHub99 Password Reset",
                    text: `Use this link to reset your DealHub99 password. This link expires in 10 minutes: ${resetUrl}`,
                    html: `
                        <h2>DealHub99 Password Reset </h2>
                        <p>You requested to reset your password.</p>
                        <p>
                        <a href="${resetUrl}">Reset Password</a>
                        </p>
                        <p>This link expires in 10 minutes.</p>
                        <p>If you did not request this, ignore this email.</p>
                    `
                })
            } catch (emailError) {
                // Remove the unused token if email delivery fails.
                user.passwordResetToken = undefined
                user.passwordResetExpires = undefined
                await user.save()

                console.error("Password reset email failed:", emailError.message)
            }

            return res.status(200).json({
                success: true,
                message: responseMessage
            })
    } catch (error) {
        console.error("Forget password error:", error.message)

        return res.status(500).json({
            success: false,
            message: "Unable to process password reset request"
        })
    }
}

// POST /api/users/reset-password
const resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body || {}

        if (
            typeof token !== "string" ||
            typeof newPassword !== "string" ||
            !token ||
            !newPassword
        ) {
            return res.status(400).json({
                success: false,
                message: "Token and new password are required"
            })
        }

        if (newPassword.length < MIN_PASSWORD_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`
            })
        }

        // Hash the token received from the reset link.
        const hashedToken = crypto
            .createHash("sha256")
            .update(token)
            .digest("hex")

        // Hash the new password before updating the database.
        const hashedPassword = await bcrypt.hash(newPassword, 12)

        // Atomatically update the password and consume the reset token.
        // Only one request can successfully match this token.
        const updatedUser = await User.findOneAndUpdate(
            {
                passwordResetToken: hashedToken,
                passwordResetExpires: { $gt: new Date() }
            },
            {
                $set: {
                    password: hashedPassword,
                    passwordChangedAt: new Date()
                },
                $unset: {
                    passwordResetToken: 1,
                    passwordResetExpires: 1
                }
            },
            {
                new: true,
                runValidators: true
            }
        )

        if (!updatedUser) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired password reset token"
            })
        }

        return res.status(200).json({
           success: true,
           message: "Password reset successfully. Please log in again."
        })
        } catch (error) {
            console.error("Reset password error:", error.message)

            return res.status(500).json({
                success: false,
                message: "Unable to reset password"
            })
        }
    }

    // CUSTOMER ADDRESS MANAGEMENT

    const addressFields = [
        "fullName",
        "phone",
        "addressLine1",
        "addressLine2",
        "city",
        "state",
        "pinCode",
        "addressType"
    ]

    const validateAddressInput = (body) => {
        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body)
        ) return null

        const allowedFields = [...addressFields, "isDefault"]

        if (Object.keys(body).some(key => !allowedFields.includes(key))) {
            return null
        }

        const address = {}

        for (const field of addressFields) {
            if (body[field] !== undefined) {
                if (typeof body[field] !== "string") return null
                address[field] = body[field].trim()
            }
        }

        if (
            body.isDefault !== undefined &&
            typeof body.isDefault !== "boolean"
        ) return null

        if (body.isDefault !== undefined) {
            address.isDefault = body.isDefault
        }

        const requiredFields = [
            "fullName",
            "phone",
            "addressLine1",
            "city",
            "state",
            "pinCode",
            "addressType"
        ]

        if (
            requiredFields.some(field =>
                address[field] !== undefined && !address[field]
            )
        )return null

        if (
            address.phone !== undefined &&
            !/^[6-9][0-9]{9}$/.test(address.phone)
        ) return null

        if (
            address.pinCode !== undefined &&
            !/^[0-9]{6}$/.test(address.pinCode)
        ) return null

        if (
            address.addressType !== undefined &&
            !["Home", "Work", "Other"].includes(address.addressType)
        ) return null

        if(
            address.fullName !== undefined &&
            (address.fullName.length < 2 || address.fullName.length > 80)
        ) return null

        if (
            address.addressLine1 !== undefined &&
            (address.addressLine1.length < 3 || address.addressLine1.length > 150)
        ) return null

        if (
            address.addressLine2 !== undefined &&
            address.addressLine2.length > 150
        ) return null

        if (
            address.city !== undefined &&
            (address.city.length < 2 || address.city.length > 60)
        ) return null

        if (
            address.state !== undefined &&
            (address.state.length < 2 || address.state.length > 60)
        ) return null

        return address
    }

    // GET /api/users/addresses
    const getAddresses = async (req, res) => {
        try {
            const user = await User.findById(req.user.id).select("addresses")

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                })
            }

            return res.status(200).json({
                success: true,
                addresses: user.addresses
            })
        } catch (error) {
            console.error("Get addresses error:", error.message)
            return res.status(500).json({
                success: false,
                message: "Failed to fetch addresses"
            })
        }
    }

    // POST /api/users/addresses
    const addAddress = async (req, res) => {
        try {
            const addressData = validateAddressInput(req.body)

            const requiredAddressFields = [
                "fullName",
                "phone",
                "addressLine1",
                "city",
                "state",
                "pinCode",
                "addressType"
            ]

            if (!addressData || requiredAddressFields.some(
                field => !addressData[field]
            )) {
                return res.status(400).json({
                    success: false,
                    message: "Provide all required address fields with valid values"
                })
            }

            const user = await User.findById(req.user.id)

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                })
            }

            const shouldBeDefault =
                addressData.isDefault === true ||
                user.addresses.length === 0

            if (shouldBeDefault) {
                user.addresses.forEach(address => {
                    address.isDefault = false
                })
            }

            addressData.isDefault = shouldBeDefault
            user.addresses.push(addressData)
            await user.save()

            return res.status(201).json({
                success: true,
                message: "Address saved successfully",
                addresses: user.addresses
            })
        } catch (error){
            console.error("Add address error:", error.message)

            if (error.name === "ValidationError") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid address details"
                })
            }

            return res.status(500).json({
                success: false,
                message: "Failed to save address"
            })
        }
    }

    // PUT /api/users/addresses/:addressId
    const updateAddress = async (req, res) => {
        try {
            const { addressId } = req.params
            const addressData = validateAddressInput(req.body)

            if (!mongoose.isValidObjectId(addressId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid address ID"
                })
            }

            if (!addressData || Object.keys(addressData).length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Provide valid address fields to update"
                })
            }

            const user = await User.findById(req.user.id)

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                })
            }

            const address = user.addresses.id(addressId)

            if (!address) {
                return res.status(404).json({
                    success: false,
                    message: "Address not found"
                })
            }

            if (addressData.isDefault === true) {
                user.addresses.forEach(item => {
                    item.isDefault = false
                })
            }

            if (
                address.isDefault === true &&
                addressData.isDefault === false
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Select another default address before removing the current default"
                })
            }

            Object.assign(address, addressData)

            await user.save()

            return res.status(200).json({
                success: true,
                message: "Address updated successfully",
                addresses: user.addresses
            })
        } catch (error) {
            console.error("Update address error:", error.message)

            if (error.name === "ValidationError") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid address details"
                })
            }

            return res.status(500).json({
                success: false,
                message: "Failed to update address"
            })
        }
    }

    // DELETE /api/users/addresses/:addressId
    const deleteAddress = async (req, res) => {
        try {
            const { addressId } = req.params

            if (!mongoose.isValidObjectId(addressId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid address ID"
                })
            }

            const user = await User.findById(req.user.id)

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                })
            }

            const address = user.addresses.id(addressId)

            if (!address) {
                return res.status(404).json({
                    success: false,
                    message: "Address not found"
                })
            }

            const wasDefault = address.isDefault

            user.addresses.pull({ _id: addressId })

            if (wasDefault && user.addresses.length > 0) {
                user.addresses.forEach((item, index) => {
                    item.isDefault = index === 0
                })
            }

            await user.save()

            return res.status(200).json({
                success: true,
                message: "Address deleted successfully",
                addresses: user.addresses
            })
        } catch (error) {
            console.error("Delete address error:", error.message)
            return res.status(500).json({
                success: false,
                message: "Failed to delete address"
            })
        }
    }

    // PATCH /api/users/addresses/:addressId/default
    const setDefaultAddress = async (req, res) => {
        try {
            const { addressId } = req.params

            if (!mongoose.isValidObjectId(addressId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid address ID"
                })
            }

            const user = await User.findById(req.user.id)

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                })
            }

            const address = user.addresses.id(addressId)

            if (!address) {
                return res.status(404).json({
                    success: false,
                    message: "Address not found"
                })
            }

            user.addresses.forEach(item => {
                item.isDefault = item._id.equals(address._id)
            })

            await user.save()

            return res.status(200).json({
                success: true,
                message: "Default address updated successfully",
                addresses: user.addresses
            })
        } catch (error) {
            console.error("Set default address error:", error.message)
            return res.status(500).json({
                success: false,
                message: "Failed to set default address"
            })
        }
    }

    // Export controller functions
    module.exports = {
        createUser,
        getUsers,
        getUserById,
        updateUser,
        deleteUser,
        loginUser,
        changePassword,
        adminResetPassword,
        getProfile,
        adminController,
        updateUserRole,
        forgotPassword,
        resetPassword,
        getAddresses,
        addAddress,
        updateAddress,
        deleteAddress,
        setDefaultAddress
    }