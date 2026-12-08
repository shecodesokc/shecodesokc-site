// Public build-time UI switch. The Worker has an independent, fail-closed switch.
// Forms are enabled by default for production. Set PUBLIC_FORMS_ENABLED=false to disable.
// The Worker still requires FORMS_ENABLED=true plus D1 and secrets to accept submissions.
export const formsEnabled = import.meta.env.PUBLIC_FORMS_ENABLED !== 'false';
