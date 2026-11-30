import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import Board from "./components/Board";
import TaskForm from "./components/TaskForm";

import {
  ApiError,
  CLIENT_ID,
  createTask,
  deleteTask,
  getBoard,
  updateTask,
} from "./services/taskApi";

import {
  useBoardEvents,
  type BoardEvent,
  type ConnectionStatus,
} from "./hooks/useBoardEvents";

import {
  BOARD_STATUSES,
  type Priority,
  type Status,
  type Task,
  type TaskInput,
  type TaskUpdate,
} from "./types/task";

import "./App.css";

type SidebarView =
  | "overview"
  | "list"
  | "analytics"
  | "board"
  | "settings";

type ThemeMode = "light" | "dark";

interface BoardFilters {
  search: string;
  priority: Priority | "all";
  assignee: string;
}

function readFiltersFromUrl(): BoardFilters {
  const params = new URLSearchParams(window.location.search);

  const priorityValue = params.get("priority");

  const validPriority: Priority | "all" =
    priorityValue === "low" ||
      priorityValue === "medium" ||
      priorityValue === "high"
      ? priorityValue
      : "all";

  return {
    search: params.get("search") || "",
    priority: validPriority,
    assignee: params.get("assignee") || "all",
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function compareUpdatedAt(
  first: string,
  second: string
): number {
  return new Date(first).getTime() - new Date(second).getTime();
}

function App() {
  // --------------------------------------------------
  // STATE
  // --------------------------------------------------

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [createModalOpen, setCreateModalOpen] =
    useState(false);

  const [createDefaultStatus, setCreateDefaultStatus] =
    useState<Status>("Backlog");

  const [selectedTask, setSelectedTask] =
    useState<Task | null>(null);

  const [activeView, setActiveView] =
    useState<SidebarView>("board");

  const [projectName, setProjectName] = useState<string>(() => {
    try {
      return (
        window.localStorage.getItem("kanban_project_name") ||
        "Product Development"
      );
    } catch {
      return "Product Development";
    }
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem("kanban_theme");
      return saved === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem("kanban_theme", theme);
    } catch {
      // Ignore storage failures in restricted environments.
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((current) => (current === "light" ? "dark" : "light"));
  };

  const [filters] = useState<BoardFilters>(
    readFiltersFromUrl
  );

  const [searchText, setSearchText] = useState(
    filters.search
  );

  const [priorityFilter, setPriorityFilter] =
    useState<Priority | "all">(filters.priority);

  const [assigneeFilter, setAssigneeFilter] =
    useState(filters.assignee);

  // --------------------------------------------------
  // REFS FOR CONCURRENCY PROTECTION
  // --------------------------------------------------

  const pendingTaskIdsRef = useRef<Set<string>>(
    new Set()
  );

  const deferredEventsRef = useRef<BoardEvent[]>([]);

  const lastEventIdRef = useRef(0);

  const isDraggingRef = useRef(false);

  const reorderInProgressRef = useRef(false);

  const reconcilingRef = useRef(false);

  const selectedTaskIdRef = useRef<string | null>(null);

  const initialLoadCompleteRef = useRef(false);

  const wasConnectedRef = useRef(false);

  // --------------------------------------------------
  // REAL-TIME EVENT HANDLING
  // --------------------------------------------------

  const applyBoardEvent = useCallback(
    (event: BoardEvent) => {
      if (event.type === "task-created") {
        const incomingTask = event.task;

        if (!incomingTask) return;

        setTasks((currentTasks) => {
          const alreadyExists = currentTasks.some(
            (task) => task.id === incomingTask.id
          );

          if (alreadyExists) {
            return currentTasks;
          }

          return [...currentTasks, incomingTask];
        });

        return;
      }

      if (event.type === "task-updated") {
        const incomingTask = event.task;

        if (!incomingTask) return;

        setTasks((currentTasks) =>
          currentTasks.map((currentTask) => {
            if (currentTask.id !== incomingTask.id) {
              return currentTask;
            }

            // Do not overwrite a newer local version.
            if (
              compareUpdatedAt(
                incomingTask.updatedAt,
                currentTask.updatedAt
              ) < 0
            ) {
              return currentTask;
            }

            return incomingTask;
          })
        );

        return;
      }

      if (event.type === "task-deleted") {
        const deletedTaskId = event.taskId;

        if (!deletedTaskId) return;

        setTasks((currentTasks) =>
          currentTasks.filter(
            (task) => task.id !== deletedTaskId
          )
        );

        if (
          selectedTaskIdRef.current === deletedTaskId
        ) {
          selectedTaskIdRef.current = null;
          setSelectedTask(null);
        }
      }
    },
    []
  );

  // Process events that were deferred during local operations.
  const flushDeferredEvents = useCallback(() => {
    if (!initialLoadCompleteRef.current) return;

    if (isDraggingRef.current) return;

    if (reorderInProgressRef.current) return;

    if (reconcilingRef.current) return;

    const remainingEvents: BoardEvent[] = [];

    const queuedEvents = [...deferredEventsRef.current];

    deferredEventsRef.current = [];

    queuedEvents.sort(
      (a, b) => a.eventId - b.eventId
    );

    queuedEvents.forEach((event) => {
      const taskId = event.task?.id || event.taskId;

      const taskIsPending =
        taskId !== undefined &&
        pendingTaskIdsRef.current.has(taskId);

      const taskIsOpen =
        taskId !== undefined &&
        selectedTaskIdRef.current === taskId;

      if (taskIsPending || taskIsOpen) {
        remainingEvents.push(event);
        return;
      }

      applyBoardEvent(event);
    });

    deferredEventsRef.current = [
      ...deferredEventsRef.current,
      ...remainingEvents,
    ];
  }, [applyBoardEvent]);

  const handleIncomingEvent = useCallback(
    (event: BoardEvent) => {
      // Ignore events generated by this browser session.
      if (event.sourceClientId === CLIENT_ID) {
        return;
      }

      // Prevent duplicate events.
      if (event.eventId <= lastEventIdRef.current) {
        return;
      }

      lastEventIdRef.current = event.eventId;

      const taskId = event.task?.id || event.taskId;

      const taskIsPending =
        taskId !== undefined &&
        pendingTaskIdsRef.current.has(taskId);

      const taskIsOpen =
        taskId !== undefined &&
        selectedTaskIdRef.current === taskId;

      const shouldDefer =
        !initialLoadCompleteRef.current ||
        isDraggingRef.current ||
        reorderInProgressRef.current ||
        reconcilingRef.current ||
        taskIsPending ||
        taskIsOpen;

      if (shouldDefer) {
        deferredEventsRef.current.push(event);
        return;
      }

      applyBoardEvent(event);
    },
    [applyBoardEvent]
  );

  const { connectionStatus } =
    useBoardEvents(handleIncomingEvent);

  // --------------------------------------------------
  // INITIAL BOARD LOAD
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    const loadBoard = async () => {
      try {
        setLoading(true);
        setError(null);

        const result = await getBoard();

        if (!cancelled) {
          setTasks(result);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(getErrorMessage(loadError));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);

          initialLoadCompleteRef.current = true;

          flushDeferredEvents();
        }
      }
    };

    void loadBoard();

    return () => {
      cancelled = true;
    };
  }, [flushDeferredEvents]);

  // --------------------------------------------------
  // RECONCILE AFTER SSE RECONNECTION
  // --------------------------------------------------

  useEffect(() => {
    if (connectionStatus !== "connected") {
      return;
    }

    // The first connection is not a reconnection.
    if (!wasConnectedRef.current) {
      wasConnectedRef.current = true;
      return;
    }

    // Do not overwrite the board while the user is editing
    // or while local changes are waiting for the server.
    if (
      pendingTaskIdsRef.current.size > 0 ||
      selectedTaskIdRef.current !== null ||
      isDraggingRef.current ||
      reorderInProgressRef.current
    ) {
      return;
    }

    let cancelled = false;

    const reconcileBoard = async () => {
      try {
        reconcilingRef.current = true;

        const latestTasks = await getBoard();

        if (!cancelled) {
          setTasks(latestTasks);
        }
      } catch (reconcileError) {
        if (!cancelled) {
          setError(getErrorMessage(reconcileError));
        }
      } finally {
        if (!cancelled) {
          reconcilingRef.current = false;
          flushDeferredEvents();
        }
      }
    };

    void reconcileBoard();

    return () => {
      cancelled = true;
      reconcilingRef.current = false;
    };
  }, [connectionStatus, flushDeferredEvents]);

  // --------------------------------------------------
  // URL QUERY PARAMETERS
  // --------------------------------------------------

  useEffect(() => {
    const params = new URLSearchParams();

    if (searchText.trim()) {
      params.set("search", searchText);
    }

    if (priorityFilter !== "all") {
      params.set("priority", priorityFilter);
    }

    if (assigneeFilter !== "all") {
      params.set("assignee", assigneeFilter);
    }

    const query = params.toString();

    const newUrl = query
      ? `${window.location.pathname}?${query}`
      : window.location.pathname;

    window.history.replaceState(
      null,
      "",
      newUrl
    );
  }, [searchText, priorityFilter, assigneeFilter]);

  // --------------------------------------------------
  // FILTERING
  // --------------------------------------------------

  const assignees = useMemo(() => {
    return Array.from(
      new Set(
        tasks
          .map((task) => task.assignee.trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const normalizedSearch = searchText
      .trim()
      .toLowerCase();

    return tasks.filter((task) => {
      const matchesSearch =
        normalizedSearch === "" ||
        task.title
          .toLowerCase()
          .includes(normalizedSearch) ||
        task.description
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesPriority =
        priorityFilter === "all" ||
        task.priority === priorityFilter;

      const matchesAssignee =
        assigneeFilter === "all" ||
        task.assignee === assigneeFilter;

      return (
        matchesSearch &&
        matchesPriority &&
        matchesAssignee
      );
    });
  }, [
    tasks,
    searchText,
    priorityFilter,
    assigneeFilter,
  ]);

  const filtersAreActive =
    searchText.trim() !== "" ||
    priorityFilter !== "all" ||
    assigneeFilter !== "all";

  const clearFilters = () => {
    setSearchText("");
    setPriorityFilter("all");
    setAssigneeFilter("all");
  };

  const handleProjectNameChange = (value: string) => {
    setProjectName(value);
    try {
      window.localStorage.setItem("kanban_project_name", value);
    } catch {
      // Ignore storage failures in restricted environments.
    }
  };

  const handleRefreshBoard = async () => {
    try {
      setSaving(true);
      setError(null);
      const latestTasks = await getBoard();
      setTasks(latestTasks);
    } catch (refreshError) {
      setError(getErrorMessage(refreshError));
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // BOARD STATISTICS
  // --------------------------------------------------

  const completedCount = tasks.filter(
    (task) => task.status === "Done"
  ).length;

  const inProgressCount = tasks.filter(
    (task) => task.status === "In Progress"
  ).length;

  // --------------------------------------------------
  // DRAWER / MODAL CONTROLS
  // --------------------------------------------------

  const openTask = (task: Task) => {
    selectedTaskIdRef.current = task.id;
    setSelectedTask(task);
    setError(null);
  };

  const closeTaskDrawer = () => {
    selectedTaskIdRef.current = null;
    setSelectedTask(null);

    flushDeferredEvents();
  };

  const openCreateModal = (defaultStatus: Status = "Backlog") => {
    setError(null);
    setCreateDefaultStatus(defaultStatus);
    setCreateModalOpen(true);
  };

  const closeCreateModal = () => {
    setCreateModalOpen(false);
  };

  // --------------------------------------------------
  // CREATE TASK - OPTIMISTIC UPDATE
  // --------------------------------------------------

  const handleCreateTask = async (data: TaskInput) => {
    if (saving) return;

    setSaving(true);
    setError(null);

    const temporaryId =
      `temp-${crypto.randomUUID?.() ?? Date.now()}`;

    const position =
      tasks.filter(
        (task) => task.status === data.status
      ).length + 1;

    const optimisticTask: Task = {
      ...data,
      id: temporaryId,
      position,
      updatedAt: new Date().toISOString(),
    };

    // Immediately show the task in the UI.
    setTasks((currentTasks) => [
      ...currentTasks,
      optimisticTask,
    ]);

    pendingTaskIdsRef.current.add(temporaryId);

    try {
      const createdTask = await createTask(data);

      // Replace the temporary task with the server task.
      setTasks((currentTasks) =>
        currentTasks.map((task) =>
          task.id === temporaryId
            ? createdTask
            : task
        )
      );

      setCreateModalOpen(false);
    } catch (createError) {
      // Roll back the optimistic task.
      setTasks((currentTasks) =>
        currentTasks.filter(
          (task) => task.id !== temporaryId
        )
      );

      setError(getErrorMessage(createError));
    } finally {
      pendingTaskIdsRef.current.delete(temporaryId);

      setSaving(false);

      flushDeferredEvents();
    }
  };

  // --------------------------------------------------
  // UPDATE TASK - OPTIMISTIC UPDATE
  // --------------------------------------------------

  const handleUpdateTask = async (data: TaskInput) => {
    if (saving || !selectedTask) return;

    const taskId = selectedTask.id;

    const originalTask =
      tasks.find((task) => task.id === taskId) ||
      selectedTask;

    const expectedUpdatedAt = originalTask.updatedAt;

    const optimisticTask: Task = {
      ...originalTask,
      ...data,
      updatedAt: new Date().toISOString(),
    };

    setError(null);
    setSaving(true);

    pendingTaskIdsRef.current.add(taskId);

    // Update the board and drawer immediately.
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.id === taskId
          ? optimisticTask
          : task
      )
    );

    setSelectedTask(optimisticTask);

    const updates: TaskUpdate = data;

    try {
      const updatedTask = await updateTask(
        taskId,
        updates,
        expectedUpdatedAt
      );

      setTasks((currentTasks) =>
        currentTasks.map((task) =>
          task.id === taskId
            ? updatedTask
            : task
        )
      );

      setSelectedTask(updatedTask);
    } catch (updateError) {
      // A 409 means another user changed the task first.
      if (
        updateError instanceof ApiError &&
        updateError.status === 409
      ) {
        try {
          const latestTasks = await getBoard();

          setTasks(latestTasks);

          const latestTask = latestTasks.find(
            (task) => task.id === taskId
          );

          if (latestTask) {
            setSelectedTask(latestTask);
          } else {
            selectedTaskIdRef.current = null;
            setSelectedTask(null);
          }

          setError(
            "This task was modified by another user. The latest version has been loaded."
          );
        } catch {
          setError(
            "A conflict occurred and the latest version could not be loaded."
          );
        }
      } else {
        // Roll back to the previous version.
        setTasks((currentTasks) =>
          currentTasks.map((task) =>
            task.id === taskId
              ? originalTask
              : task
          )
        );

        setSelectedTask(originalTask);

        setError(getErrorMessage(updateError));
      }
    } finally {
      pendingTaskIdsRef.current.delete(taskId);

      setSaving(false);

      flushDeferredEvents();
    }
  };

  // --------------------------------------------------
  // DELETE TASK - OPTIMISTIC UPDATE
  // --------------------------------------------------

  const handleDeleteTask = async () => {
    if (saving || !selectedTask) return;

    const taskToDelete = selectedTask;
    const taskId = taskToDelete.id;

    setSaving(true);
    setError(null);

    pendingTaskIdsRef.current.add(taskId);

    // Immediately remove the task.
    setTasks((currentTasks) =>
      currentTasks.filter(
        (task) => task.id !== taskId
      )
    );

    selectedTaskIdRef.current = null;
    setSelectedTask(null);

    try {
      await deleteTask(
        taskId,
        taskToDelete.updatedAt
      );
    } catch (deleteError) {
      // Reload the server version instead of blindly restoring
      // an old snapshot that may overwrite another user's work.
      try {
        const latestTasks = await getBoard();

        setTasks(latestTasks);

        const latestTask = latestTasks.find(
          (task) => task.id === taskId
        );

        if (latestTask) {
          selectedTaskIdRef.current = latestTask.id;
          setSelectedTask(latestTask);
        }

        setError(getErrorMessage(deleteError));
      } catch {
        // Last-resort rollback if server reload fails.
        setTasks((currentTasks) => [
          ...currentTasks,
          taskToDelete,
        ]);

        selectedTaskIdRef.current = taskToDelete.id;
        setSelectedTask(taskToDelete);

        setError(getErrorMessage(deleteError));
      }
    } finally {
      pendingTaskIdsRef.current.delete(taskId);

      setSaving(false);

      flushDeferredEvents();
    }
  };

  // --------------------------------------------------
  // DRAG AND DROP - OPTIMISTIC REORDER
  // --------------------------------------------------

  const handleReorder = async (
    reorderedTasks: Task[]
  ) => {
    if (reorderInProgressRef.current) return;

    const previousTasks = tasks;

    const previousById = new Map(
      previousTasks.map((task) => [
        task.id,
        task,
      ])
    );

    const changedTasks = reorderedTasks.filter(
      (task) => {
        const previous = previousById.get(task.id);

        if (!previous) return false;

        return (
          previous.status !== task.status ||
          previous.position !== task.position
        );
      }
    );

    if (changedTasks.length === 0) return;

    reorderInProgressRef.current = true;

    changedTasks.forEach((task) => {
      pendingTaskIdsRef.current.add(task.id);
    });

    // Immediately update the board.
    setTasks(reorderedTasks);
    setSaving(true);
    setError(null);

    try {
      const results = await Promise.allSettled(
        changedTasks.map((task) => {
          const previous = previousById.get(task.id);

          if (!previous) {
            return Promise.reject(
              new Error("Previous task version not found.")
            );
          }

          return updateTask(
            task.id,
            {
              status: task.status as Status,
              position: task.position,
            },
            previous.updatedAt
          );
        })
      );

      const hasFailure = results.some(
        (result) => result.status === "rejected"
      );

      if (hasFailure) {
        // Some tasks may already have been updated.
        // Reload the canonical board rather than applying a
        // potentially incorrect whole-board rollback.
        const latestTasks = await getBoard();

        setTasks(latestTasks);

        setError(
          "Some task positions could not be saved. The board has been refreshed from the server."
        );
      } else {
        const updatedTasks = new Map<string, Task>();

        results.forEach((result) => {
          if (result.status === "fulfilled") {
            updatedTasks.set(
              result.value.id,
              result.value
            );
          }
        });

        setTasks((currentTasks) =>
          currentTasks.map(
            (task) =>
              updatedTasks.get(task.id) || task
          )
        );
      }
    } catch (reorderError) {
      try {
        const latestTasks = await getBoard();

        setTasks(latestTasks);
      } catch {
        // The server could not be reached.
        // Restore the previous local board as a fallback.
        setTasks(previousTasks);
      }

      setError(getErrorMessage(reorderError));
    } finally {
      changedTasks.forEach((task) => {
        pendingTaskIdsRef.current.delete(task.id);
      });

      reorderInProgressRef.current = false;

      setSaving(false);

      flushDeferredEvents();
    }
  };

  // --------------------------------------------------
  // DRAG STATE
  // --------------------------------------------------

  const handleDragStateChange = (dragging: boolean) => {
    isDraggingRef.current = dragging;

    if (!dragging) {
      flushDeferredEvents();
    }
  };

  const dragDisabled =
    filtersAreActive || saving;

  const recentTasks = useMemo(() => {
    return [...tasks]
      .sort((a, b) => compareUpdatedAt(b.updatedAt, a.updatedAt))
      .slice(0, 6);
  }, [tasks]);

  const assigneeStats = useMemo(() => {
    const counts = new Map<string, number>();

    tasks.forEach((task) => {
      const label = task.assignee.trim() || "Unassigned";
      counts.set(label, (counts.get(label) || 0) + 1);
    });

    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [tasks]);

  // --------------------------------------------------
  // CONNECTION STATUS LABEL
  // --------------------------------------------------

  const connectionLabel: Record<
    ConnectionStatus,
    string
  > = {
    connecting: "Connecting...",
    connected: "Live",
    reconnecting: "Reconnecting...",
    disconnected: "Disconnected",
  };

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <div className="app-layout">
      <aside className="app-sidebar" aria-label="Workspace navigation">
        <div className="sidebar-top">
          <button
            type="button"
            className="sidebar-logo"
            title="Kanban Board"
            aria-label="Go to Kanban Board"
            onClick={() => setActiveView("board")}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="3" y="3" width="8" height="8" rx="2" />
              <rect x="13" y="3" width="8" height="8" rx="2" />
              <rect x="3" y="13" width="8" height="8" rx="2" />
              <rect x="13" y="13" width="8" height="8" rx="2" />
            </svg>
          </button>

          <nav className="sidebar-nav">
            <button
              type="button"
              className={`sidebar-item ${activeView === "overview" ? "active" : ""}`}
              title="Overview"
              aria-label="Overview"
              aria-pressed={activeView === "overview"}
              onClick={() => setActiveView("overview")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </button>

            <button
              type="button"
              className={`sidebar-item ${activeView === "list" ? "active" : ""}`}
              title="All Tasks"
              aria-label="All Tasks"
              aria-pressed={activeView === "list"}
              onClick={() => setActiveView("list")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </button>

            <button
              type="button"
              className={`sidebar-item ${activeView === "analytics" ? "active" : ""}`}
              title="Analytics"
              aria-label="Analytics"
              aria-pressed={activeView === "analytics"}
              onClick={() => setActiveView("analytics")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
            </button>

            <button
              type="button"
              className={`sidebar-item ${activeView === "board" ? "active" : ""}`}
              title="Kanban Board"
              aria-label="Kanban Board"
              aria-pressed={activeView === "board"}
              onClick={() => setActiveView("board")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="9" y1="3" x2="9" y2="21" />
                <line x1="15" y1="3" x2="15" y2="21" />
              </svg>
            </button>
          </nav>
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="sidebar-item"
            title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            onClick={toggleTheme}
          >
            {theme === "light" ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className={`sidebar-item ${activeView === "settings" ? "active" : ""}`}
            title="Board Settings"
            aria-label="Board Settings"
            aria-pressed={activeView === "settings"}
            onClick={() => setActiveView("settings")}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </aside>

      <div className="app-shell">
        <header className="app-header">
          <div className="header-main">
            <div className="header-brand-group">
              <span className="app-brand-name">Kanban</span>
              <span className="header-divider" aria-hidden="true" />
              <h1 className="app-title">
                {projectName.trim() || "Product Development"}
              </h1>
              <span className="team-pill">Collaborative Board</span>
            </div>

            <div className="header-actions">
              <div className="board-stats">
                <div className="stat-item">
                  <span className="stat-label">Total</span>
                  <strong className="stat-value">{tasks.length}</strong>
                </div>
                <div className="stat-item">
                  <span className="stat-label">In progress</span>
                  <strong className="stat-value">{inProgressCount}</strong>
                </div>
                <div className="stat-item">
                  <span className="stat-label">Completed</span>
                  <strong className="stat-value">{completedCount}</strong>
                </div>
              </div>

              <div
                className={`live-status ${connectionStatus === "connected"
                  ? "live"
                  : "offline"
                  }`}
                title="Real-time connection status"
              >
                <span className="live-status-dot" />
                {connectionLabel[connectionStatus]}
              </div>

              <button
                type="button"
                className="theme-toggle-button"
                onClick={toggleTheme}
                title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              >
                {theme === "light" ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" />
                    <line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" />
                    <line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                )}
                <span>{theme === "light" ? "Dark" : "Light"}</span>
              </button>

              <button
                type="button"
                className="header-avatar"
                title="Board Settings"
                aria-label="Open Board Settings"
                onClick={() => setActiveView("settings")}
              >
                KB
              </button>
            </div>
          </div>
        </header>

        <main className="main-content">
          {/* Error message */}
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>

              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
              >
                ×
              </button>
            </div>
          )}

          {/* Filters */}
          {(activeView === "board" || activeView === "list") && (
            <section className="filter-toolbar">
              <div className="search-wrapper">
                <svg
                  className="search-icon"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  className="search-input"
                  placeholder="Search tasks by title or description..."
                  value={searchText}
                  onChange={(event) =>
                    setSearchText(event.target.value)
                  }
                />
              </div>

              <div className="toolbar-controls">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => openCreateModal("Backlog")}
                  disabled={saving}
                >
                  + New task
                </button>

                <select
                  className="filter-select"
                  value={priorityFilter}
                  onChange={(event) =>
                    setPriorityFilter(
                      event.target.value as Priority | "all"
                    )
                  }
                  aria-label="Filter by priority"
                >
                  <option value="all">
                    All priorities
                  </option>

                  <option value="low">Low priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="high">High priority</option>
                </select>

                <select
                  className="filter-select"
                  value={assigneeFilter}
                  onChange={(event) =>
                    setAssigneeFilter(event.target.value)
                  }
                  aria-label="Filter by assignee"
                >
                  <option value="all">
                    All assignees
                  </option>

                  {assignees.map((assignee) => (
                    <option
                      key={assignee}
                      value={assignee}
                    >
                      {assignee}
                    </option>
                  ))}
                </select>

                {filtersAreActive && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Results summary */}
          {(activeView === "board" || activeView === "list") &&
            filtersAreActive && (
              <p className="filter-summary">
                Showing {filteredTasks.length} of {tasks.length} tasks
              </p>
            )}

          {/* Loading */}
          {loading ? (
            <div className="loading-state">
              <div className="loading-spinner" />
              <p>Loading your board...</p>
            </div>
          ) : (
            <>
              {activeView === "overview" && (
                <section className="panel-view">
                  <div className="panel-view-header">
                    <div>
                      <h2>Project Overview</h2>
                      <p>Quick summary of your collaborative board.</p>
                    </div>

                    <div className="panel-view-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => openCreateModal("Backlog")}
                      >
                        + New task
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => setActiveView("board")}
                      >
                        Open Board
                      </button>
                    </div>
                  </div>

                  <div className="overview-grid">
                    {BOARD_STATUSES.map((status) => {
                      const count = tasks.filter(
                        (task) => task.status === status
                      ).length;

                      return (
                        <div key={status} className="metric-card">
                          <span className="metric-label">{status}</span>
                          <strong className="metric-value">{count}</strong>
                        </div>
                      );
                    })}
                  </div>

                  <div className="panel-card">
                    <h3>Recently Updated Tasks</h3>

                    {recentTasks.length === 0 ? (
                      <p className="panel-empty">
                        No tasks yet. Create your first task to see activity here.
                      </p>
                    ) : (
                      <div className="recent-list">
                        {recentTasks.map((task) => (
                          <button
                            key={task.id}
                            type="button"
                            className="recent-item"
                            onClick={() => openTask(task)}
                          >
                            <div className="recent-item-main">
                              <strong>{task.title}</strong>
                              <span>
                                {task.status} · {task.assignee || "Unassigned"}
                              </span>
                            </div>
                            <span className={`priority priority-${task.priority}`}>
                              {task.priority}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {activeView === "list" && (
                <section className="panel-view">
                  <div className="panel-card">
                    <div className="panel-card-header">
                      <div>
                        <h2>All Tasks</h2>
                        <p>{filteredTasks.length} matching tasks across all stages.</p>
                      </div>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setActiveView("board")}
                      >
                        Switch to Board
                      </button>
                    </div>

                    {filteredTasks.length === 0 ? (
                      <p className="panel-empty">
                        No matching tasks found.
                      </p>
                    ) : (
                      <div className="task-table-wrapper">
                        <table className="task-table">
                          <thead>
                            <tr>
                              <th>Title</th>
                              <th>Status</th>
                              <th>Priority</th>
                              <th>Assignee</th>
                              <th>Position</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredTasks.map((task) => (
                              <tr
                                key={task.id}
                                onClick={() => openTask(task)}
                                className="task-table-row"
                              >
                                <td className="task-table-title">{task.title}</td>
                                <td>
                                  <span className="status-chip">{task.status}</span>
                                </td>
                                <td>
                                  <span className={`priority priority-${task.priority}`}>
                                    {task.priority}
                                  </span>
                                </td>
                                <td>{task.assignee || "Unassigned"}</td>
                                <td>#{task.position}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {activeView === "analytics" && (
                <section className="panel-view">
                  <div className="panel-view-header">
                    <div>
                      <h2>Board Analytics</h2>
                      <p>Live distribution by workflow stage, priority, and assignee.</p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setActiveView("board")}
                    >
                      Back to Board
                    </button>
                  </div>

                  <div className="analytics-grid">
                    <div className="panel-card">
                      <h3>By Stage</h3>
                      <div className="bar-list">
                        {BOARD_STATUSES.map((status) => {
                          const count = tasks.filter(
                            (task) => task.status === status
                          ).length;
                          const pct =
                            tasks.length > 0
                              ? Math.round((count / tasks.length) * 100)
                              : 0;

                          return (
                            <div key={status} className="bar-row">
                              <div className="bar-row-label">
                                <span>{status}</span>
                                <strong>{count} ({pct}%)</strong>
                              </div>
                              <div className="bar-track">
                                <div
                                  className="bar-fill"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="panel-card">
                      <h3>By Priority</h3>
                      <div className="bar-list">
                        {(["high", "medium", "low"] as Priority[]).map((priority) => {
                          const count = tasks.filter(
                            (task) => task.priority === priority
                          ).length;
                          const pct =
                            tasks.length > 0
                              ? Math.round((count / tasks.length) * 100)
                              : 0;

                          return (
                            <div key={priority} className="bar-row">
                              <div className="bar-row-label">
                                <span className="capitalize">{priority}</span>
                                <strong>{count} ({pct}%)</strong>
                              </div>
                              <div className="bar-track">
                                <div
                                  className={`bar-fill bar-${priority}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="panel-card">
                      <h3>Workload by Assignee</h3>
                      {assigneeStats.length === 0 ? (
                        <p className="panel-empty">No tasks yet.</p>
                      ) : (
                        <div className="bar-list">
                          {assigneeStats.map(([name, count]) => {
                            const pct =
                              tasks.length > 0
                                ? Math.round((count / tasks.length) * 100)
                                : 0;

                            return (
                              <div key={name} className="bar-row">
                                <div className="bar-row-label">
                                  <span>{name}</span>
                                  <strong>{count}</strong>
                                </div>
                                <div className="bar-track">
                                  <div
                                    className="bar-fill"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {activeView === "settings" && (
                <section className="panel-view">
                  <div className="panel-view-header">
                    <div>
                      <h2>Board Settings &amp; Sync Info</h2>
                      <p>Manage workspace details and inspect real-time collaboration state.</p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setActiveView("board")}
                    >
                      Back to Board
                    </button>
                  </div>

                  <div className="settings-grid">
                    <div className="panel-card">
                      <h3>Workspace</h3>
                      <div className="form-group">
                        <label htmlFor="workspace-name-input">Project Name</label>
                        <input
                          id="workspace-name-input"
                          type="text"
                          value={projectName}
                          maxLength={60}
                          onChange={(event) =>
                            handleProjectNameChange(event.target.value)
                          }
                          placeholder="Product Development"
                        />
                      </div>

                      <div className="form-group theme-setting-group">
                        <label>Appearance</label>
                        <div className="theme-segmented" role="group" aria-label="Theme selection">
                          <button
                            type="button"
                            className={`theme-option ${theme === "light" ? "active" : ""}`}
                            onClick={() => setTheme("light")}
                            aria-pressed={theme === "light"}
                          >
                            Light Mode
                          </button>
                          <button
                            type="button"
                            className={`theme-option ${theme === "dark" ? "active" : ""}`}
                            onClick={() => setTheme("dark")}
                            aria-pressed={theme === "dark"}
                          >
                            Dark Mode
                          </button>
                        </div>
                      </div>

                      <div className="settings-actions">
                        <button
                          type="button"
                          className="primary-button"
                          onClick={handleRefreshBoard}
                          disabled={saving}
                        >
                          Sync Board from Server
                        </button>

                        {filtersAreActive && (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={clearFilters}
                          >
                            Reset Active Filters
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="panel-card">
                      <h3>Real-Time Connection</h3>
                      <dl className="info-list">
                        <div>
                          <dt>SSE Status</dt>
                          <dd>{connectionLabel[connectionStatus]}</dd>
                        </div>
                        <div>
                          <dt>Client Session ID</dt>
                          <dd className="mono-text">{CLIENT_ID}</dd>
                        </div>
                        <div>
                          <dt>Total Tasks</dt>
                          <dd>{tasks.length}</dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                </section>
              )}

              {activeView === "board" && (
                <>
                  {filteredTasks.length === 0 ? (
                    <div className="empty-board">
                      {tasks.length === 0 ? (
                        <>
                          <h2>Your board is empty</h2>
                          <p>
                            Create your first task to get started.
                          </p>

                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => openCreateModal("Backlog")}
                          >
                            + Create your first task
                          </button>
                        </>
                      ) : (
                        <>
                          <h2>No matching tasks</h2>
                          <p>
                            Try changing your search or filters.
                          </p>

                          <button
                            type="button"
                            className="text-button"
                            onClick={clearFilters}
                          >
                            Clear filters
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <Board
                      tasks={filteredTasks}
                      onTaskClick={openTask}
                      onReorder={handleReorder}
                      onQuickAdd={openCreateModal}
                      dragDisabled={dragDisabled}
                      onDragStateChange={
                        handleDragStateChange
                      }
                    />
                  )}
                </>
              )}
            </>
          )}

          {saving && (
            <div className="saving-indicator">
              Saving changes...
            </div>
          )}
        </main>
      </div>

      {/* CREATE TASK MODAL */}
      {createModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeCreateModal();
            }
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-task-title"
          >
            <div className="modal-header">
              <h2 id="create-task-title">
                Create a task
              </h2>

              <button
                type="button"
                className="close-button"
                onClick={closeCreateModal}
                disabled={saving}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <TaskForm
              key={createDefaultStatus}
              defaultStatus={createDefaultStatus}
              onSubmit={handleCreateTask}
              onCancel={closeCreateModal}
              isSaving={saving}
              submitLabel="Create task"
            />
          </div>
        </div>
      )}

      {/* TASK DETAILS DRAWER */}
      {selectedTask && (
        <div
          className="drawer-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeTaskDrawer();
            }
          }}
        >
          <aside
            className="task-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-drawer-title"
          >
            <div className="drawer-header">
              <div>
                <h2 id="task-drawer-title">
                  Task details
                </h2>

                <p className="drawer-subtitle">
                  Edit the task information below.
                </p>
              </div>

              <button
                type="button"
                className="close-button"
                onClick={closeTaskDrawer}
                disabled={saving}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <TaskForm
              key={selectedTask.id}
              initialTask={selectedTask}
              onSubmit={handleUpdateTask}
              onCancel={closeTaskDrawer}
              isSaving={saving}
              submitLabel="Save changes"
            />

            <div className="drawer-footer">
              <button
                type="button"
                className="danger-button"
                onClick={handleDeleteTask}
                disabled={saving}
              >
                Delete task
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default App;