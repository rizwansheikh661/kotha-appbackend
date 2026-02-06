const Rules = require("../models/Rules");

exports.addRules = async (req, res) => {
  try {
    const { name, description, type, targetChildren } = req.body || {};
    if (!name || typeof name !== "string") {
      return res
        .status(400)
        .json({ status: false, message: "name is required" });
    }
    const toCreate = {
      name,
      description: description || "",
      type: type || "",
      targetChildren: targetChildren || [],
      createdBy: req.user && (req.user.userId || req.user.parentId),
    };
    const created = await Rules.create(toCreate);
    return res.status(201).json({ status: true, rules: created });
  } catch (err) {
    console.error("addRules error", err);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getAllRules = async (req, res) => {
  try {
    const requesterId =
      req.user && (req.user.userId || req.user.parentId || req.user.childId);
    let query = {};
    if (!(req.user && req.user.role === "admin")) {
      query = { createdBy: requesterId };
    }
    const rulesList = await Rules.find(query).populate('targetChildren');
    if (!rulesList) {
      return res.status(404).json({ status: false, message: "No rules found" });
    }
    if (rulesList.length === 0) {
      return res.status(200).json({
        status: true,
        message: "No rules found",
        rules: [],
      });
    }
    return res.status(200).json({ status: true, rules: rulesList });
  } catch (err) {
    console.error("getAllRules error", err);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.getRulesById = async (req, res) => {
  try {
    const { id } = req.params;
    const rules = await Rules.findById(id);
    if (!rules) {
      return res
        .status(404)
        .json({ status: false, message: "Rules not found" });
    }
    const requesterId =
      req.user && (req.user.userId || req.user.parentId || req.user.childId);
    if (
      !(req.user && req.user.role === "admin") &&
      (!rules.createdBy || rules.createdBy.toString() !== String(requesterId))
    ) {
      return res
        .status(404)
        .json({ status: false, message: "Rules not found" });
    }
    return res.status(200).json({ status: true, rules });
  } catch (err) {
    console.error("getRulesById error", err);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.updateRules = async (req, res) => {
  try {
    const { name, description, id } = req.body || {};
    const toUpdate = {};
    if (name && typeof name === "string") toUpdate.name = name;
    if (description && typeof description === "string")
      toUpdate.description = description;
    const requesterId =
      req.user && (req.user.userId || req.user.parentId || req.user.childId);
    let updated;
    if (req.user && req.user.role === "admin") {
      updated = await Rules.findByIdAndUpdate(id, toUpdate, { new: true });
    } else {
      updated = await Rules.findOneAndUpdate(
        { _id: id, createdBy: requesterId },
        toUpdate,
        { new: true }
      );
    }
    if (!updated) {
      return res
        .status(404)
        .json({ status: false, message: "Rules not found" });
    }
    return res.status(200).json({ status: true, rules: updated });
  } catch (err) {
    console.error("updateRules error", err);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};

exports.deleteRules = async (req, res) => {
  try {
    const { id } = req.body;
    const requesterId =
      req.user && (req.user.userId || req.user.parentId || req.user.childId);
    let deleted;
    if (req.user && req.user.role === "admin") {
      deleted = await Rules.findByIdAndDelete(id);
    } else {
      deleted = await Rules.findOneAndDelete({
        _id: id,
        createdBy: requesterId,
      });
    }
    if (!deleted) {
      return res
        .status(404)
        .json({ status: false, message: "Rules not found" });
    }
    return res.status(200).json({ status: true, message: "Rules deleted" });
  } catch (err) {
    console.error("deleteRules error", err);
    return res.status(500).json({ status: false, message: "Server error" });
  }
};
