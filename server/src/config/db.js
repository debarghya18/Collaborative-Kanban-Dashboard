
const mongoose = require("mongoose");

const connectDB = async () => {
    try {
        // Verify MongoDB connection string
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is missing in .env");
        }

        // Connect to MongoDB
        await mongoose.connect(process.env.MONGODB_URI);

        console.log("MongoDB connected successfully!");
        console.log(`Database: ${mongoose.connection.name}`);

    } catch (error) {
        console.error("MongoDB connection failed:");
        console.error(error.message);

        throw error;
    }
};

// Export the function directly
module.exports = connectDB;
