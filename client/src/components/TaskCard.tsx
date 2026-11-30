import type { Task } from "../types/task";

interface TaskCardProps {
    task: Task;
    onClick: (task: Task) => void;
}

function getInitials(name: string): string {
    if (!name.trim()) return "?";

    return name
        .trim()
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
}

function formatUpdatedAt(isoTimestamp: string): string {
    const parsed = new Date(isoTimestamp);

    if (Number.isNaN(parsed.getTime())) {
        return "Just now";
    }

    const diffMs = Date.now() - parsed.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);

    if (diffMinutes < 1) return "Just now";
    if (diffMinutes < 60) return `${diffMinutes}m ago`;

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) {
        return `${diffDays} ${diffDays === 1 ? "day" : "days"}`;
    }

    return parsed.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
    });
}

function TaskCard({ task, onClick }: TaskCardProps) {
    return (
        <article
            className="task-card"
            role="button"
            tabIndex={0}
            aria-label={`Open task ${task.title}`}
            onClick={() => onClick(task)}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onClick(task);
                }
            }}
        >
            <div className="task-card-top">
                <span className={`priority priority-${task.priority}`}>
                    {task.priority}
                </span>

                <span className="task-time" title={task.updatedAt}>
                    <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                    </svg>
                    {formatUpdatedAt(task.updatedAt)}
                </span>
            </div>

            <h3>{task.title}</h3>

            <p className="task-description">
                {task.description || "No description provided."}
            </p>

            <div className="task-card-footer">
                <div className="task-meta">
                    <span className="task-id">
                        #{task.id.slice(-4).toUpperCase()}
                    </span>
                    <span className="task-position">
                        Pos {task.position}
                    </span>
                </div>

                <div className="assignee">
                    <span className="assignee-name">
                        {task.assignee || "Unassigned"}
                    </span>
                    <span className="avatar">
                        {getInitials(task.assignee)}
                    </span>
                </div>
            </div>
        </article>
    );
}

export default TaskCard;
