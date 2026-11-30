
const notFound = (req, res, next) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`
    });
};

const errorHandler = (err, req, res, next) => {

    if (res.headersSent) {
        return next(err);
    }

    let statusCode = err.statusCode || err.status || 500;

    let message = err.message || "Internal server error";

    // Mongoose validation error
    if (err.name === "ValidationError") {
        statusCode = 400;
    }

    // Invalid MongoDB ObjectId
    if (err.name === "CastError") {
        statusCode = 400;
        message = "Invalid task ID";
    }

    // Duplicate key error
    if (err.code === 11000) {
        statusCode = 409;
        message = "Duplicate record";
    }

    // Do not expose internal server errors to clients
    if (statusCode >= 500) {
        message = "Internal server error";
        console.error(err);
    }

    res.status(statusCode).json({
        success: false,
        message
    });
};

module.exports = {
    notFound,
    errorHandler
};
