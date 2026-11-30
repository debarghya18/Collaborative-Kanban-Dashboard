
const mongoose = require("mongoose");

// Allowed board columns
const STATUSES = [
    "Backlog",
    "Todo",
    "In Progress",
    "Done"
];

// Allowed priority values
const PRIORITIES = [
    "low",
    "medium",
    "high"
];

// Define Task Schema
const taskSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 120
        },

        description: {
            type: String,
            default: "",
            trim: true
        },

        priority: {
            type: String,
            enum: PRIORITIES,
            default: "medium"
        },

        assignee: {
            type: String,
            default: "",
            trim: true
        },

        status: {
            type: String,
            enum: STATUSES,
            default: "Backlog"
        },

        position: {
            type: Number,
            default: 0,
            min: 0
        }
    },
    {
        // Mongoose automatically manages createdAt and updatedAt
        timestamps: true,

        // Configure JSON output to match our frontend Task interface
        toJSON: {
            virtuals: true,
            versionKey: false,

            transform: (doc, ret) => {
                ret.id = ret._id.toString();

                delete ret._id;
                delete ret.createdAt;

                return ret;
            }
        }
    }
);

// Create Task Model
const Task = mongoose.model("Task", taskSchema);

module.exports = Task;
