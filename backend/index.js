const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const tasks = require("./routes/tasks");
const { connectDatabase, disconnectDatabase } = require("./db");

const app = express();
const port = process.env.PORT || 8080;
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost";

app.use(helmet());
app.use(express.json({ limit: "32kb" }));
app.use(cors({
    origin: frontendOrigin === "*" ? true : frontendOrigin.split(",").map((origin) => origin.trim()),
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
}));
app.use("/api", rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
}));

app.get("/ok", (req, res) => {
    res.status(200).json({ status: "ok" });
});

app.get("/api/health", (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({
        status: ready ? "healthy" : "unhealthy",
        database: mongoose.connection.readyState,
    });
});

app.use("/api/tasks", tasks);

app.use((req, res) => {
    res.status(404).json({ message: "Not found" });
});

app.use((error, req, res, next) => {
    console.error(error);
    res.status(error.status || 500).json({
        message: error.status ? error.message : "Internal server error",
    });
});

async function start() {
    await connectDatabase();

    const server = app.listen(port, "0.0.0.0", () => {
        console.log(`Task Manager API listening on port ${port}`);
    });

    const shutdown = async (signal) => {
        console.log(`${signal} received. Shutting down.`);
        server.close(async () => {
            await disconnectDatabase();
            process.exit(0);
        });
    };

    process.once("SIGTERM", () => shutdown("SIGTERM"));
    process.once("SIGINT", () => shutdown("SIGINT"));
}

start().catch((error) => {
    console.error("Failed to start server:", error.message);
    process.exit(1);
});
