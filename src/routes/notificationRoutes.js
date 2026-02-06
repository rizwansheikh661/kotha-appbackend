const express = require("express");
const router = express.Router();
const { getNotifications, markAsRead, markAllAsRead } = require("../conteoller/notificationController");
const auth = require('../middleware/authMiddleware..js');

router.get("/", auth, getNotifications);
router.post("/:id/read", auth, markAsRead);
router.post("/mark-all-read", auth, markAllAsRead);

module.exports = router;