
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const connectDB = require("./config/db");

const taskRoutes = require("./routes/taskRoutes");
const eventRoutes = require("./routes/eventRoutes");

const {
    notFound,
    errorHandler
} = require("./middleware/errorMiddleware");

const app = express();

const PORT = process.env.PORT || 5000;

const CLIENT_URL =
    process.env.CLIENT_URL || "http://localhost:5173";


// ==========================================
// MIDDLEWARE
// ==========================================

app.use(cors({
    origin: CLIENT_URL,
    methods: ["GET", "POST", "PATCH", "DELETE"],
    allowedHeaders: [
        "Content-Type",
        "X-Client-Id",
        "If-Match"
    ]
}));

app.use(express.json());


// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {

    res.status(200).json({
        success: true,
        message: "Kanban backend is running!"
    });

});


// ==========================================
// REGISTER API ROUTES
// ==========================================

app.use("/api", taskRoutes);

app.use("/api", eventRoutes);


// ==========================================
// ERROR HANDLING
// ==========================================

app.use(notFound);

app.use(errorHandler);


// ==========================================
// START SERVER
// ==========================================

const startServer = async () => {

    try {

        console.log("Connecting to MongoDB...");

        await connectDB();

        app.listen(PORT, () => {

            console.log("--------------------------------");

            console.log("KANBAN BACKEND STARTED");

            console.log(
                `Server: http://localhost:${PORT}`
            );

            console.log(
                `Events: http://localhost:${PORT}/api/events`
            );

            console.log("--------------------------------");

        });

    } catch (error) {

        console.error(
            "Backend startup failed:",
            error.message
        );

        process.exit(1);

    }

};

startServer();
