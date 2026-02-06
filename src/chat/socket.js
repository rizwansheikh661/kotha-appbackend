const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const Message = require("../models/Message");
const Child = require("../models/Child");

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: "*", // production me frontend URL lagana
      methods: ["GET", "POST"],
    },
  });

  /* =======================
     AUTH MIDDLEWARE
  ======================= */
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Auth token required"));

      const payload = jwt.verify(
        token,
        process.env.JWT_SECRET || "dev-secret"
      );

      socket.user = payload; // { role, userId | childId, parentId }
      next();
    } catch (err) {
      next(new Error("Invalid token"));
    }
  });

  /* =======================
     CONNECTION
  ======================= */
  io.on("connection", (socket) => {
    const u = socket.user;

    try {
      if (u.role === "child") {
        const childId = u.childId;
        const parentId = u.parentId;

        socket.join(`child:${childId}`);
        socket.join(`parent:${parentId}`);
        socket.join(`conversation:${parentId}:${childId}`);
      } else {
        const parentId = u.userId;
        socket.join(`parent:${parentId}`);
      }
    } catch (err) {
      console.warn("Room join error", err);
    }

    /* =======================
       SEND MESSAGE
    ======================= */
    socket.on("send_message", async (payload, cb) => {
      try {
        const { parentId, childId, content } = payload || {};

        if (!parentId || !childId || !content)
          return cb?.({
            status: false,
            message: "parentId, childId & content required",
          });

        // 🔐 Child ownership check
        const child = await Child.findOne({ _id: childId, parent: parentId });
        if (!child)
          return cb?.({ status: false, message: "Unauthorized child access" });

        // 🔐 Role validation
        if (
          (u.role === "child" && u.childId !== childId) ||
          (u.role !== "child" && u.userId !== parentId)
        ) {
          return cb?.({ status: false, message: "Unauthorized sender" });
        }

        const senderRole = u.role === "child" ? "child" : "parent";
        const senderId =
          senderRole === "child" ? u.childId : u.userId;

        const msg = await Message.create({
          parentId,
          childId,
          senderId,
          senderRole,
          content,
        });

        const room = `conversation:${parentId}:${childId}`;

        io.to(room).emit("message", {
          id: msg._id,
          parentId,
          childId,
          senderId,
          senderRole,
          content: msg.content,
          read: msg.read,
          createdAt: msg.createdAt,
        });

        cb?.({ status: true, message: "Message sent", data: msg });
      } catch (err) {
        console.error("send_message error", err);
        cb?.({ status: false, message: "Server error" });
      }
    });

    /* =======================
       GET CHAT HISTORY
    ======================= */
    socket.on("get_history", async (payload, cb) => {
      try {
        const { parentId, childId, limit = 50 } = payload || {};

        if (!parentId || !childId)
          return cb?.({
            status: false,
            message: "parentId & childId required",
          });

        // 🔐 Authorization
        if (
          (u.role === "child" && u.childId !== childId) ||
          (u.role !== "child" && u.userId !== parentId)
        ) {
          return cb?.({ status: false, message: "Unauthorized" });
        }

        const messages = await Message.find({ parentId, childId })
          .sort({ createdAt: -1 })
          .limit(Math.min(200, limit));

        cb?.({
          status: true,
          data: messages.reverse(),
        });
      } catch (err) {
        console.error("get_history error", err);
        cb?.({ status: false, message: "Server error" });
      }
    });

    /* =======================
       MARK MESSAGE READ
    ======================= */
    socket.on("mark_read", async (payload, cb) => {
      try {
        const { messageId } = payload || {};
        if (!messageId)
          return cb?.({ status: false, message: "messageId required" });

        const msg = await Message.findById(messageId);
        if (!msg)
          return cb?.({ status: false, message: "Message not found" });

        // 🔐 Ownership check
        if (
          (u.role === "child" && msg.childId.toString() !== u.childId) ||
          (u.role !== "child" && msg.parentId.toString() !== u.userId)
        ) {
          return cb?.({ status: false, message: "Unauthorized" });
        }

        msg.read = true;
        await msg.save();

        const room = `conversation:${msg.parentId}:${msg.childId}`;

        io.to(room).emit("message_read", {
          id: msg._id,
        });

        cb?.({ status: true });
      } catch (err) {
        console.error("mark_read error", err);
        cb?.({ status: false, message: "Server error" });
      }
    });

    socket.on("disconnect", () => {
      // optional: offline logic
    });
  });

  return io;
}

module.exports = { initSocket };
