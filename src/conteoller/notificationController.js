const Notification = require("../models/Notification");
const Child = require("../models/Child");
const User = require("../models/User");

exports.getNotifications = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }

    let notifications = [];
    if (user.role === "child") {
      // For child, get notifications where recipient is the child
      const childId = user.childId;
      if (!childId) {
        return res
          .status(400)
          .json({ status: false, message: "Child ID not found" });
      }
      notifications = await Notification.find({
        recipient: childId,
        recipientModel: "Child",
        read: false,
      }).sort({ createdAt: -1 });
    } else {
      // For parent, get notifications for themselves and for their children
      const parentId = user.userId;
      if (!parentId) {
        return res
          .status(400)
          .json({ status: false, message: "Parent ID not found" });
      }

      // Get all children IDs
      const children = await Child.find({ parent: parentId }).select("_id");
      const childIds = children.map((c) => c._id);

      notifications = await Notification.find({
        $or: [
          { recipient: parentId, recipientModel: "User" },
          { recipient: { $in: childIds }, recipientModel: "Child" },
        ],
        read: false,
      }).sort({ createdAt: -1 });
    }

    if (!notifications || notifications.length === 0) {
      return res.json({ status: true, message: "No notifications", data: [] });
    }

    res.json({
      status: true,
      message: "Notifications retrieved",
      data: notifications,
    });
  } catch (err) {
    console.error("getNotifications error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.markAsRead = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }

    const notificationId = req.params.id;
    if (!notificationId) {
      return res
        .status(400)
        .json({ status: false, message: "Notification ID required" });
    }

    const notification = await Notification.findById(notificationId);
    if (!notification) {
      return res
        .status(404)
        .json({ status: false, message: "Notification not found" });
    }

    // Check ownership
    let isOwner = false;
    if (user.role === "child") {
      if (
        notification.recipient.toString() === user.childId &&
        notification.recipientModel === "Child"
      ) {
        isOwner = true;
      }
    } else {
      const parentId = user.userId;
      if (
        notification.recipient.toString() === parentId &&
        notification.recipientModel === "User"
      ) {
        isOwner = true;
      } else if (notification.recipientModel === "Child") {
        // Check if the child belongs to this parent
        const child = await Child.findOne({
          _id: notification.recipient,
          parent: parentId,
        });
        if (child) {
          isOwner = true;
        }
      }
    }

    if (!isOwner) {
      return res
        .status(403)
        .json({
          status: false,
          message: "Unauthorized to modify this notification",
        });
    }

    notification.read = true;
    await notification.save();

    res.json({ status: true, message: "Notification marked as read" });
  } catch (err) {
    console.error("markAsRead error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.markAllAsRead = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }

    let query = {};
    if (user.role === "child") {
      const childId = user.childId;
      if (!childId) {
        return res
          .status(400)
          .json({ status: false, message: "Child ID not found" });
      }
      query = {
        recipient: childId,
        recipientModel: "Child",
        read: false,
      };
    } else {
      const parentId = user.userId;
      if (!parentId) {
        return res
          .status(400)
          .json({ status: false, message: "Parent ID not found" });
      }

      // Get all children IDs
      const children = await Child.find({ parent: parentId }).select("_id");
      const childIds = children.map((c) => c._id);

      query = {
        $or: [
          { recipient: parentId, recipientModel: "User" },
          { recipient: { $in: childIds }, recipientModel: "Child" },
        ],
        read: false,
      };
    }

    await Notification.updateMany(query, { read: true });

    res.json({ status: true, message: "All notifications marked as read" });
  } catch (err) {
    console.error("markAllAsRead error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};
