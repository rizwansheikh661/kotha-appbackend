const Task = require("../models/Task");
const Child = require("../models/Child");

function getWeekdayLabels() {
  return ["S", "M", "T", "W", "T", "F", "S"];
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

// Returns stats for a single child: completed and verified counts per last 7 days
async function buildChildStats(childId) {
  const today = new Date();
  const days = [];
  // produce last 7 days (oldest first)
  for (let i = 6; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(today.getDate() - i);
    days.push(dt);
  }

  const completedSeries = [];
  const verifiedSeries = [];
  let totalCompleted = 0;
  let totalVerified = 0;

  for (const d of days) {
    const s = startOfDay(d);
    const e = endOfDay(d);

    const completedCount = await Task.countDocuments({
      child: childId,
      completed: true,
      completedAt: { $gte: s, $lte: e },
    });
    const verifiedCount = await Task.countDocuments({
      child: childId,
      completed: true,
      verified: true,
      completedAt: { $gte: s, $lte: e },
    });

    completedSeries.push(completedCount);
    verifiedSeries.push(verifiedCount);
    totalCompleted += completedCount;
    totalVerified += verifiedCount;
  }

  return {
    labels: getWeekdayLabels(),
    completed: completedSeries,
    verified: verifiedSeries,
    totalCompleted,
    totalVerified,
    consequences: completedSeries.map((c, idx) => c - verifiedSeries[idx]),
    totalConsequences: totalCompleted - totalVerified,
  };
}

exports.getStats = async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ status: false, message: "Unauthorized" });

    let childId;
    if (user.role === "child") {
      childId = user.childId;
      if (!childId) return res.status(400).json({ status: false, message: "Child ID missing in token" });
    } else {
      // parent must pass childId as query param
      childId = req.query.childId;
      if (!childId) return res.status(400).json({ status: false, message: "childId query param required for parent" });

      // verify parent owns the child
      const child = await Child.findOne({ _id: childId, parent: user.userId }).select("_id");
      if (!child) return res.status(403).json({ status: false, message: "Unauthorized for this child" });
    }

    const stats = await buildChildStats(childId);

    // Build response shaped for frontend charts
    res.json({
      status: true,
      message: "Stats retrieved",
      data: {
        taskComplete: {
          labels: stats.labels,
          series: [
            { name: "Completed", data: stats.completed },
            { name: "Verified", data: stats.verified },
          ],
          totalCompleted: stats.totalCompleted,
          totalVerified: stats.totalVerified,
        },
        consequencesRate: {
          labels: stats.labels,
          series: [{ name: "Consequences", data: stats.consequences }],
          total: stats.totalConsequences,
        },
      },
    });
  } catch (err) {
    console.error("getStats error", err);
    res.status(500).json({ status: false, message: "Server error" });
  }
};

module.exports = exports;
