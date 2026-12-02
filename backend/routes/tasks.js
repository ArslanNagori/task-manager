const express = require("express");
const mongoose = require("mongoose");
const Task = require("../models/task");

const router = express.Router();

function isValidObjectId(id) {
    return mongoose.isValidObjectId(id);
}

router.post("/", async (req, res, next) => {
    try {
        const task = await Task.create({
            task: req.body.task,
            completed: req.body.completed === true,
        });
        res.status(201).json(task);
    } catch (error) {
        next(error);
    }
});

router.get("/", async (req, res, next) => {
    try {
        const tasks = await Task.find().sort({ createdAt: -1 });
        res.json(tasks);
    } catch (error) {
        next(error);
    }
});

router.put("/:id", async (req, res, next) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: "Invalid task id" });
        }

        const updates = {};
        if (typeof req.body.completed === "boolean") {
            updates.completed = req.body.completed;
        }
        if (typeof req.body.task === "string") {
            updates.task = req.body.task;
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ message: "No valid task fields provided" });
        }

        const task = await Task.findByIdAndUpdate(req.params.id, updates, {
            new: true,
            runValidators: true,
        });

        if (!task) {
            return res.status(404).json({ message: "Task not found" });
        }

        res.json(task);
    } catch (error) {
        next(error);
    }
});

router.delete("/:id", async (req, res, next) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: "Invalid task id" });
        }

        const task = await Task.findByIdAndDelete(req.params.id);
        if (!task) {
            return res.status(404).json({ message: "Task not found" });
        }

        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

module.exports = router;
