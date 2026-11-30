
export type Priority = "low" | "medium" | "high";

export type Status =
    | "Backlog"
    | "Todo"
    | "In Progress"
    | "Done";

export const BOARD_STATUSES: Status[] = [
    "Backlog",
    "Todo",
    "In Progress",
    "Done"
];

export interface Task {
    id: string;
    title: string;
    description: string;
    priority: Priority;
    assignee: string;
    status: Status;
    position: number;
    updatedAt: string;
}


export interface TaskInput {
    title: string;
    description: string;
    priority: Priority;
    assignee: string;
    status: Status;
}

export type TaskUpdate = Partial<TaskInput> & {
    position?: number;
};
