const mongoose = require('mongoose');
const uri = "";

async function test() {
  try {
    await mongoose.connect(uri);
    console.log("Mongoose connected successfully");
  } catch (err) {
    console.error("Mongoose connection error:", err);
  } finally {
    await mongoose.disconnect();
  }
}

test();
