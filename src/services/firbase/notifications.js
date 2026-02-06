const admin = require("./firebase");
const Notification = require("../../models/Notification");

async function sendNotification(fcmToken, title, body, data = {}, recipientId, recipientModel) {
	if (!fcmToken || typeof fcmToken !== "string") {
		throw new Error("fcmToken (string) is required");
	}

	if (!title && !body && (!data || Object.keys(data).length === 0)) {
		throw new Error("Provide at least a title, body, or data payload");
	}
	const safeData = {};
	Object.keys(data || {}).forEach((k) => {
		const v = data[k];
		safeData[k] = v === undefined || v === null ? "" : String(v);
	});

	const message = {
		token: fcmToken,
		notification: {},
		data: safeData,
		android: {
			priority: "high",
			notification: {
				sound: "default",
			},
		},
		apns: {
			headers: { "apns-priority": "10" },
			payload: { aps: { sound: "default" } },
		},
	};

	if (title) message.notification.title = title;
	if (body) message.notification.body = body;

	if (!message.notification.title && !message.notification.body) {
		delete message.notification;
	}

	try {
		// Save notification to DB if recipient provided
		let notification = null;
		if (recipientId && recipientModel) {
			notification = new Notification({
				recipient: recipientId,
				recipientModel,
				title,
				body,
				data: safeData,
			});
			await notification.save();
		}
		const resp = await admin.messaging().send(message);
		return { success: true, response: resp };
	} catch (err) {
		return { success: false, error: err && err.message ? err.message : err };
	}
}

module.exports = { sendNotification };


