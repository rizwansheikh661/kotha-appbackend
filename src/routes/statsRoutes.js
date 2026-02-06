const express = require("express");
const router = express.Router();
const { getStats } = require("../conteoller/statsController");
const auth = require('../middleware/authMiddleware..js');

// If child token, returns that child's stats.
// If parent token, pass ?childId=<id> to get that child's stats.
router.get("/", auth, getStats);

module.exports = router;
