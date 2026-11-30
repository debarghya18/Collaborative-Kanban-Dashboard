
import type { Task } from "../types/task";

export const mockTasks: Task[] = [
    {
        id: "task101",
        title: "Design Login Page",
        description: "Create the login interface and responsive layout.",
        priority: "high",
        assignee: "Chitrak",
        status: "Backlog",
        position: 1,
        updatedAt: "2026-12-01T09:00:00.000Z"
    },
    {
        id: "task102",
        title: "Research Competitors",
        description: "Analyse competing project management products.",
        priority: "low",
        assignee: "Rahul",
        status: "Backlog",
        position: 2,
        updatedAt: "2026-12-01T10:00:00.000Z"
    },
    {
        id: "task103",
        title: "Build Authentication UI",
        description: "Implement login and signup forms.",
        priority: "high",
        assignee: "Debarghya",
        status: "Todo",
        position: 1,
        updatedAt: "2026-12-01T11:00:00.000Z"
    },
    {
        id: "task104",
        title: "Create Navbar",
        description: "Build navigation and responsive menu.",
        priority: "medium",
        assignee: "Chitrak",
        status: "Todo",
        position: 2,
        updatedAt: "2026-12-01T12:00:00.000Z"
    },
    {
        id: "task105",
        title: "Develop Backend APIs",
        description: "Implement REST endpoints using Express.",
        priority: "high",
        assignee: "Rahul",
        status: "In Progress",
        position: 1,
        updatedAt: "2026-12-01T13:00:00.000Z"
    },
    {
        id: "task106",
        title: "Configure MongoDB",
        description: "Connect the application to MongoDB Atlas.",
        priority: "medium",
        assignee: "Chitrak",
        status: "In Progress",
        position: 2,
        updatedAt: "2026-12-01T14:00:00.000Z"
    },
    {
        id: "task107",
        title: "Set Up Git Repository",
        description: "Initialise Git and configure the project repository.",
        priority: "low",
        assignee: "Debarghya",
        status: "Done",
        position: 1,
        updatedAt: "2026-12-01T15:00:00.000Z"
    },
    {
        id: "task108",
        title: "Create Project Structure",
        description: "Set up the initial React and Express folders.",
        priority: "medium",
        assignee: "Chitrak",
        status: "Done",
        position: 2,
        updatedAt: "2026-12-01T16:00:00.000Z"
    }
];
