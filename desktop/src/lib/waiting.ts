// «In attesa»: the person waits for an answer to a message. It is the backend's follow-up reminder (model.rs,
// `is_waiting`; scheduler.rs): the message leaves the inbox, an answer in its conversation ends the wait by itself,
// and with no answer by the day of the reminder it comes back to the top of the inbox.

/** After how many days without an answer the message comes back. */
export const FOLLOW_UP_DAYS = 3;
