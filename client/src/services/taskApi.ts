
import type {
    Task,
    TaskInput,
    TaskUpdate
} from "../types/task";


// ==========================================
// CONFIGURATION
// ==========================================

const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:5000/api";


function createClientId(): string {

    if (
        typeof crypto !== "undefined" &&
        typeof crypto.randomUUID === "function"
    ) {
        return crypto.randomUUID();
    }

    return `client-${Date.now()}-${Math.random()}`;

}

export const CLIENT_ID = createClientId();


// ==========================================
// API ERROR CLASS
// ==========================================

export class ApiError extends Error {

    status: number;
    payload: unknown;

    constructor(
        message: string,
        status: number,
        payload: unknown
    ) {

        super(message);

        this.name = "ApiError";
        this.status = status;
        this.payload = payload;

    }

}


// ==========================================
// COMMON API REQUEST FUNCTION
// ==========================================

async function apiRequest<T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<T> {

    const headers = new Headers(options.headers);

    headers.set("X-Client-Id", CLIENT_ID);

    if (
        options.body &&
        !headers.has("Content-Type")
    ) {
        headers.set("Content-Type", "application/json");
    }

    const response = await fetch(
        `${API_BASE_URL}${endpoint}`,
        {
            ...options,
            headers
        }
    );

    const data: unknown = await response
        .json()
        .catch(() => null);

    if (!response.ok) {

        const message =
            typeof data === "object" &&
                data !== null &&
                "message" in data &&
                typeof data.message === "string"
                ? data.message
                : `Request failed: ${response.status}`;

        throw new ApiError(
            message,
            response.status,
            data
        );

    }

    if (data === null) {

        throw new Error(
            "Invalid response received from server"
        );

    }

    return data as T;

}


// ==========================================
// GET BOARD
// ==========================================

export const getBoard = async (
    signal?: AbortSignal
): Promise<Task[]> => {

    const data = await apiRequest<{ tasks: Task[] }>(
        "/board",
        {
            method: "GET",
            signal
        }
    );

    return data.tasks;

};


// ==========================================
// CREATE TASK
// ==========================================

export const createTask = async (
    taskData: TaskInput
): Promise<Task> => {

    const data = await apiRequest<{ task: Task }>(
        "/tasks",
        {
            method: "POST",
            body: JSON.stringify(taskData)
        }
    );

    return data.task;

};


// ==========================================
// UPDATE TASK
// Includes expected timestamp for concurrency
// ==========================================

export const updateTask = async (
    id: string,
    updates: TaskUpdate,
    expectedUpdatedAt?: string
): Promise<Task> => {

    const data = await apiRequest<{ task: Task }>(
        `/tasks/${encodeURIComponent(id)}`,
        {
            method: "PATCH",

            body: JSON.stringify({
                ...updates,
                ...(expectedUpdatedAt
                    ? { expectedUpdatedAt }
                    : {})
            })
        }
    );

    return data.task;

};


// ==========================================
// DELETE TASK
// Includes version through If-Match
// ==========================================

export const deleteTask = (
    id: string,
    expectedUpdatedAt?: string
) => {

    const headers: Record<string, string> = {};

    if (expectedUpdatedAt) {
        headers["If-Match"] = expectedUpdatedAt;
    }

    return apiRequest<{ id: string }>(
        `/tasks/${encodeURIComponent(id)}`,
        {
            method: "DELETE",
            headers
        }
    );

};


// ==========================================
// SSE CONNECTION URL
// ==========================================

export const getEventsUrl = () => {

    return (
        `${API_BASE_URL}/events` +
        `?clientId=${encodeURIComponent(CLIENT_ID)}`
    );

};
