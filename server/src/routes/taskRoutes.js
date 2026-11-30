
const express = require("express");

const router = express.Router();

const {
    getBoard,
    createTask,
    updateTask,
    deleteTask
} = require("../controllers/taskController");

// GET all tasks
router.get("/board", getBoard);

// Create a task
router.post("/tasks", createTask);

// Update a task
router.patch("/tasks/:id", updateTask);

// Delete a task
router.delete("/tasks/:id", deleteTask);

module.exports = router;
