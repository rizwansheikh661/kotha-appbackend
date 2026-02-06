const Task = require("../models/Task");
const Child = require("../models/Child");
const Category = require("../models/Category");
const path = require("path");
const { sendNotification } = require("../services/firbase/notifications");
const User = require("../models/User");

exports.createTask = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });
    const {
      childId,
      title,
      description,
      frequency,
      coinValue,
      dueTime,
      categoryId,
      timeOfDay,
      requiresParentApproval,
      allowNextDayCompletion,
      difficulty,
    } = req.body || {};
    if (!childId || !title || !categoryId)
      return res.status(400).json({
        status: false,
        message: "childId, title and categoryId required",
      });
    const child = await Child.findOne({ _id: childId, parent: parentId });
    if (!child)
      return res
        .status(404)
        .json({ status: false, message: "Child not found" });
    const category = await Category.findById(categoryId);
    if (!category)
      return res
        .status(404)
        .json({ status: false, message: "Category not found" });
    const task = new Task({
      parent: parentId,
      child: childId,
      category: category._id,
      title,
      description,
      frequency,
      coinValue: coinValue || 0,
      dueTime,
      requiresParentApproval:
        typeof requiresParentApproval === "string"
          ? ["1", "true", "yes"].includes(requiresParentApproval.toLowerCase())
          : !!requiresParentApproval,
      allowNextDayCompletion:
        typeof allowNextDayCompletion === "string"
          ? ["1", "true", "yes"].includes(allowNextDayCompletion.toLowerCase())
          : !!allowNextDayCompletion,
      difficulty: difficulty || "easy",
      timeOfDay: Array.isArray(timeOfDay)
        ? timeOfDay
        : timeOfDay
        ? String(timeOfDay)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
    });

    try {
      if (req.user && req.user.role === "family") {
        const assignerChild = await Child.findById(req.user.childId);
        if (assignerChild) {
          task.assignedBy = {
            id: String(assignerChild._id),
            role: "family",
            name: assignerChild.name,
          };
        }
      } else if (req.user && req.user.userId) {
        const assignerUser = await User.findById(req.user.userId).select(
          "firstName lastName"
        );
        if (assignerUser) {
          task.assignedBy = {
            id: String(assignerUser._id),
            role: "user",
            name: `${assignerUser.firstName || ""} ${
              assignerUser.lastName || ""
            }`.trim(),
          };
        }
      }
    } catch (e) {
      console.error("assignedBy population error", e);
    }
    if (req.file) {
      try {
        const uploaderPath = path.join(
          __dirname,
          "..",
          "utils",
          "customUploader.js"
        );
        const uploaderModule = require(uploaderPath);
        const customUploader =
          uploaderModule && uploaderModule.default
            ? uploaderModule.default
            : uploaderModule;
        const uploadedUrl = await customUploader({
          file: req.file,
          folder: "tasks",
        });
        if (uploadedUrl) task.imageUrl = uploadedUrl;
        else task.imageUrl = req.file.path.replace(/\\/g, "/");
      } catch (e) {
        console.error("task image upload error", e);
      }
    }

    await task.save();
    const saved = await Task.findById(task._id)
      .populate("child category")
      .populate({ path: "parent", select: "firstName lastName email" });

    (async () => {
      try {
        const childDoc = await Child.findById(childId).select("fcmToken name");
        const fcmToken = childDoc && childDoc.fcmToken;
        if (fcmToken) {
          const notifTitle = `New task: ${saved.title || title}`;
          const notifBody = saved.description
            ? String(saved.description).slice(0, 200)
            : "A new task has been assigned to you";
          const data = {
            type: "task_assigned",
            taskId: String(saved._id),
            title: saved.title || "",
          };
          try {
            const resp = await sendNotification(
              fcmToken,
              notifTitle,
              notifBody,
              data,
              childId,
              "Child"
            );
          } catch (e) {
            console.error(
              "sendNotification error:",
              e && e.message ? e.message : e
            );
          }
        }
      } catch (e) {
        console.error("notification send error", e);
      }
    })();
    res.status(201).json({ status: true, data: saved });
  } catch (err) {
    console.error("createTask error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.markCompleteByChild = async (req, res) => {
  try {
    const childAuth = req.user && req.user.role === "child";
    if (!childAuth)
      return res.status(401).json({
        status: false,
        message: "Unauthorized - child token required",
      });

    const childId = req.user.childId;
    const taskId =
      (req.body && req.body.taskId) || (req.params && req.params.taskId);

    if (!taskId)
      return res
        .status(400)
        .json({ status: false, message: "taskId is required in request body" });

    const task = await Task.findOne({ _id: taskId, child: childId });
    if (!task)
      return res.status(404).json({ status: false, message: "Task not found" });
    if (task.completed)
      return res
        .status(400)
        .json({ status: false, message: "Already completed" });

    task.completed = true;
    task.completedAt = new Date();
    await task.save();
    const populated = await Task.findById(task._id)
      .populate("child category")
      .populate({ path: "parent", select: "firstName lastName email" });

    // Send notification to parent about task completion
    (async () => {
      try {
        const parentDoc = await User.findById(task.parent).select("fcmToken firstName lastName");
        const fcmToken = parentDoc && parentDoc.fcmToken;
        if (fcmToken) {
          const childDoc = await Child.findById(childId).select("name");
          const childName = (childDoc && childDoc.name) || "Your child";
          const notifTitle = `Task Completed: ${populated.title}`;
          const notifBody = `${childName} has completed the task. Please review and verify.`;
          const data = {
            type: "task_completed",
            taskId: String(populated._id),
            childId: String(childId),
          };
          try {
            await sendNotification(fcmToken, notifTitle, notifBody, data, task.parent, "User");
          } catch (e) {
            console.error(
              "sendNotification error:",
              e && e.message ? e.message : e
            );
          }
        }
      } catch (e) {
        console.error("notification send error", e);
      }
    })();

    res.json({ status: true, data: populated });
  } catch (err) {
    console.error("markCompleteByChild error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

// parent verifies completion and awards coins
exports.verifyAndAward = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const taskId =
      (req.body && req.body.taskId) || (req.params && req.params.taskId);

    if (!taskId)
      return res
        .status(400)
        .json({ status: false, message: "taskId is required in request body" });

    let task = await Task.findOne({ _id: taskId, parent: parentId })
      .populate("child category")
      .populate({ path: "parent", select: "firstName lastName email" });
    if (!task)
      return res.status(404).json({ status: false, message: "Task not found" });
    if (!task.completed)
      return res
        .status(400)
        .json({ status: false, message: "Task not marked completed by child" });
    if (task.verified)
      return res
        .status(400)
        .json({ status: false, message: "Already verified" });
    task.verified = true;
    await task.save();
    const populatedTask = await Task.findById(task._id)
      .populate("child category")
      .populate({ path: "parent", select: "firstName lastName email" });
    const child = await Child.findById(task.child._id);
    child.coins = (child.coins || 0) + (task.coinValue || 0);
    await child.save();

    // Send notification to child about task verification
    (async () => {
      try {
        const fcmToken = child && child.fcmToken;
        if (fcmToken) {
          const notifTitle = `Task Verified: ${populatedTask.title}`;
          const notifBody = `You earned ${task.coinValue || 0} coins for completing this task!`;
          const data = {
            type: "task_verified",
            taskId: String(populatedTask._id),
            coinsEarned: String(task.coinValue || 0),
          };
          try {
            await sendNotification(fcmToken, notifTitle, notifBody, data, child._id, "Child");
          } catch (e) {
            console.error(
              "sendNotification error:",
              e && e.message ? e.message : e
            );
          }
        }
      } catch (e) {
        console.error("notification send error", e);
      }
    })();

    res.json({ status: true, task: populatedTask, child });
  } catch (err) {
    console.error("verifyAndAward error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.listTasksForParent = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
        return res.status(401).json({ status: false, message: "Unauthorized" });
      const thirtyDaysAgo = new Date(
        Date.now() - 30 * 24 * 60 * 60 * 1000
      );

      // 🔥 AUTO DELETE: verified + 30 days old
      await Task.deleteMany({
        parent: parentId,
        verified: true,
        updatedAt: { $lte: thirtyDaysAgo },
      });

    const tasks = await Task.find({ parent: parentId })
      .populate("child category")
      .populate({ path: "parent", select: "firstName lastName email" });
    res.json({ status: true, data: tasks });
  } catch (err) {
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.listTasksForChild = async (req, res) => {
  try {
    const childAuth = req.user && req.user.role === "child";
    if (!childAuth)
      return res.status(401).json({
        status: false,
        message: "Unauthorized - child token required",
      });
    const childId = req.user.childId;
    const tasks = await Task.find({ child: childId })
      .populate("category")
      .populate({ path: "parent", select: "firstName lastName email" });
    res.json({ status: true, data: tasks });
  } catch (err) {
    res.status(500).json({ status: false, message: "Server error" });
  }
};

// dashboard counts for parent or child
exports.dashboard = async (req, res) => {
  try {
    // If child token
    if (req.user && req.user.role === "child") {
      const childId = req.user.childId;
      if (!childId)
        return res.status(401).json({
          status: false,
          message: "Unauthorized - child token required",
        });

      const todoCount = await Task.countDocuments({
        child: childId,
        completed: false,
      });
      const inProgressCount = await Task.countDocuments({
        child: childId,
        completed: true,
        verified: false,
      });
      // Completed: verified by parent
      const completedCount = await Task.countDocuments({
        child: childId,
        verified: true,
      });

      return res.json({
        status: true,
        data: {
          todo: todoCount,
          inProgress: inProgressCount,
          completed: completedCount,
        },
      });
    }

    // Parent token
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const todoCount = await Task.countDocuments({
      parent: parentId,
      completed: false,
    });
    const inProgressCount = await Task.countDocuments({
      parent: parentId,
      completed: true,
      verified: false,
    });
    const completedCount = await Task.countDocuments({
      parent: parentId,
      verified: true,
    });

    res.json({
      status: true,
      data: {
        todo: todoCount,
        inProgress: inProgressCount,
        completed: completedCount,
      },
    });
  } catch (err) {
    console.error("dashboard error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.editParentTask = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId) {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }

    const taskId = req.params.taskId;
    if (!taskId) {
      return res
        .status(400)
        .json({ status: false, message: "taskId is required" });
    }

    const allowedFields = [
      "title",
      "description",
      "frequency",
      "coinValue",
      "dueTime",
      "timeOfDay",
      "requiresParentApproval",
      "allowNextDayCompletion",
      "difficulty",
      "category",
    ];
    const updateData = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        updateData[key] = req.body[key];
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        status: false,
        message: "No valid fields provided to update",
      });
    }

    const updatedTask = await Task.findOneAndUpdate(
      { _id: taskId, parent: parentId },
      { $set: updateData },
      { new: true }
    )
      .populate("child category")
      .populate({ path: "parent", select: "firstName lastName email" });

    if (!updatedTask) {
      return res
        .status(404)
        .json({ status: false, message: "Task not found" });
    }

    return res.json({
      status: true,
      message: "Task updated successfully",
      data: updatedTask,
    });
  } catch (err) {
    console.error("editParentTask error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};


exports.deleteParentTask = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId) {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }

    const taskId = req.params.taskId;
    if (!taskId) {
      return res.status(400).json({
        status: false,
        message: "taskId is required",
      });
    }

    const deletedTask = await Task.findOneAndDelete({
      _id: taskId,
      parent: parentId,
    });

    if (!deletedTask) {
      return res.status(404).json({
        status: false,
        message: "Task not found",
      });
    }

    return res.json({
      status: true,
      message: "Task deleted successfully",
    });
  } catch (err) {
    console.error("deleteParentTask error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

