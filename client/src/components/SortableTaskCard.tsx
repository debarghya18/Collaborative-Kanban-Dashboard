
import { useSortable } from "@dnd-kit/react/sortable";

import type { Task, Status } from "../types/task";

import TaskCard from "./TaskCard";

interface SortableTaskCardProps {
    task: Task;
    index: number;
    status: Status;
    onClick: (task: Task) => void;
    disabled?: boolean;
}

function SortableTaskCard({
    task,
    index,
    status,
    onClick,
    disabled = false
}: SortableTaskCardProps) {

    const { ref, isDragging } = useSortable({
        id: task.id,
        index,
        group: status,
        type: "task",
        accept: "task",
        disabled
    });

    return (
        <div
            ref={ref}
            className="sortable-task"
            data-dragging={isDragging}
        >
            <TaskCard
                task={task}
                onClick={onClick}
            />
        </div>
    );
}

export default SortableTaskCard;
