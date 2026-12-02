import uuid

from locust import HttpUser, between, task


class TaskManagerUser(HttpUser):
    wait_time = between(1, 3)

    def on_start(self):
        response = self.client.post(
            "/api/tasks",
            json={"task": f"Load test task {uuid.uuid4()}"},
            name="POST /api/tasks",
        )
        self.task_id = response.json().get("_id") if response.ok else None

    @task(4)
    def list_tasks(self):
        self.client.get("/api/tasks", name="GET /api/tasks")

    @task(2)
    def update_task(self):
        if self.task_id:
            self.client.put(
                f"/api/tasks/{self.task_id}",
                json={"completed": True},
                name="PUT /api/tasks/:id",
            )

    def on_stop(self):
        if self.task_id:
            self.client.delete(
                f"/api/tasks/{self.task_id}",
                name="DELETE /api/tasks/:id",
            )
