const mongoose = require("mongoose");

const rulesSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: { type: String },
    type: { type: String },
    targetChildren: [{ type: mongoose.Schema.Types.ObjectId, ref: "Child" }],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Rules", rulesSchema);
