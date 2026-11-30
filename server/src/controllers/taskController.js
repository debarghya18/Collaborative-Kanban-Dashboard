
const Task = require("../models/Task");

const {
    publishTaskEvent
} = require("../services/eventService");


// ==========================================
// GET /api/board
// Retrieve all tasks
// ==========================================

const getBoard = async (req, res) => {

    const tasks = await Task.find().sort({
        position: 1,
        createdAt: 1
    });

    res.status(200).json({ tasks });

};


// ==========================================
// POST /api/tasks
// Create a new task
// ==========================================

const createTask = async (req, res) => {

    const {
        title,
        description,
        priority,
        assignee,
        status
    } = req.body;

    const taskStatus = status ?? "Backlog";

    // Find last task in destination column
    const lastTask = await Task.findOne({
        status: taskStatus
    }).sort({
        position: -1
    });

    const nextPosition = lastTask
        ? lastTask.position + 1
        : 1;

    // Save task
    const task = await Task.create({
        title,
        description,
        priority,
        assignee,
        status: taskStatus,
        position: nextPosition
    });

    // Broadcast event only after successful save
    publishTaskEvent({
        type: "task-created",
        task,
        sourceClientId: req.get("X-Client-Id") || null
    });

    res.status(201).json({ task });

};


// ==========================================
// PATCH /api/tasks/:id
// Update an existing task
// ==========================================

const updateTask = async (req, res) => {

    const allowedFields = [
        "title",
        "description",
        "priority",
        "assignee",
        "status",
        "position"
    ];

    // Extract allowed fields only
    const updates = {};

    for (const field of allowedFields) {

        if (
            Object.prototype.hasOwnProperty.call(
                req.body,
                field
            )
        ) {
            updates[field] = req.body[field];
        }

    }

    if (Object.keys(updates).length === 0) {

        return res.status(400).json({
            message: "No valid fields provided for update"
        });

    }

    // Retrieve existing task
    const existingTask = await Task.findById(
        req.params.id
    );

    if (!existingTask) {

        return res.status(404).json({
            message: "Task not found"
        });

    }


    // ========================================
    // VERSION CHECKING
    // ========================================

    const expectedUpdatedAt =
        req.body.expectedUpdatedAt
            ? new Date(req.body.expectedUpdatedAt)
            : existingTask.updatedAt;

    if (
        Number.isNaN(expectedUpdatedAt.getTime())
    ) {

        return res.status(400).json({
            message: "Invalid expectedUpdatedAt value"
        });

    }


    // ========================================
    // HANDLE STATUS CHANGE
    // ========================================

    if (
        Object.prototype.hasOwnProperty.call(updates, "status") &&
        updates.status !== existingTask.status &&
        !Object.prototype.hasOwnProperty.call(updates, "position")
    ) {

        const lastTask = await Task.findOne({
            status: updates.status,
            _id: { $ne: existingTask._id }
        }).sort({
            position: -1
        });

        updates.position = lastTask
            ? lastTask.position + 1
            : 1;

    }


    // ========================================
    // CONDITIONAL DATABASE UPDATE
    // ========================================

    const updatedTask = await Task.findOneAndUpdate(
        {
            _id: req.params.id,
            updatedAt: expectedUpdatedAt
        },
        {
            $set: updates
        },
        {
            new: true,
            runValidators: true
        }
    );


    // Another user may have modified the task
    if (!updatedTask) {

        const latestTask = await Task.findById(
            req.params.id
        );

        if (!latestTask) {

            return res.status(404).json({
                message: "Task no longer exists"
            });

        }

        return res.status(409).json({
            success: false,
            code: "VERSION_CONFLICT",
            message: "This task was modified by another user. Please refresh and try again.",
            task: latestTask
        });

    }


    // Broadcast successful update
    publishTaskEvent({
        type: "task-updated",
        task: updatedTask,
        sourceClientId: req.get("X-Client-Id") || null
    });

    res.status(200).json({
        task: updatedTask
    });

};


// ==========================================
// DELETE /api/tasks/:id
// Delete an existing task
// ==========================================

const deleteTask = async (req, res) => {

    const existingTask = await Task.findById(
        req.params.id
    );

    if (!existingTask) {

        return res.status(404).json({
            message: "Task not found"
        });

    }


    // Check version supplied by frontend
    const rawExpectedUpdatedAt = req.get("If-Match");

    const expectedUpdatedAt = rawExpectedUpdatedAt
        ? new Date(rawExpectedUpdatedAt)
        : existingTask.updatedAt;

    if (
        Number.isNaN(expectedUpdatedAt.getTime())
    ) {

        return res.status(400).json({
            message: "Invalid task version"
        });

    }


    // Delete only if task hasn't changed since it was read
    const deletedTask = await Task.findOneAndDelete({
        _id: req.params.id,
        updatedAt: expectedUpdatedAt
    });

    if (!deletedTask) {

        const latestTask = await Task.findById(
            req.params.id
        );

        if (!latestTask) {

            return res.status(404).json({
                message: "Task no longer exists"
            });

        }

        return res.status(409).json({
            success: false,
            code: "VERSION_CONFLICT",
            message: "This task was modified by another user. Reload the task before deleting it."
        });

    }


    // Broadcast deletion
    publishTaskEvent({
        type: "task-deleted",
        taskId: deletedTask.id,
        sourceClientId: req.get("X-Client-Id") || null
    });

    res.status(200).json({
        id: deletedTask.id
    });

};


module.exports = {
    getBoard,
    createTask,
    updateTask,
    deleteTask
};
