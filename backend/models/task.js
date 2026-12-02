const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
    {
        task: {
            type: String,
            required: [true, "Task text is required"],
            trim: true,
            minlength: [1, "Task text cannot be empty"],
            maxlength: [200, "Task text cannot exceed 200 characters"],
        },
        completed: {
            type: Boolean,
            default: false,
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model("Task", taskSchema);
