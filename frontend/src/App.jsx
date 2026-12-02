import { useEffect, useState } from "react";
import { addTask, deleteTask, getTasks, updateTask } from "./services/taskServices";
import "./App.css";

function App() {
    const [tasks, setTasks] = useState([]);
    const [currentTask, setCurrentTask] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        getTasks()
            .then(setTasks)
            .catch(() => setError("Unable to load tasks. Please try again."))
            .finally(() => setLoading(false));
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        const taskText = currentTask.trim();
        if (!taskText) return;

        setError("");
        try {
            const created = await addTask({ task: taskText });
            setTasks((current) => [created, ...current]);
            setCurrentTask("");
        } catch (requestError) {
            setError(requestError.message);
        }
    };

    const handleUpdate = async (task) => {
        setError("");
        const previous = tasks;
        setTasks((current) =>
            current.map((item) => item._id === task._id
                ? { ...item, completed: !item.completed }
                : item)
        );

        try {
            const updated = await updateTask(task._id, { completed: !task.completed });
            setTasks((current) => current.map((item) => item._id === updated._id ? updated : item));
        } catch (requestError) {
            setTasks(previous);
            setError(requestError.message);
        }
    };

    const handleDelete = async (id) => {
        setError("");
        const previous = tasks;
        setTasks((current) => current.filter((task) => task._id !== id));

        try {
            await deleteTask(id);
        } catch (requestError) {
            setTasks(previous);
            setError(requestError.message);
        }
    };

    return (
        <main className="app">
            <section className="task-card">
                <p className="eyebrow">Three-tier AWS practice project</p>
                <h1>Task Manager</h1>

                <form onSubmit={handleSubmit} className="task-form">
                    <input
                        value={currentTask}
                        onChange={(event) => setCurrentTask(event.target.value)}
                        placeholder="Add a new task"
                        maxLength={200}
                        required
                        aria-label="Task text"
                    />
                    <button type="submit">Add task</button>
                </form>

                {error && <div className="error" role="alert">{error}</div>}
                {loading && <p className="status">Loading tasks...</p>}

                {!loading && tasks.length === 0 && (
                    <p className="status">No tasks yet.</p>
                )}

                <div className="task-list">
                    {tasks.map((task) => (
                        <article className="task-row" key={task._id}>
                            <input
                                type="checkbox"
                                checked={task.completed}
                                onChange={() => handleUpdate(task)}
                                aria-label={`Mark ${task.task} complete`}
                            />
                            <span className={task.completed ? "completed" : ""}>
                                {task.task}
                            </span>
                            <button
                                className="delete-button"
                                type="button"
                                onClick={() => handleDelete(task._id)}
                            >
                                Delete
                            </button>
                        </article>
                    ))}
                </div>
            </section>
        </main>
    );
}

export default App;
