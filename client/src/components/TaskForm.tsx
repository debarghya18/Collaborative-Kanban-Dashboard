
import { useState, type FormEvent } from "react";

import type {
    Task,
    TaskInput,
    Priority,
    Status
} from "../types/task";

import { BOARD_STATUSES } from "../types/task";

interface TaskFormProps {
    initialTask?: Task;
    defaultStatus?: Status;
    onSubmit: (data: TaskInput) => Promise<void>;
    onCancel: () => void;
    isSaving: boolean;
    submitLabel: string;
}

function TaskForm({
    initialTask,
    defaultStatus = "Backlog",
    onSubmit,
    onCancel,
    isSaving,
    submitLabel
}: TaskFormProps) {

    const [formData, setFormData] = useState<TaskInput>({
        title: initialTask?.title ?? "",
        description: initialTask?.description ?? "",
        priority: initialTask?.priority ?? "medium",
        assignee: initialTask?.assignee ?? "",
        status: initialTask?.status ?? defaultStatus
    });

    const handleSubmit = async (
        event: FormEvent<HTMLFormElement>
    ) => {
        event.preventDefault();
        await onSubmit(formData);
    };

    return (
        <form className="task-form" onSubmit={handleSubmit}>

            <div className="form-group">
                <label htmlFor="task-title">Task Title *</label>

                <input
                    id="task-title"
                    type="text"
                    placeholder="Enter task title"
                    value={formData.title}
                    onChange={e =>
                        setFormData({
                            ...formData,
                            title: e.target.value
                        })
                    }
                    maxLength={120}
                    required
                />
            </div>

            <div className="form-group">
                <label htmlFor="task-description">Description</label>

                <textarea
                    id="task-description"
                    placeholder="Describe the task..."
                    value={formData.description}
                    onChange={e =>
                        setFormData({
                            ...formData,
                            description: e.target.value
                        })
                    }
                    rows={4}
                />
            </div>

            <div className="form-row">

                <div className="form-group">
                    <label htmlFor="task-priority">Priority</label>

                    <select
                        id="task-priority"
                        value={formData.priority}
                        onChange={e =>
                            setFormData({
                                ...formData,
                                priority: e.target.value as Priority
                            })
                        }
                    >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                    </select>
                </div>

                <div className="form-group">
                    <label htmlFor="task-status">Status</label>

                    <select
                        id="task-status"
                        value={formData.status}
                        onChange={e =>
                            setFormData({
                                ...formData,
                                status: e.target.value as Status
                            })
                        }
                    >
                        {BOARD_STATUSES.map(status => (
                            <option key={status} value={status}>
                                {status}
                            </option>
                        ))}
                    </select>
                </div>

            </div>

            <div className="form-group">
                <label htmlFor="task-assignee">Assignee</label>

                <input
                    id="task-assignee"
                    type="text"
                    placeholder="Enter assignee name"
                    value={formData.assignee}
                    onChange={e =>
                        setFormData({
                            ...formData,
                            assignee: e.target.value
                        })
                    }
                />
            </div>

            <div className="form-actions">

                <button
                    type="button"
                    className="btn-secondary"
                    onClick={onCancel}
                    disabled={isSaving}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="btn-primary"
                    disabled={isSaving || !formData.title.trim()}
                >
                    {isSaving ? "Saving..." : submitLabel}
                </button>

            </div>

        </form>
    );
}

export default TaskForm;
