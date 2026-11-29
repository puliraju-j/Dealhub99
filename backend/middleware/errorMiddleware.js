
const errorMiddleware = (err, req, res, next) => {
    console.error("API Error:", {
        message: err.message,
        method: req.method,
        path: req.originalUrl,
        requestId: req.requestId || null
    })

    if (res.headersSent) {
        return next(err)
    }

    // Handle invalid MongpDB ObjectId or malformed JSON.
    if (
        err.name === "CastError" ||
        (err.name === "SyntaxError" && err.status === 400)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid request data"
        })
    }

    // Handle duplicate MongoDB values, such as a duplicate email.
    if (err.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "A record with this value already exists"

        })
    }

    // Mongoose validation-error handling
    if (err.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: Object.values(err.errors).map(
                validationError => validationError.message
            )
        })
    }

    const statusCode =
        Number.isInteger(err.statusCode) &&
        err.statusCode >= 400 &&
        err.statusCode < 500
            ? err.statusCode
            : 500

    return res.status(statusCode).json({
        success: false,
        message:
            statusCode === 500
                ? "Internal server error"
                : err.message
    })
}

module.exports = errorMiddleware