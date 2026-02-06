const Child = require("../models/Child");
const User = require("../models/User");
const Rules = require("../models/Rules");
const Message = require("../models/Message");
const jwt = require("jsonwebtoken");

// Generates a 6-character code. type can be: 'numeric' | 'alpha' | 'alnum' (default)
function generate6Digit(type = "alnum") {
  const length = 6;
  const numbers = "0123456789";
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let chars = "";
  if (type === "numeric") chars = numbers;
  else if (type === "alpha") chars = letters;
  else chars = numbers + letters;

  const maxAttempts = 20;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let result = "";
    for (let i = 0; i < length; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    if (type === "alnum") {
      const hasDigit = /[0-9]/.test(result);
      const hasLetter = /[A-Z]/.test(result);
      if (hasDigit && hasLetter) return result;
    } else {
      return result;
    }
  }

  let fallback = "";
  for (let i = 0; i < length; i++)
    fallback += numbers.charAt(Math.floor(Math.random() * numbers.length));
  return fallback;
}

exports.createChild = async (req, res) => {
  try {
    const parentId = req.user && (req.user.userId || req.user.parentId);
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });

    const { name, age, samartPhone, gender, type } = req.body || {};
    if (!name)
      return res
        .status(400)
        .json({ status: false, message: "Child name required" });
    const codeType = (req.body && req.body.codeType) || "alnum";
    const allowed = ["numeric", "alpha", "alnum"];
    const normalizedType = allowed.includes(codeType) ? codeType : "alnum";
    let code;
    for (let i = 0; i < 10; i++) {
      code = generate6Digit(normalizedType);
      const exists = await Child.findOne({ code });
      if (!exists) break;
      code = null;
    }
    if (!code)
      return res
        .status(500)
        .json({ status: false, message: "Could not generate code" });

    let avatarUrl = null;
    if (req.file) {
      try {
        const uploaderModule = await import("../utils/customUploader.js");
        const customUploader = uploaderModule.default || uploaderModule;
        avatarUrl = await customUploader({
          file: req.file,
          folder: "children",
        });
      } catch (e) {
        console.error("avatar upload error", e);
      }
    }

    // default member type: if requester is a family-member, created member should be 'family'
    const allowedTypes = ["child", "family"];
    let normalizedMemberType;
    if (req.user && req.user.role === "family") {
      normalizedMemberType = "family";
    } else {
      normalizedMemberType = allowedTypes.includes(type) ? type : "child";
    }

    const child = new Child({
      parent: parentId,
      name,
      age,
      code,
      gender,
      samartPhone,
      avatarUrl,
      type: normalizedMemberType,
    });
    await child.save();
    res.status(201).json({ status: true, data: child });
  } catch (err) {
    console.error("createChild error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.childLogin = async (req, res) => {
  try {
    const { code, name, fcmToken } = req.body || {};
    if (!code)
      return res.status(400).json({ status: false, message: "Code required" });
    const child = await Child.findOne({ code, name }).populate(
      "parent",
      "firstName lastName email"
    );
    if (!child)
      return res
        .status(404)
        .json({
          status: false,
          message: "Invalid credentials. Please try again.",
        });

    if (fcmToken) {
      child.fcmToken = fcmToken;
      await child.save();
    }

    const token = jwt.sign(
      {
        childId: child._id,
        parentId: child.parent._id,
        role: child.type === "family" ? "family" : "child",
      },
      process.env.JWT_SECRET || "dev-secret",
      { expiresIn: "7d" }
    );
    res.json({
      status: true,
      token,
      message: "Login successful",
      child: {
        id: child._id,
        name: child.name,
        age: child.age,
        coins: child.coins,
        fcmToken: child.fcmToken,
        parent: child.parent,
      },
    });
  } catch (err) {
    console.error("childLogin error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.listChildren = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });
    // exclude members with type 'family'
    const children = await Child.find({
      parent: parentId,
      type: { $ne: "family" },
    }).select("-__v");
    res.json({ status: true, data: children });
  } catch (err) {
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.listfamily = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });
    // exclude members with type 'child' and omit coins from the response
    const children = await Child.find({
      parent: parentId,
      type: { $ne: "child" },
    }).select("-__v -coins");
    res.json({ status: true, data: children });
  } catch (err) {
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getChildProfile = async (req, res) => {
  try {
    const childId = req.user && req.user.childId;
    const role = req.user && req.user.role;
    // only tokens that represent a child/family member should access this
    if (!childId || !["child", "family"].includes(role))
      return res.status(403).json({ status: false, message: "Forbidden" });

    const child = await Child.findById(childId)
      .populate("parent", "firstName lastName email")
      .select("-__v");
    if (!child)
      return res
        .status(404)
        .json({ status: false, message: "Child not found" });

    // if the child is a family member, omit coins from the response
    const responseChild = child.toObject
      ? child.toObject()
      : JSON.parse(JSON.stringify(child));
    if (responseChild.type === "family") {
      delete responseChild.coins;
    }

    res.json({ status: true, data: responseChild });
  } catch (err) {
    console.error("getChildProfile error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getFamilyList = async (req, res) => {
  try {
    const parentId = req.user && req.user.userId;
    if (!parentId)
      return res.status(401).json({ status: false, message: "Unauthorized" });
    // get family members and omit coins from the response
    const familyMembers = await Child.find({
      parent: parentId,
      type: "family",
    }).select("-__v -coins");
    res.json({ status: true, data: familyMembers });
  } catch (err) {
    console.error("getFamilyList error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getRules = async (req, res) => {
  try {
    const childId = req.user && req.user.childId;
    if (!childId) {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }
    const rules = await Rules.find({ targetChildren: childId });
    if (!rules || rules.length === 0) {
      return res.status(404).json({ status: false, message: "No rules found" });
    }
    return res
      .status(200)
      .json({
        status: true,
        message: "Rules retrieved successfully",
        data: rules,
      });
  } catch (err) {
    console.error("getRules error", err);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getParentOrChildren = async (req, res) => {
  try {
    if (req.user && req.user.childId) {
      const child = await Child.findById(req.user.childId).populate(
        "parent",
        "firstName lastName email avatarUrl"
      );
      if (!child) {
        return res
          .status(404)
          .json({ status: false, message: "Child not found" });
      }
      const family = await Child.find({
        parent: req.user.parentId,
        type: "family",
        _id: { $ne: req.user.childId }, 
      }).select("name age gender avatarUrl");

      // Fetch last messages
      const parentLastMessage = await Message.findOne({
        parentId: req.user.parentId,
        childId: req.user.childId
      }).sort({ createdAt: -1 });

      const familyWithMessages = await Promise.all(family.map(async (fam) => {
        const lastMsg = await Message.findOne({
          parentId: req.user.parentId,
          childId: fam._id
        }).sort({ createdAt: -1 });
        return {
          ...fam.toObject(),
          lastMessage: lastMsg ? {
            content: lastMsg.content,
            read: lastMsg.read,
            timestamp: lastMsg.createdAt
          } : null
        };
      }));

      res.json({
        status: true,
        type: "child",
        parent: {
          ...child.parent.toObject(),
          lastMessage: parentLastMessage ? {
            content: parentLastMessage.content,
            read: parentLastMessage.read,
            timestamp: parentLastMessage.createdAt
          } : null
        },
        family: familyWithMessages,
      });
    } else if (req.user && req.user.userId) {
      const children = await Child.find({
        parent: req.user.userId,
        type: "child",
      }).select("name age gender avatarUrl coins");

      const childrenWithMessages = await Promise.all(children.map(async (child) => {
        const lastMsg = await Message.findOne({
          parentId: req.user.userId,
          childId: child._id
        }).sort({ createdAt: -1 });
        return {
          ...child.toObject(),
          lastMessage: lastMsg ? {
            content: lastMsg.content,
            read: lastMsg.read,
            timestamp: lastMsg.createdAt
          } : null
        };
      }));

      res.json({
        status: true,
        message: "Children retrieved successfully",
        type: "parent",
        children: childrenWithMessages,
      });
    } else {
      return res.status(401).json({ status: false, message: "Unauthorized" });
    }
  } catch (err) {
    console.error("getParentOrChildren error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};
