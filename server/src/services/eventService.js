
const clients = new Set();

let lastEventId = 0;

// Register a connected browser
const addSseClient = (res, clientId) => {

    const client = {
        res,
        clientId,
        heartbeat: null
    };

    clients.add(client);

    // Tell the browser to retry if connection drops
    res.write("retry: 3000\n\n");

    // Initial connection comment
    res.write(": connected\n\n");

    // Keep the connection alive
    client.heartbeat = setInterval(() => {

        if (!res.writableEnded && !res.destroyed) {
            res.write(": heartbeat\n\n");
        }

    }, 25000);

    client.heartbeat.unref?.();

    console.log(
        `SSE client connected: ${clientId || "anonymous"}`
    );

    // Return cleanup function
    return () => {

        if (!clients.has(client)) return;

        clearInterval(client.heartbeat);

        clients.delete(client);

        console.log(
            `SSE client disconnected: ${clientId || "anonymous"}`
        );

    };

};


// Broadcast an event to all connected browsers
const publishTaskEvent = ({
    type,
    task = null,
    taskId = null,
    sourceClientId = null
}) => {

    // Generate a monotonically increasing event ID
    lastEventId = Math.max(
        Date.now() * 1000,
        lastEventId + 1
    );

    const serializedTask = task
        ? typeof task.toJSON === "function"
            ? task.toJSON()
            : task
        : undefined;

    const event = {
        eventId: lastEventId,
        type,
        task: serializedTask,
        taskId: taskId || serializedTask?.id,
        sourceClientId,
        emittedAt: new Date().toISOString()
    };

    // SSE message format
    const message =
        `id: ${event.eventId}\n` +
        `event: board-event\n` +
        `data: ${JSON.stringify(event)}\n\n`;

    // Broadcast to every connected client
    for (const client of clients) {

        const { res } = client;

        if (res.writableEnded || res.destroyed) {
            clients.delete(client);
            clearInterval(client.heartbeat);
            continue;
        }

        try {

            res.write(message);

        } catch (error) {

            console.error("SSE broadcast failed:", error.message);

            clearInterval(client.heartbeat);

            clients.delete(client);

        }

    }

    console.log(
        `Event broadcast: ${type} | Event ID: ${event.eventId}`
    );

    return event;
};


module.exports = {
    addSseClient,
    publishTaskEvent
};
