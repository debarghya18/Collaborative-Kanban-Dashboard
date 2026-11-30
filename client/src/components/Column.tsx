
import { useDroppable } from "@dnd-kit/react";

import { CollisionPriority } from "@dnd-kit/abstract";

import type { Task, Status } from "../types/task";

import SortableTaskCard from "./SortableTaskCard";

interface ColumnProps {
    status: Status;
    tasks: Task[];
    onTaskClick: (task: Task) => void;
    disabled?: boolean;
}

function Column({
    status,
    tasks,
    onTaskClick,
    disabled = false
}: ColumnProps) {

    const statusClass = status
        .toLowerCase()
        .replace(/\s+/g, "-");

    // Make the entire column a drop target
    const { ref, isDropTarget } = useDroppable({
        id: `column:${status}`,
        type: "column",
        accept: "task",
        collisionPriority: CollisionPriority.Low,
        disabled
    });

    return (
        <section
            ref={ref}
            className={`board-column column-${statusClass} ${isDropTarget ? "column-drop-target" : ""
                }`}
        >

            <div className="column-header">

                <div className="column-title">

                    <span className="column-indicator" />

                    <h2>{status}</h2>

                    <span className="task-count">
                        {tasks.length}
                    </span>

                </div>

            </div>

            <div className="column-tasks">

                {tasks.length === 0 ? (

                    <div className="empty-column">
                        Drop tasks here
                    </div>

                ) : (

                    tasks.map((task, index) => (

                        <SortableTaskCard
                            key={task.id}
                            task={task}
                            index={index}
                            status={status}
                            onClick={onTaskClick}
                            disabled={disabled}
                        />

                    ))

                )}

            </div>

        </section>
    );
}

export default Column;
