const mongoose = require("mongoose");

async function connectDatabase() {
    const mongoUri = process.env.MONGO_URI || process.env.MONGO_CONN_STR;

    if (!mongoUri) {
        throw new Error("MONGO_URI is required");
    }

    await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB.");
}

async function disconnectDatabase() {
    await mongoose.disconnect();
}

module.exports = { connectDatabase, disconnectDatabase };
