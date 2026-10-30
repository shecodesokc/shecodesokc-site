// Public build-time UI switch. The Worker has an independent, fail-closed switch.
// Enable only after D1, retention, organizer review and runtime config are verified.
export const formsEnabled = import.meta.env.PUBLIC_FORMS_ENABLED === 'true';
