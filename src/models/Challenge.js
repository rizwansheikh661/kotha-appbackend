const mongoose = require("mongoose");

const challengeSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String },
    categories: { type: [String], default: [] },
    totalDays: { type: Number, default: 7, min: 1 },
    coinValue: { type: Number, default: 0, min: 0 },
    daysRemaining: { type: Number, default: 7, min: 0 },
    image: { type: String },
    child: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Child",
      required: true,
    },
    assignedBy: {
      id: { type: String },
      role: { type: String, enum: ["user", "family", "child"] },
      name: { type: String },
    },
    verified: { type: Boolean, default: false },
    completed: { type: Boolean, default: false },
  },
  { timestamps: true }
);


challengeSchema.index(
  { title: 1 },
  { unique: true, partialFilterExpression: { title: { $exists: true } } }
);

// Automatically set daysRemaining to totalDays on creation
challengeSchema.pre('save', function(next) {
  if (this.isNew || this.daysRemaining === undefined) {
    this.daysRemaining = this.totalDays;
  }
  next();
});

// Method to decrement daysRemaining, ensuring it doesn't go below zero
challengeSchema.methods.decrementDay = function() {
  if (this.daysRemaining > 0) {
    this.daysRemaining -= 1;
    return this.save();
  }
  return Promise.resolve(this);
};

module.exports = mongoose.model("Challenge", challengeSchema);
