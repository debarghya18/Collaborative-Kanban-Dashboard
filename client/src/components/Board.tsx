import { useMemo, useState } from "react";
import TaskCard from "./TaskCard";
import {
    BOARD_STATUSES,
    type Status,
    type Task,
} from "../types/task";

interface BoardProps {
    tasks: Task[];
    onTaskClick: (task: Task) => void;
    onReorder: (reorderedTasks: Task[]) => void | Promise<void>;
    onQuickAdd?: (status: Status) => void;
    dragDisabled?: boolean;
    onDragStateChange?: (isDragging: boolean) => void;
}

interface DropTarget {
    status: Status;
    index: number;
}

export default function Board({
    tasks,
    onTaskClick,
    onReorder,
    onQuickAdd,
    dragDisabled = false,
    onDragStateChange,
}: BoardProps) {
    const [draggingTaskId, setDraggingTaskId] = useState<string | null>(
        null
    );

    const [dropTarget, setDropTarget] = useState<DropTarget | null>(
        null
    );

    // Group tasks by their status and sort them by position.
    const groupedTasks = useMemo(() => {
        const groups = {} as Record<Status, Task[]>;

        BOARD_STATUSES.forEach((status) => {
            groups[status] = [];
        });

        tasks.forEach((task) => {
            if (groups[task.status]) {
                groups[task.status].push(task);
            }
        });

        BOARD_STATUSES.forEach((status) => {
            groups[status].sort(
                (a, b) => a.position - b.position
            );
        });

        return groups;
    }, [tasks]);

    const handleDragStart = (
        event: React.DragEvent<HTMLDivElement>,
        task: Task
    ) => {
        if (dragDisabled) {
            event.preventDefault();
            return;
        }

        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", task.id);

        setDraggingTaskId(task.id);
        onDragStateChange?.(true);
    };

    const handleDragEnd = () => {
        setDraggingTaskId(null);
        setDropTarget(null);
        onDragStateChange?.(false);
    };

    const allowDrop = (
        event: React.DragEvent<HTMLElement>
    ) => {
        if (dragDisabled) return;

        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
    };

    // Move a task to another position or another column.
    const moveTask = (
        taskId: string,
        targetStatus: Status,
        targetIndex: number
    ) => {
        const sourceTask = tasks.find(
            (task) => task.id === taskId
        );

        if (!sourceTask) return;

        if (sourceTask.status === targetStatus) {
            const currentIndex = groupedTasks[targetStatus].findIndex(
                (task) => task.id === taskId
            );

            if (currentIndex === targetIndex) return;
        }

        // Create independent task lists for each column.
        const updatedGroups = {} as Record<Status, Task[]>;

        BOARD_STATUSES.forEach((status) => {
            updatedGroups[status] = [...groupedTasks[status]];
        });

        const sourceStatus = sourceTask.status;
        const sourceList = updatedGroups[sourceStatus];

        const sourceIndex = sourceList.findIndex(
            (task) => task.id === taskId
        );

        if (sourceIndex === -1) return;

        // Remove the dragged task from its current column.
        sourceList.splice(sourceIndex, 1);

        const insertionIndex = Math.max(
            0,
            Math.min(
                targetIndex,
                updatedGroups[targetStatus].length
            )
        );

        // Insert the task into its destination column.
        const movedTask: Task = {
            ...sourceTask,
            status: targetStatus,
        };

        updatedGroups[targetStatus].splice(
            insertionIndex,
            0,
            movedTask
        );

        // Recalculate positions for every column.
        const reorderedTasks = BOARD_STATUSES.flatMap((status) =>
            updatedGroups[status].map((task, index) => ({
                ...task,
                status,
                position: index + 1,
            }))
        );

        void onReorder(reorderedTasks);
    };

    const handleTaskDrop = (
        event: React.DragEvent<HTMLDivElement>,
        targetTask: Task,
        targetIndex: number
    ) => {
        event.preventDefault();
        event.stopPropagation();

        if (dragDisabled) return;

        const draggedTaskId =
            event.dataTransfer.getData("text/plain") ||
            draggingTaskId;

        if (!draggedTaskId || draggedTaskId === targetTask.id) {
            setDropTarget(null);
            return;
        }

        moveTask(
            draggedTaskId,
            targetTask.status,
            targetIndex
        );

        setDropTarget(null);
    };

    const handleColumnDrop = (
        event: React.DragEvent<HTMLElement>,
        status: Status
    ) => {
        event.preventDefault();
        event.stopPropagation();

        if (dragDisabled) return;

        const draggedTaskId =
            event.dataTransfer.getData("text/plain") ||
            draggingTaskId;

        if (!draggedTaskId) return;

        moveTask(
            draggedTaskId,
            status,
            groupedTasks[status].length
        );

        setDropTarget(null);
    };

    return (
        <div className="board">
            {dragDisabled && tasks.length > 0 && (
                <p className="drag-disabled-note">
                    Clear your search and filters to enable drag-and-drop.
                </p>
            )}

            <div className="board-grid">
                {BOARD_STATUSES.map((status) => {
                    const columnTasks = groupedTasks[status];

                    const isColumnDropTarget =
                        dropTarget?.status === status &&
                        dropTarget.index === columnTasks.length;

                    return (
                        <section
                            key={status}
                            className={`kanban-column ${isColumnDropTarget ? "is-drop-target" : ""
                                }`}
                            onDragOver={allowDrop}
                            onDrop={(event) =>
                                handleColumnDrop(event, status)
                            }
                        >
                            <div className="column-header">
                                <div className="column-title-group">
                                    <h2 className="column-title">{status}</h2>

                                    <span className="column-count">
                                        {columnTasks.length}
                                    </span>
                                </div>

                                {onQuickAdd && (
                                    <button
                                        type="button"
                                        className="column-icon-button"
                                        onClick={() => onQuickAdd(status)}
                                        aria-label={`Add task to ${status}`}
                                        title={`Add task to ${status}`}
                                    >
                                        +
                                    </button>
                                )}
                            </div>

                            <div className="task-list">
                                {columnTasks.map((task, index) => {
                                    const isDragging =
                                        draggingTaskId === task.id;

                                    const isDropTarget =
                                        dropTarget?.status === status &&
                                        dropTarget.index === index;

                                    return (
                                        <div
                                            key={task.id}
                                            className={`board-task-item ${isDragging ? "is-dragging" : ""
                                                } ${isDropTarget ? "is-drop-target" : ""
                                                }`}
                                            draggable={!dragDisabled}
                                            onDragStart={(event) =>
                                                handleDragStart(event, task)
                                            }
                                            onDragEnd={handleDragEnd}
                                            onDragOver={(event) => {
                                                if (dragDisabled) return;

                                                event.preventDefault();

                                                setDropTarget({
                                                    status,
                                                    index,
                                                });
                                            }}
                                            onDrop={(event) =>
                                                handleTaskDrop(
                                                    event,
                                                    task,
                                                    index
                                                )
                                            }
                                        >
                                            <TaskCard
                                                task={task}
                                                onClick={() => onTaskClick(task)}
                                            />
                                        </div>
                                    );
                                })}

                                {columnTasks.length === 0 && (
                                    <div className="empty-column">
                                        <span>No tasks yet</span>
                                        <span>Drag a task here</span>
                                    </div>
                                )}

                                {columnTasks.length > 0 && (
                                    <div
                                        className={`column-drop-area ${isColumnDropTarget
                                                ? "is-drop-target"
                                                : ""
                                            }`}
                                        onDragOver={(event) => {
                                            if (dragDisabled) return;

                                            event.preventDefault();

                                            setDropTarget({
                                                status,
                                                index: columnTasks.length,
                                            });
                                        }}
                                        onDrop={(event) =>
                                            handleColumnDrop(event, status)
                                        }
                                    />
                                )}
                            </div>

                            {onQuickAdd && (
                                <button
                                    type="button"
                                    className="column-add-button"
                                    onClick={() => onQuickAdd(status)}
                                >
                                    + New
                                </button>
                            )}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
