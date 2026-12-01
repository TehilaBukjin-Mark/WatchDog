# 🐶 WatchDog – Subscription & Warranty Management Platform

WatchDog is a MERN-stack digital platform designed to centralize recurring expenses, subscriptions, and product warranties in one location. The system solves the common challenge of losing track of billing dates, promotional trial periods, and warranty documents by providing clear financial summaries, currency conversion, and timely notifications.

---

## 🚀 Key Features

- 💳 **Personal Subscription Management:** Track active & canceled subscriptions, recurring billing dates, and expected monthly expenses with a sticky summary bar.
- ⏳ **Free Trial & Introductory Offers:** Track trial periods and promotional pricing with automatic status transitions upon expiration.
- 👥 **Shared Subscriptions:** Split costs proportionally with other users, track payment statuses, and manage role-based permissions (Admin vs. Participant).
- 🛡️ **Products & Warranties:** Store product warranties with image/PDF file attachments (up to 5 files per product) and visual expiration status.
- 🔔 **Notifications & Reminders:** In-app and email alerts before upcoming charges, trial end dates, and warranty expirations.

---

## 🛠️ Tech Stack & Architecture

- **Frontend:** React.js
- **Backend:** Node.js & Express.js (Decoupled 4-Layer Architecture)
- **Database:** MongoDB & Mongoose
- **Scheduler & Mail:** Node-Cron & Nodemailer / SendGrid
- **Storage:** Multer + Cloudinary / Local PDF & Image Storage
