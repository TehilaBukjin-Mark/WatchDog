const errorMiddleware = (err, req, res, next) => {
const statusCode = err.statusCode || 500;
const code = err.code || (statusCode === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR');
const message =
err.message || (statusCode === 500 ? 'אירעה שגיאת שרת פנימית' : 'הבקשה נכשלה');

res.status(statusCode).json({
success: false,
error: {
code,
message,
details: err.details || [],
},
});
};

module.exports = { errorMiddleware };