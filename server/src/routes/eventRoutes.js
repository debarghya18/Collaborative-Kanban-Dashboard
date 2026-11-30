
const express = require("express");

const router = express.Router();

const {
    addSseClient
} = require("../services/eventService");


// GET /api/events
// Establish a persistent SSE connection

router.get("/events", (req, res) => {

    const clientId =
        typeof req.query.clientId === "string"
            ? req.query.clientId.slice(0, 128)
            : null;

    // SSE response headers
    res.status(200);

    res.set({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
    });

    // Send headers immediately
    res.flushHeaders();

    // Register the browser
    const removeClient = addSseClient(
        res,
        clientId
    );

    // Clean up when connection closes
    res.on("close", removeClient);

});

module.exports = router;
