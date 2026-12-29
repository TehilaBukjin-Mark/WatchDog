// Keep API codes, field names, enums, and user-provided data language-neutral.
const SUPPORTED_LANGUAGES = Object.freeze(['en', 'he']);
const isSupportedLanguage = (value) => SUPPORTED_LANGUAGES.includes(value);
const normalizeLanguage = (value) => isSupportedLanguage(value) ? value : 'en';

function requestLanguage(req) {
    const header = req.headers?.['accept-language'];
    if (typeof header !== 'string') return 'en';

    // Accept browser locale tags (e.g. he-IL), respecting quality weights.
    const candidates = header.split(',').map((entry) => {
        const [tag, ...parameters] = entry.trim().split(';');
        const quality = parameters.find((parameter) => /^\s*q\s*=/i.test(parameter));
        const q = quality === undefined ? 1 : Number(quality.split('=')[1]);
        return { language: tag.trim().toLowerCase().split('-')[0], q };
    }).filter(({ language, q }) => isSupportedLanguage(language) && q > 0 && q <= 1);
    candidates.sort((a, b) => b.q - a.q);
    return candidates[0]?.language || 'en';
}

const hebrew = new Map(Object.entries({
    'Invalid input data': 'הנתונים שהוזנו אינם תקינים',
    'Invalid request': 'הבקשה אינה תקינה',
    'An unexpected server error occurred': 'אירעה שגיאה בלתי צפויה בשרת',
    'Route not found': 'הנתיב המבוקש לא נמצא',
    'Authentication token is required': 'נדרש להתחבר למערכת',
    'Authentication token is missing': 'אסימון ההתחברות חסר',
    'Authentication token has expired': 'תוקף ההתחברות פג',
    'Invalid authentication token': 'אסימון ההתחברות אינו תקין',
    'Authentication is not configured on the server': 'מנגנון ההתחברות אינו מוגדר בשרת',
    'Invalid email or password': 'כתובת האימייל או הסיסמה שגויות',
    'Google authentication successful': 'ההתחברות באמצעות Google הצליחה',
    'Google authentication failed. Please try again.': 'ההתחברות באמצעות Google נכשלה. יש לנסות שוב.',
    'Google authentication is currently unavailable': 'ההתחברות באמצעות Google אינה זמינה כרגע',
    'Please use a Gmail or Google Workspace account': 'יש להשתמש בחשבון Gmail או Google Workspace',
    'This email is already registered. Please use your original sign-in method.': 'כתובת הדוא״ל הזו כבר רשומה. יש להשתמש בשיטת ההתחברות המקורית.',
    'Your Google email has changed. Please contact support.': 'כתובת הדוא״ל שלך ב־Google השתנתה. יש לפנות לתמיכה.',
    'This action is not available for Google accounts': 'פעולה זו אינה זמינה בחשבונות Google',
    'Google credential must be a string': 'פרטי האימות של Google חייבים להיות מחרוזת',
    'Invalid Google credential': 'פרטי אימות Google אינם תקינים',
    'This email address is already registered': 'כתובת אימייל זו כבר רשומה',
    'User not found': 'המשתמש לא נמצא',
    'Full name must be a string': 'יש להזין שם מלא תקין',
    'Full name must contain between 2 and 100 characters': 'השם המלא חייב להכיל בין 2 ל־100 תווים',
    'Email address is required': 'יש להזין כתובת אימייל',
    'Invalid email address': 'כתובת האימייל אינה תקינה',
    'Invalid new email address': 'כתובת האימייל החדשה אינה תקינה',
    'New email address is required': 'יש להזין כתובת אימייל חדשה',
    'Password is required': 'יש להזין סיסמה',
    'Password must contain at least 8 characters': 'הסיסמה חייבת להכיל לפחות 8 תווים',
    'Current password is required': 'יש להזין את הסיסמה הנוכחית',
    'New password is required': 'יש להזין סיסמה חדשה',
    'New password must contain at least 8 characters': 'הסיסמה החדשה חייבת להכיל לפחות 8 תווים',
    'New password must be different from the current password': 'הסיסמה החדשה חייבת להיות שונה מהסיסמה הנוכחית',
    'The current password is incorrect': 'הסיסמה הנוכחית שגויה',
    'Reset token is required': 'נדרש אסימון לאיפוס הסיסמה',
    'Verification token is required': 'נדרש אסימון אימות',
    'The password reset link is invalid or has expired': 'הקישור לאיפוס הסיסמה אינו תקין או שפג תוקפו',
    'The email verification link is invalid or has expired': 'הקישור לאימות האימייל אינו תקין או שפג תוקפו',
    'The new email address is identical to the current email address': 'כתובת האימייל החדשה זהה לכתובת הנוכחית',
    'The new email address must be different from the current email address': 'כתובת האימייל החדשה חייבת להיות שונה מהכתובת הנוכחית',
    'Email notification preference must be a boolean': 'העדפת קבלת התראות באימייל חייבת להיות ערך בוליאני',
    'Preferred language must be en or he': 'יש לבחור שפה נתמכת: עברית או אנגלית',
    'Preferred currency must be ILS or USD': 'המטבע חייב להיות ILS או USD',
    'At least one field must be provided (name, emailNotificationsEnabled, preferredLanguage, preferredCurrency or avatarId)': 'יש לספק לפחות שדה אחד לעדכון הפרופיל',
    'At least one field must be provided (name, emailNotificationsEnabled, preferredLanguage or avatarId)': 'יש לספק לפחות שדה אחד לעדכון הפרופיל',
    'Invalid avatar selection': 'בחירת האווטאר אינה תקינה',
    'Please select a valid avatar': 'יש לבחור אווטאר תקין',
    'Invalid file name': 'שם הקובץ אינו תקין',
    'The file extension cannot be changed': 'לא ניתן לשנות את סיומת הקובץ',
    'At least one field must be provided (name or emailNotificationsEnabled or preferredLanguage)': 'יש לספק לפחות שדה אחד לעדכון הפרופיל',
    'At least one field must be provided (name or emailNotificationsEnabled)': 'יש לספק לפחות שדה אחד לעדכון הפרופיל',
    'Registration completed successfully': 'ההרשמה הושלמה בהצלחה',
    'Login successful': 'ההתחברות הצליחה',
    'If the email exists, a password reset link has been sent': 'אם כתובת האימייל רשומה במערכת, נשלח קישור לאיפוס הסיסמה',
    'Password reset successfully': 'הסיסמה אופסה בהצלחה',
    'Password updated successfully': 'הסיסמה עודכנה בהצלחה',
    'Profile updated successfully': 'הפרופיל עודכן בהצלחה',
    'Verification email sent to the new address': 'הודעת אימות נשלחה לכתובת האימייל החדשה',
    'Email verified and updated successfully': 'כתובת האימייל אומתה ועודכנה בהצלחה',
    'Subscription not found': 'המנוי לא נמצא',
    'Subscription or participant not found': 'המנוי או המשתתף לא נמצאו',
    'Subscription owner not found': 'בעל המנוי לא נמצא',
    'Subscription is already canceled': 'המנוי כבר בוטל',
    'Subscription changed during the operation': 'המנוי השתנה במהלך הפעולה, יש לנסות שוב',
    'Subscription name cannot be empty': 'שם המנוי אינו יכול להיות ריק',
    'Subscription name is required': 'יש להזין שם מנוי',
    'Invalid subscription ID': 'מזהה מנוי אינו תקין',
    'Invalid subscription category': 'קטגוריית המנוי אינה תקינה',
    'Invalid status filter': 'מסנן הסטטוס אינו תקין',
    'Invalid category filter': 'מסנן הקטגוריה אינו תקין',
    'Search must be a string': 'ערך החיפוש חייב להיות טקסט',
    'Icon must be a string': 'ערך הסמל חייב להיות טקסט',
    'Currency must be ILS or USD': 'המטבע חייב להיות שקל או דולר',
    'Invalid billing frequency': 'תדירות החיוב אינה תקינה',
    'Price must be greater than or equal to 0': 'המחיר חייב להיות גדול מאפס או שווה לו',
    'installmentsCount must be an integer': 'מספר התשלומים חייב להיות מספר שלם',
    'installmentsCount must be an integer between 1 and 12': 'מספר התשלומים חייב להיות מספר שלם בין 1 ל־12',
    'installmentsCount must be an integer greater than or equal to 1': 'מספר התשלומים חייב להיות מספר שלם חיובי',
    'Monthly installments are only supported for yearly subscriptions': 'תשלומים חודשיים נתמכים רק במנויים שנתיים',
    'originalBillingDate must be a valid ISO 8601 date': 'תאריך החיוב המקורי חייב להיות תאריך תקין',
    'offer must be an object or null': 'פרטי המבצע אינם תקינים',
    'Offer type must be freeTrial or introductoryPrice': 'סוג המבצע חייב להיות תקופת ניסיון או מחיר היכרות',
    'offer.startDate must be a valid ISO 8601 date': 'תאריך תחילת המבצע אינו תקין',
    'offer.endDate must be a valid ISO 8601 date': 'תאריך סיום המבצע אינו תקין',
    'offer.endDate must be on or after offer.startDate': 'תאריך סיום המבצע חייב להיות ביום תחילתו או אחריו',
    'offer.durationDays must be a positive integer': 'משך המבצע בימים חייב להיות מספר שלם חיובי',
    'offer.price must be greater than or equal to 0': 'מחיר המבצע חייב להיות גדול מאפס או שווה לו',
    'offer.currency must be ILS or USD': 'מטבע המבצע חייב להיות שקל או דולר',
    'Invalid offer.frequency': 'תדירות החיוב במבצע אינה תקינה',
    'Provide either offer.endDate or offer.durationDays': 'יש להזין תאריך סיום או משך מבצע',
    'Cannot update a canceled subscription': 'לא ניתן לערוך מנוי שבוטל',
    'Cannot add participants to a canceled subscription': 'לא ניתן להוסיף משתתפים למנוי שבוטל',
    'Cannot remove participants from a canceled subscription': 'לא ניתן להסיר משתתפים ממנוי שבוטל',
    'Cannot respond to an invitation for a canceled subscription': 'לא ניתן להגיב להזמנה למנוי שבוטל',
    'Cannot update payment status after the final billing period of a canceled subscription': 'לא ניתן לעדכן תשלום לאחר תקופת החיוב האחרונה של מנוי שבוטל',
    'Only the subscription owner can cancel this subscription': 'רק בעל המנוי יכול לבטל אותו',
    'Only the subscription owner can delete this subscription': 'רק בעל המנוי יכול למחוק אותו',
    'Only the subscription owner can update this subscription': 'רק בעל המנוי יכול לעדכן אותו',
    'Only the subscription owner can invite participants': 'רק בעל המנוי יכול להזמין משתתפים',
    'Only participants who have accepted the invitation can update their payment status': 'רק משתתפים שאישרו את ההזמנה יכולים לעדכן את סטטוס התשלום',
    'participantEmails must be an array': 'יש לספק רשימה של כתובות אימייל למשתתפים',
    'Provide a list with at least one email address': 'יש לספק רשימה עם לפחות כתובת אימייל אחת',
    'Provide at least one email address': 'יש לספק לפחות כתובת אימייל אחת',
    'Provide at least one valid email address': 'יש לספק לפחות כתובת אימייל תקינה אחת',
    'Invalid participant email address': 'כתובת האימייל של המשתתף אינה תקינה',
    'One of the participants is already in the subscription': 'אחד המשתתפים כבר נמצא במנוי',
    'Participant not found in this subscription': 'המשתתף לא נמצא במנוי זה',
    'Participant identifier is required': 'נדרש מזהה משתתף',
    'Participant identifier (userId or email) is required': 'נדרש מזהה משתתף או כתובת אימייל',
    'Action must be accept or decline': 'יש לבחור אישור או דחייה',
    'Payment status must be Paid or Unpaid': 'סטטוס התשלום חייב להיות שולם או לא שולם',
    'Subscription owners do not have a payment status': 'לבעלי מנויים אין סטטוס תשלום',
    'The subscription owner cannot decline or leave their own subscription': 'בעל המנוי לא יכול לדחות את המנוי שלו או לעזוב אותו',
    'The subscription owner cannot leave; cancel or delete the subscription instead': 'בעל המנוי לא יכול לעזוב אותו; ניתן לבטל או למחוק את המנוי',
    'This invitation has already been accepted': 'ההזמנה כבר אושרה',
    'You are not an invited participant in this subscription': 'אינך משתתף שהוזמן למנוי זה',
    'You cannot invite yourself.': 'לא ניתן להזמין את עצמך',
    'You do not have permission to delete this subscription': 'אין לך הרשאה למחוק את המנוי',
    'You do not have permission to remove this participant': 'אין לך הרשאה להסיר משתתף זה',
    'You do not have permission to view this subscription': 'אין לך הרשאה לצפות במנוי',
    'Invitations sent successfully': 'ההזמנות נשלחו בהצלחה',
    'Subscription deleted successfully': 'המנוי נמחק בהצלחה',
    'Product not found': 'המוצר לא נמצא',
    'Product or document not found': 'המוצר או המסמך לא נמצאו',
    'Invalid product ID': 'מזהה המוצר אינו תקין',
    'Invalid document ID': 'מזהה המסמך אינו תקין',
    'Document not found': 'המסמך לא נמצא',
    'You do not have access to this product': 'אין לך הרשאה לצפות במוצר זה',
    'Product deleted successfully': 'המוצר נמחק בהצלחה',
    'Product changed during document upload': 'המוצר השתנה במהלך העלאת המסמך, יש לנסות שוב',
    'Product documents changed during deletion': 'מסמכי המוצר השתנו במהלך המחיקה, יש לנסות שוב',
    'Warranty information is required': 'יש להזין פרטי אחריות',
    'Warranty duration is out of range': 'משך האחריות מחוץ לטווח המותר',
    'Warranty end date cannot precede purchase date': 'תאריך סיום האחריות אינו יכול להיות לפני תאריך הרכישה',
    'Purchase date cannot be in the future': 'תאריך הרכישה אינו יכול להיות בעתיד',
    'Provide either a warranty end date or a warranty duration': 'יש לספק תאריך סיום אחריות או משך אחריות',
    'Warranty duration must be a positive integer': 'משך האחריות חייב להיות מספר שלם חיובי',
    'Warranty duration unit must be months or years': 'יחידת משך האחריות חייבת להיות חודשים או שנים',
    'No valid fields to update': 'לא סופקו שדות תקינים לעדכון',
    'Files must be an array': 'יש לספק רשימת קבצים',
    'At least one file is required': 'נדרש לפחות קובץ אחד',
    'Document types must be a valid JSON array': 'סוגי המסמכים חייבים להיות רשימת JSON תקינה',
    'Each file must have a valid document type': 'לכל קובץ נדרש סוג מסמך תקין',
    'Invalid file content': 'תוכן הקובץ אינו תקין',
    'Product image must be an image file': 'תמונת המוצר חייבת להיות קובץ תמונה',
    'Unsupported file type': 'סוג הקובץ אינו נתמך',
    'Unsupported or invalid file type': 'סוג הקובץ אינו נתמך או אינו תקין',
    'Document must be an image or PDF': 'המסמך חייב להיות תמונה או PDF',
    'Documents cannot contain null elements': 'רשימת המסמכים אינה יכולה לכלול ערכים ריקים',
    'File size exceeds the allowed limit': 'גודל הקובץ חורג מהמגבלה המותרת',
    'Invalid file upload': 'העלאת הקובץ אינה תקינה',
    'Unexpected file field': 'שדה קובץ לא צפוי',
    'Malformed multipart request': 'בקשת העלאת הקבצים אינה תקינה',
    'Failed to process file upload': 'לא ניתן לעבד את העלאת הקובץ',
    'Failed to store documents': 'שמירת המסמכים נכשלה',
    'Failed to retrieve document': 'טעינת המסמך נכשלה',
    'Failed to read stored file': 'קריאת הקובץ נכשלה',
    'Failed to delete stored file': 'מחיקת הקובץ נכשלה',
    'Invalid notification ID': 'מזהה ההתראה אינו תקין',
    'Notification not found': 'ההתראה לא נמצאה',
    'You cannot update this notification': 'אין לך הרשאה לעדכן התראה זו',
    'isRead must be a boolean': 'סטטוס הקריאה חייב להיות ערך בוליאני',
    'Notification marked as read': 'ההתראה סומנה כנקראה',
    'Notification marked as unread': 'ההתראה סומנה כלא נקראה',
    'All notifications marked as read': 'כל ההתראות סומנו כנקראו',
    'You cannot delete this notification': 'אין לך הרשאה למחוק התראה זו',
    'Notification deleted': 'ההתראה נמחקה',
    'All notifications deleted': 'כל ההתראות נמחקו',
}));

const fieldLabels = new Map(Object.entries({
    name: 'שם', purchaseDate: 'תאריך הרכישה', storeName: 'שם החנות',
    notes: 'הערות', warrantyEndDate: 'תאריך סיום האחריות',
    originalBillingDate: 'תאריך החיוב המקורי',
    'offer.startDate': 'תאריך תחילת המבצע', 'offer.endDate': 'תאריך סיום המבצע',
}));

function translateMessage(message, language) {
    if (language !== 'he' || typeof message !== 'string') return message;
    if (hebrew.has(message)) return hebrew.get(message);

    const patterns = [
        [/^A product can contain up to (\d+) documents$/, (n) => `ניתן לצרף עד ${n} מסמכים למוצר`],
        [/^Yearly subscriptions can have up to (\d+) monthly installments$/, (n) => `ניתן לפרוס מנוי שנתי לעד ${n} תשלומים חודשיים`],
        [/^A participant with email (.+) is already in the subscription$/s, (email) => `משתתף עם כתובת האימייל ${email} כבר נמצא במנוי`],
        [/^Invalid billing frequency: (.+)$/s, (frequency) => `תדירות חיוב אינה תקינה: ${frequency}`],
        [/^Invalid date for (.+)$/s, (field) => `תאריך לא תקין עבור ${fieldLabels.get(field) || field}`],
        [/^(name|purchaseDate|storeName|notes|warrantyEndDate) must be a string$/, (field) => `השדה ${fieldLabels.get(field)} חייב להיות טקסט`],
        [/^(name|purchaseDate|storeName|notes|warrantyEndDate) is required$/, (field) => `יש להזין ${fieldLabels.get(field)}`],
        [/^(name|purchaseDate|storeName|notes|warrantyEndDate) (?:must be a valid ISO date|is invalid)$/, (field) => `השדה ${fieldLabels.get(field)} אינו תקין`],
    ];

    for (const [pattern, format] of patterns) {
        const match = pattern.exec(message);
        if (match) return format(...match.slice(1));
    }
    return message;
}

function translateDetails(details, language) {
    if (language !== 'he' || !Array.isArray(details)) return details;
    return details.map((detail) => detail && typeof detail === 'object' &&
        typeof detail.message === 'string'
        ? { ...detail, message: translateMessage(detail.message, language) }
        : detail);
}

function accountEmail(kind, url, language) {
    if (kind === 'passwordReset') {
        return language === 'he' ? {
            subject: 'איפוס סיסמה - WatchDog',
            text: `לאיפוס הסיסמה יש לפתוח את הקישור הבא: ${url}`,
        } : {
            subject: 'Password Reset - WatchDog',
            text: `To reset your password, please follow this link: ${url}`,
        };
    }
    if (kind === 'verifyEmail') {
        return language === 'he' ? {
            subject: 'אימות כתובת אימייל חדשה - WatchDog',
            text: `לאימות כתובת האימייל החדשה יש לפתוח את הקישור הבא: ${url}`,
        } : {
            subject: 'Verify Your New Email Address - WatchDog',
            text: `To verify your new email address, please follow this link: ${url}`,
        };
    }
    throw new TypeError('Unknown account email template');
}

module.exports = {
    SUPPORTED_LANGUAGES, isSupportedLanguage, normalizeLanguage,
    requestLanguage, translateMessage, translateDetails, accountEmail,
};
