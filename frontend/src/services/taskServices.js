const apiUrl = "/api/tasks";

async function request(path, options = {}) {
    const response = await fetch(path, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers,
        },
    });

    if (!response.ok) {
        let message = "The request failed";
        try {
            const body = await response.json();
            message = body.message || message;
        } catch {
            // Keep the generic message if the response is not JSON.
        }
        throw new Error(message);
    }

    if (response.status === 204) return null;
    return response.json();
}

export function getTasks() {
    return request(apiUrl);
}

export function addTask(task) {
    return request(apiUrl, {
        method: "POST",
        body: JSON.stringify(task),
    });
}

export function updateTask(id, task) {
    return request(`${apiUrl}/${id}`, {
        method: "PUT",
        body: JSON.stringify(task),
    });
}

export function deleteTask(id) {
    return request(`${apiUrl}/${id}`, { method: "DELETE" });
}
