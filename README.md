# Collaborative Kanban Dashboard

A real-time collaborative Kanban board built with React, TypeScript, Express, and MongoDB. Multiple users can view, create, edit, delete, and reorder tasks across four workflow stages (**Backlog**, **Todo**, **In Progress**, **Done**) with live updates via Server-Sent Events (SSE).

---

## 1. How to Install and Run

### Prerequisites
- Node.js (v18+ recommended) and npm
- A MongoDB database connection string (`MONGODB_URI`)

### Backend (`server/`)
```bash
cd server
npm install
```

Create a `server/.env` file:
```env
MONGODB_URI=your_mongodb_connection_string
PORT=5000
CLIENT_URL=http://localhost:5173
```

Start the backend server:
```bash
# Development (with nodemon)
npm run dev

# Or production
npm start
```
The API runs at `http://localhost:5000` (health check: `GET /api/health`).

### Frontend (`client/`)
```bash
cd client
npm install
```

Optionally create a `client/.env` file if your backend runs on a different URL:
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

Start the frontend development server:
```bash
npm run dev
```
Open `http://localhost:5173` in your browser (open multiple tabs/windows to test live collaboration).

### Build & Lint (`client/`)
```bash
npm run build   # TypeScript check (tsc -b) + Vite production build
npm run lint    # oxlint check
```

---

## 2. What Is Complete and What Is Not

### Complete
- **Backend API (`server/`)**:
  - `GET /api/board` — Fetch all tasks sorted by `position` and `createdAt`.
  - `POST /api/tasks` — Create a task with automatic column position assignment.
  - `PATCH /api/tasks/:id` — Update task fields, move columns, or reorder with optimistic concurrency checks (`expectedUpdatedAt`).
  - `DELETE /api/tasks/:id` — Delete a task with version checking via the `If-Match` header.
  - `GET /api/events` — Persistent Server-Sent Events (SSE) stream broadcasting `task-created`, `task-updated`, and `task-deleted` events.
- **Frontend (`client/`)**:
  - Four-column Kanban board (`Backlog`, `Todo`, `In Progress`, `Done`) with drag-and-drop across and within columns.
  - Create Task modal (including `+` / `+ New` quick-add per column) and slide-over Task Details drawer for editing and deleting.
  - Combined search (title and description) and filters (priority and assignee) synchronized with URL query parameters (`search`, `priority`, `assignee`) and restored on page refresh.
  - Optimistic UI updates with rollback/server reconciliation and error banner feedback.
  - Real-time collaboration via SSE with automatic reconnection sync.
  - Left-sidebar workspace views (**Overview**, **All Tasks**, **Analytics**, **Kanban Board**, **Board Settings**) and persisted Light/Dark mode.

### Not Complete / Known Limitations
- **Authentication & Multi-Board Support**: There is no user login or separate multi-board tenancy; all connected clients collaborate on the shared board, and `assignee` is a free-text field.
- **Automated Test Suite**: `server/package.json` does not include automated unit/integration tests yet, and no end-to-end tests are configured.
- **SSE Event Replay Buffer**: The server does not replay missed events by `Last-Event-ID`; instead, the client reconciles by re-fetching `GET /api/board` after an SSE reconnect.
- **Drag-and-Drop During Active Filters**: Drag-and-drop is intentionally disabled while search or filters are active so partial/filtered column lists do not overwrite unfiltered task positions.

---

## 3. Optimistic Updates and Rollback

All board mutations update React state immediately before awaiting the backend response:

- **Create (`handleCreateTask`)**: Inserts a temporary task (`temp-*` ID) into state, marks the ID in `pendingTaskIdsRef`, and swaps it with the persisted task returned by `POST /api/tasks`. On failure, the temporary task is removed and an error banner is shown.
- **Update (`handleUpdateTask`)**: Snapshots `originalTask` and its `updatedAt` timestamp, applies the edits immediately to both the board and the open drawer, and sends `expectedUpdatedAt` in `PATCH /api/tasks/:id`. The server (`taskController.js`) runs a conditional `Task.findOneAndUpdate({ _id, updatedAt: expectedUpdatedAt }, ...)`.
  - If the server returns `409 VERSION_CONFLICT`, the client reloads the canonical board via `getBoard()`, updates (or closes) the drawer, and informs the user that another user modified the task first.
  - On any other error, the client rolls back to `originalTask` and displays the error message.
- **Delete (`handleDeleteTask`)**: Removes the task from state immediately and sends its `updatedAt` via the `If-Match` header on `DELETE /api/tasks/:id`. If the delete fails or conflicts (`409`), the client reloads the latest board from the server (falling back to restoring `taskToDelete` if the reload fails) and shows an error.
- **Drag-and-Drop Reorder (`handleReorder`)**: Computes only the tasks whose `status` or `position` changed, applies `setTasks(reorderedTasks)` immediately, and sends conditional `PATCH` requests via `Promise.allSettled` using each task's previous `updatedAt`. If any request is rejected, the client refreshes the board from `getBoard()` (or restores `previousTasks` if the server is unreachable) and displays an error banner.

---

## 4. Real-Time Events Without Overwriting Local Changes

Live collaboration is handled in [useBoardEvents.ts](client/src/hooks/useBoardEvents.ts), [App.tsx](client/src/App.tsx), and [eventService.js](server/src/services/eventService.js):

1. **Ignoring Self-Events**: Each browser tab generates a `CLIENT_ID` sent via the `X-Client-Id` request header and the `clientId` query parameter on `/api/events`. Events whose `sourceClientId === CLIENT_ID` are ignored so local optimistic state is not overwritten by echoes.
2. **Deduplication & Stale-Write Protection**: Events have a monotonically increasing `eventId`; duplicates (`eventId <= lastEventIdRef.current`) are dropped, and `task-updated` events older than the local `updatedAt` timestamp are ignored.
3. **Deferral Queue During Active Interactions**: If an incoming event arrives while the initial board load is still running, while a card is being dragged (`isDraggingRef`), while a reorder save is in flight (`reorderInProgressRef`), while reconciling (`reconcilingRef`), while that specific task has a pending mutation (`pendingTaskIdsRef`), or while that task is open in the edit drawer (`selectedTaskIdRef`), the event is queued in `deferredEventsRef`. As soon as the drag, mutation, or drawer closes, `flushDeferredEvents()` applies queued events in `eventId` order.
4. **Reconnect Reconciliation**: When SSE reconnects after a drop, the client fetches `GET /api/board` to catch up on missed changes—but skips overwriting state if a drag, reorder, open drawer, or pending mutation is active.

---

## 5. Coding Agents Used

- **Antigravity (Gemini 4 Hydrogen)** was used as the coding assistant for debugging TypeScript/JSX/CSS issues, implementing the Kanban UI layout and Dark Mode, fixing drag-and-drop and API response handling, writing this `README.md`, and pushing commits to GitHub.
