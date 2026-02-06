const Challenge = require("../models/Challenge");
const Child = require("../models/Child");
const path = require("path");
const { sendNotification } = require("../services/firbase/notifications");
const User = require("../models/User");

exports.createChallenge = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const { childId, title, description, categories, totalDays, coinValue } =
      req.body || {};

    if (!childId || !title)
      return res.status(400).json({
        status: false,
        message: "childId and title are required",
      });

    const child = await Child.findOne({ _id: childId, parent: parentId });
    if (!child)
      return res
        .status(404)
        .json({ status: false, message: "Child not found" });

    const challenge = new Challenge({
      child: childId,
      title,
      description,
      categories: Array.isArray(categories)
        ? categories
        : categories
        ? String(categories)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      totalDays: totalDays || 7,
      daysRemaining: totalDays || 7,
      coinValue: coinValue || 0,
    });

    try {
      if (req.user && req.user.role === "family") {
        const assignerChild = await Child.findById(req.user.childId);
        if (assignerChild) {
          challenge.assignedBy = {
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
          challenge.assignedBy = {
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
          folder: "challenges",
        });
        if (uploadedUrl) challenge.image = uploadedUrl;
        else challenge.image = req.file.path.replace(/\\/g, "/");
      } catch (e) {
        console.error("challenge image upload error", e);
      }
    }

    await challenge.save();
    const saved = await Challenge.findById(challenge._id).populate("child");

    // Send notification to child about challenge assignment
    (async () => {
      try {
        const childDoc = await Child.findById(childId).select("fcmToken name");
        const fcmToken = childDoc && childDoc.fcmToken;
        if (fcmToken) {
          const notifTitle = `New Challenge: ${saved.title || title}`;
          const notifBody = saved.description
            ? String(saved.description).slice(0, 200)
            : "A new challenge has been assigned to you";
          const data = {
            type: "challenge_assigned",
            challengeId: String(saved._id),
            title: saved.title || "",
          };
          try {
            await sendNotification(fcmToken, notifTitle, notifBody, data, childId, "Child");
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
    console.error("createChallenge error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.completeChallengeByChild = async (req, res) => {
  try {
    const childAuth = req.user && req.user.role === "child";
    if (!childAuth)
      return res.status(401).json({
        status: false,
        message: "Unauthorized - child token required",
      });

    const childId = req.user.childId;
    const challengeId =
      (req.body && req.body.challengeId) ||
      (req.params && req.params.challengeId);

    if (!challengeId)
      return res.status(400).json({
        status: false,
        message: "challengeId is required in request body",
      });

    const challenge = await Challenge.findOne({
      _id: challengeId,
      child: childId,
    });
    if (!challenge)
      return res
        .status(404)
        .json({ status: false, message: "Challenge not found" });

    // Decrement days remaining
    await challenge.decrementDay();
    const updated = await Challenge.findById(challengeId).populate("child");

    // Send notification to parent about challenge progress
    (async () => {
      try {
        const child = await Child.findById(childId);
        const parentId = child && child.parent;
        if (parentId) {
          const parentDoc = await User.findById(parentId).select(
            "fcmToken firstName lastName"
          );
          const fcmToken = parentDoc && parentDoc.fcmToken;
          if (fcmToken) {
            const childName = (child && child.name) || "Your child";
            const notifTitle = `Challenge Progress: ${updated.title}`;
            const notifBody = `${childName} is progressing in the challenge. ${updated.daysRemaining} days remaining!`;
            const data = {
              type: "challenge_progress",
              challengeId: String(challengeId),
              childId: String(childId),
              daysRemaining: String(updated.daysRemaining),
            };
            try {
              await sendNotification(fcmToken, notifTitle, notifBody, data, parentId, "User");
            } catch (e) {
              console.error(
                "sendNotification error:",
                e && e.message ? e.message : e
              );
            }
          }
        }
      } catch (e) {
        console.error("notification send error", e);
      }
    })();

    res.json({ status: true, data: updated });
  } catch (err) {
    console.error("completeChallengeByChild error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.completeChallengeAndAward = async (req, res) => {
  try {
    const childAuth = req.user && req.user.role === "child";
    if (!childAuth)
      return res.status(401).json({
        status: false,
        message: "Unauthorized - child token required",
      });

    const childId = req.user.childId;
    const challengeId =
      (req.body && req.body.challengeId) ||
      (req.params && req.params.challengeId);

    if (!challengeId)
      return res.status(400).json({
        status: false,
        message: "challengeId is required in request body",
      });

    const challenge = await Challenge.findOne({
      _id: challengeId,
      child: childId,
    });
    if (!challenge)
      return res
        .status(404)
        .json({ status: false, message: "Challenge not found" });

    if (challenge.daysRemaining > 0)
      return res.status(400).json({
        status: false,
        message: "Challenge not yet completed. Days remaining: " + challenge.daysRemaining,
      });

    const child = await Child.findById(childId);
    child.coins = (child.coins || 0) + (challenge.coinValue || 0);
    await child.save();

    // Mark challenge as completed
    challenge.completed = true;
    await challenge.save();

    const updated = await Challenge.findById(challengeId).populate("child");

    // Send notification to child about challenge completion
    (async () => {
      try {
        const fcmToken = child && child.fcmToken;
        if (fcmToken) {
          const notifTitle = `Challenge Completed: ${updated.title}`;
          const notifBody = `Congratulations! You earned ${challenge.coinValue || 0} coins for completing this challenge!`;
          const data = {
            type: "challenge_completed",
            challengeId: String(challengeId),
            coinsEarned: String(challenge.coinValue || 0),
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

    res.json({ status: true, challenge: updated, child });
  } catch (err) {
    console.error("completeChallengeAndAward error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.listChallengesForParent = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    // Get all children for this parent
    const children = await Child.find({ parent: parentId }).select("_id");
    const childIds = children.map((c) => c._id);

    const challenges = await Challenge.find({
      child: { $in: childIds },
    }).populate("child");

    res.json({ status: true, data: challenges });
  } catch (err) {
    console.error("listChallengesForParent error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.listChallengesForChild = async (req, res) => {
  try {
    const childAuth = req.user && req.user.role === "child";
    if (!childAuth)
      return res.status(401).json({
        status: false,
        message: "Unauthorized - child token required",
      });

    const childId = req.user.childId;
    const challenges = await Challenge.find({ child: childId });

    res.json({ status: true, data: challenges });
  } catch (err) {
    console.error("listChallengesForChild error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getChallengeById = async (req, res) => {
  try {
    const challengeId = req.params.challengeId;

    if (!challengeId)
      return res
        .status(400)
        .json({ status: false, message: "challengeId is required" });

    const challenge = await Challenge.findById(challengeId).populate("child");

    if (!challenge)
      return res
        .status(404)
        .json({ status: false, message: "Challenge not found" });

    res.json({ status: true, data: challenge });
  } catch (err) {
    console.error("getChallengeById error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.updateChallenge = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const challengeId = req.body.challengeId;
    const {
      title,
      description,
      categories,
      totalDays,
      coinValue,
      daysRemaining,
    } = req.body || {};

    if (!challengeId)
      return res
        .status(400)
        .json({ status: false, message: "challengeId is required" });

    const challenge = await Challenge.findById(challengeId);
    if (!challenge)
      return res
        .status(404)
        .json({ status: false, message: "Challenge not found" });

    // Verify parent owns this challenge's child
    const child = await Child.findById(challenge.child);
    if (!child || child.parent.toString() !== parentId)
      return res.status(403).json({
        status: false,
        message: "Not authorized to update this challenge",
      });

    if (title) challenge.title = title;
    if (description) challenge.description = description;
    if (categories)
      challenge.categories = Array.isArray(categories)
        ? categories
        : String(categories)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    if (totalDays) challenge.totalDays = totalDays;
    if (coinValue !== undefined) challenge.coinValue = coinValue;
    if (daysRemaining !== undefined) challenge.daysRemaining = daysRemaining;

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
          folder: "challenges",
        });
        if (uploadedUrl) challenge.image = uploadedUrl;
        else challenge.image = req.file.path.replace(/\\/g, "/");
      } catch (e) {
        console.error("challenge image upload error", e);
      }
    }

    await challenge.save();
    const updated = await Challenge.findById(challengeId).populate("child");

    res.json({ status: true, data: updated });
  } catch (err) {
    console.error("updateChallenge error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.deleteChallenge = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const challengeId = req.params.challengeId;

    if (!challengeId)
      return res
        .status(400)
        .json({ status: false, message: "challengeId is required" });

    const challenge = await Challenge.findById(challengeId);
    if (!challenge)
      return res
        .status(404)
        .json({ status: false, message: "Challenge not found" });

    // Verify parent owns this challenge's child
    const child = await Child.findById(challenge.child);
    if (!child || child.parent.toString() !== parentId)
      return res.status(403).json({
        status: false,
        message: "Not authorized to delete this challenge",
      });

    await Challenge.findByIdAndDelete(challengeId);

    res.json({ status: true, message: "Challenge deleted successfully" });
  } catch (err) {
    console.error("deleteChallenge error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.verifyChallengeCompletion = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const challengeId = req.body && req.body.challengeId;

    if (!challengeId)
      return res
        .status(400)
        .json({ status: false, message: "challengeId is required in request body" });

    const challenge = await Challenge.findById(challengeId);
    if (!challenge)
      return res
        .status(404)
        .json({ status: false, message: "Challenge not found" });

    // Verify parent owns this challenge's child
    const child = await Child.findById(challenge.child);
    if (!child || child.parent.toString() !== parentId)
      return res.status(403).json({
        status: false,
        message: "Not authorized to verify this challenge",
      });

    // Mark challenge as verified
    challenge.verified = true;
    await challenge.save();

    const updated = await Challenge.findById(challengeId).populate("child");

    // Send notification to child about challenge verification
    (async () => {
      try {
        const fcmToken = child && child.fcmToken;
        if (fcmToken) {
          const notifTitle = `Challenge Verified: ${updated.title}`;
          const notifBody = `Your challenge completion has been verified by your parent!`;
          const data = {
            type: "challenge_verified",
            challengeId: String(challengeId),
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

    res.json({ status: true, data: updated });
  } catch (err) {
    console.error("verifyChallengeCompletion error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.challengesDashboard = async (req, res) => {
  try {
    // If child token
    if (req.user && req.user.role === "child") {
      const childId = req.user.childId;
      if (!childId)
        return res.status(401).json({
          status: false,
          message: "Unauthorized - child token required",
        });

      const activeCount = await Challenge.countDocuments({
        child: childId,
        daysRemaining: { $gt: 0 },
      });
      const completedCount = await Challenge.countDocuments({
        child: childId,
        daysRemaining: 0,
      });

      return res.json({
        status: true,
        data: {
          active: activeCount,
          completed: completedCount,
        },
      });
    }

    // Parent token
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const children = await Child.find({ parent: parentId }).select("_id");
    const childIds = children.map((c) => c._id);

    const activeCount = await Challenge.countDocuments({
      child: { $in: childIds },
      daysRemaining: { $gt: 0 },
    });
    const completedCount = await Challenge.countDocuments({
      child: { $in: childIds },
      daysRemaining: 0,
    });

    res.json({
      status: true,
      data: {
        active: activeCount,
        completed: completedCount,
      },
    });
  } catch (err) {
    console.error("challengesDashboard error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};
