const { MongoClient } = require("mongodb");

const KEEP_DAYS = 180;

let connecting;

// Connects on first use, then shares one connection pool for the app's lifetime.
// A client whose first connection fails can't be reused, so the next call
// starts over with a new one.
const getCollection = () => {
  if (!connecting) {
    const client = new MongoClient(process.env.MONGODB_URI, {
      // Passed separately so the password needs no URL encoding
      auth: {
        username: process.env.MONGODB_USERNAME,
        password: process.env.MONGODB_PASSWORD,
      },
      serverSelectionTimeoutMS: 5000,
    });
    connecting = client.connect().then(
      async () => {
        const collection = client.db("lotteryquickpicklog").collection("log");
        try {
          // MongoDB deletes entries once they reach this age. To change
          // KEEP_DAYS later, drop this index first.
          await collection.createIndex(
            { timestamp: 1 },
            { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 }
          );
        } catch (error) {
          console.error("Could not set log expiry:", error.message);
        }
        return collection;
      },
      (error) => {
        connecting = undefined;
        throw error;
      }
    );
  }
  return connecting;
};

if (!process.env.MONGODB_URI) {
  console.warn("MONGODB_URI is not set: usage will not be logged");
}

// Never throws or rejects: a database problem must not break the app.
const logData = async (entry) => {
  if (!process.env.MONGODB_URI) return;
  try {
    const collection = await getCollection();
    await collection.insertOne(entry);
  } catch (error) {
    console.error("Could not log usage:", error.message);
  }
};

// Newest first. Unlike logData, rejects if the database can't be read.
const getLog = async (limit) => {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
  const collection = await getCollection();
  return collection.find().sort({ timestamp: -1 }).limit(limit).toArray();
};

module.exports = { logData, getLog };
