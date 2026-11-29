

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const crypto =require("crypto")

dotenv.config()

const connectDB = require("./config/db");
const productRoutes = require("./routes/productRoutes")
const sellerRoutes = require("./routes/sellerRoutes")
const userRoutes = require("./routes/userRoutes")
const cartRoutes = require("./routes/cartRoutes")
const orderRoutes = require("./routes/orderRoutes")
const errorMiddleware = require("./middleware/errorMiddleware")

const app = express()

// 1. Generate a unique ID for every request.
app.use((req, res, next) => {
    req.requestId = crypto.randomUUID()

    res.setHeader("X-Request-Id", req.requestId)

    next()
})

// 2.Common middleware.
// Allow requests only from approved frontend origins.
const allowedOrigins = (
    process.env.CLIENT_URL || "http://localhost:5173"
)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(
    cors({
        origin: (origin, callback) => {
            // Allow requests without an Origin header (e.g. server-side tools).
            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            return callback(new Error("Origin not allowed by CORS"));
        },
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        allowedHeaders: ["Content-Type", "Authorization"],
    })
);

app.use(express.json({ limit: "1mb" }));

// 3. Root route.
app.get("/", (req,res) => {
    res.send("DealHub99 Backend is running")
})

//4. API routes.
app.use("/api/products", productRoutes)
app.use("/api/sellers", sellerRoutes)
app.use("/api/users", userRoutes)
app.use("/api/cart", cartRoutes)
app.use("/api/orders", orderRoutes)

//5. Handle routes that do not exist.
app.use((req, res, next) => {
    const error = new Error("Route not found")
    error.statusCode = 404

    next(error)
})

//6. Central error handler - keep this last.
app.use(errorMiddleware)

// 7. Connect to MongoDB before starting the server.
const PORT = process.env.PORT || 5000;

async function startServer() {
    try {
        await connectDB()
        app.listen(PORT, () => {
            console.log(`Server is running on port ${PORT}`)
         });

    } catch (error) {
        console.error("Failed to start DealHub99:", error.message)
        process.exit(1)
    }
}

startServer()
