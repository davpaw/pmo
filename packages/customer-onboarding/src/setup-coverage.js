/** Explicit onboarding ownership. Update alongside adapter changes; never derive this from adapters at runtime. */
export const SETUP_COVERAGE = {
  'atlas-access': {
    prompts: ['atlas_admin_key_reference', 'atlas_admin_key_reference_revoked', 'atlas_authorityVerified', 'atlas_adminRoleVerified', 'atlas_sessionSigningVerified', 'atlas_policyVerified', 'atlas_transportVerified', 'atlas_rotationVerified'].sort(),
    environment: [],
    step: 'identity.idp',
  },
  passkeys: {
    prompts: ['passkey_enabled', 'passkey_existing', 'passkey_origins', 'passkey_previous_rp_id', 'passkey_recent_login_seconds', 'passkey_relogin_days', 'passkey_rp_id', 'passkey_rp_id_change_confirmed', 'passkey_rp_name'],
    environment: ['PLATFORM_PASSKEY_ORIGINS', 'PLATFORM_PASSKEY_RECENT_LOGIN_SECONDS', 'PLATFORM_PASSKEY_RELOGIN_DAYS', 'PLATFORM_PASSKEY_RP_ID', 'PLATFORM_PASSKEY_RP_NAME'],
    step: 'identity.idp',
  },
  'access-policy':{prompts:['access_policy_json','access_policy_identity_review','access_policy_independent_review'],environment:[],step:'deploy.platform'},
  'request-types': { prompts: ['request_types_confirmed', 'request_types_current_json', 'request_types_json', 'request_types_owner'], environment: [], step: 'deploy.platform' },
  'registration-calendar': { prompts: ['registration_calendar_owner', 'registration_calendar_confirmed'], environment: ['REGISTRATION_CALENDAR_JSON'], step: 'deploy.platform' },
  institution: { prompts: ['institution_id', 'institution_display_name', 'institution_store_review'], environment: ['HIGHERED_INSTITUTION_ID', 'HIGHERED_INSTITUTION_NAME', 'PLATFORM_OIDC_ROLE_MAP_JSON'], step: 'deploy.institution' },
  'sign-out': { prompts: ['signout_redirect_url', 'institution_mascot_url', 'institution_mascot_alt'], environment: ['HIGHERED_SIGNOUT_REDIRECT_URL', 'HIGHERED_INSTITUTION_MASCOT_URL', 'HIGHERED_INSTITUTION_MASCOT_ALT'], step: 'deploy.institution' },
  'campus-time-zone': { prompts: ['campus_time_zone', 'campus_time_zone_source', 'campus_time_zone_confirmed'], environment: ['HIGHERED_CAMPUS_TIME_ZONE', 'HIGHERED_CAMPUS_TIME_ZONE_SOURCE'], step: 'deploy.institution' },
  "workflow": { "prompts": ["workflow_storage_confirmed", "workflow_identity_confirmed"], "environment": [], "step": "deploy.database" },
  'policy-catalog': { prompts: ['policy_catalog_owner', 'policy_requirements_owner', 'policy_catalog_scope_review', 'policy_assurance_mode', 'policy_assurance_json'], environment: [], step: 'deploy.platform' },
  "ai-router": {
    "prompts": [
      "ai_router_agreement",
      "ai_router_agreement_reference",
      "ai_router_agreement_review",
      "ai_router_base_url",
      "ai_router_token_reference",
      "ai_router_token_reference_revoked"
    ],
    "environment": [
      "HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE",
      "HIGHERED_AI_AIROUTER_AGREEMENT_REVIEW",
      "HIGHERED_AI_AIROUTER_BASE_URL",
      "HIGHERED_AI_AIROUTER_TOKEN"
    ],
    "step": "deploy.airouter"
  },
  "model-agreements": {
    "prompts": [
      "model_backup_agreement",
      "model_backup_agreement_reference",
      "model_backup_agreement_review",
      "model_primary_agreement",
      "model_primary_agreement_reference",
      "model_primary_agreement_review"
    ],
    "environment": [
      "HIGHERED_AI_BACKUP_AGREEMENT_REFERENCE",
      "HIGHERED_AI_BACKUP_AGREEMENT_REVIEW",
      "HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE",
      "HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW"
    ],
    "step": "deploy.env"
  },
  "audit-signing": {
    "prompts": [
      "audit_signing_key_reference",
      "audit_signing_key_reference_revoked"
    ],
    "environment": [
      "PLATFORM_AUDIT_HMAC_KEY"
    ],
    "step": "deploy.audit"
  },
  "column-protection": {
    "prompts": [
      "column_keys_reference",
      "column_keys_resealed",
      "hash_peppers_reference"
    ],
    "environment": [
      "HIGHERED_COLUMN_KEYS",
      "HIGHERED_HASH_PEPPERS"
    ],
    "step": "deploy.database"
  },
  "record-encryption": {
    "prompts": [
      "record_key_reference",
      "record_key_resealed",
      "record_retired_keys_reference"
    ],
    "environment": [
      "HIGHERED_RECORD_KEY",
      "HIGHERED_RECORD_KEYS_RETIRED"
    ],
    "step": "deploy.database"
  },
  "audit-checkpoint": {
    "prompts": [
      "audit_checkpoint_location",
      "audit_checkpoint_rewriter"
    ],
    "environment": [
      "PLATFORM_AUDIT_CHECKPOINT_FILE"
    ],
    "step": "deploy.audit"
  },
  "campus-connections": {
    "prompts": [
      "campus_audiences_consent",
      "campus_audiences_enabled",
      "campus_audiences_token_reference",
      "campus_audiences_token_reference_revoked",
      "campus_audiences_url",
      "campus_calendar_consent",
      "campus_calendar_enabled",
      "campus_calendar_token_reference",
      "campus_calendar_token_reference_revoked",
      "campus_calendar_url",
      "campus_dining_consent",
      "campus_dining_enabled",
      "campus_dining_token_reference",
      "campus_dining_token_reference_revoked",
      "campus_dining_url",
      "campus_marketcircle_consent",
      "campus_marketcircle_enabled",
      "campus_marketcircle_token_reference",
      "campus_marketcircle_token_reference_revoked",
      "campus_marketcircle_url",
      "campus_messages_consent",
      "campus_messages_enabled",
      "campus_messages_token_reference",
      "campus_messages_token_reference_revoked",
      "campus_messages_url",
      "campus_organizations_consent",
      "campus_organizations_enabled",
      "campus_organizations_token_reference",
      "campus_organizations_token_reference_revoked",
      "campus_organizations_url",
      "campus_parking_consent",
      "campus_parking_enabled",
      "campus_parking_token_reference",
      "campus_parking_token_reference_revoked",
      "campus_parking_url",
      "campus_reports_consent",
      "campus_reports_enabled",
      "campus_reports_token_reference",
      "campus_reports_token_reference_revoked",
      "campus_reports_url"
    ],
    "environment": [
      "HIGHERED_AUDIENCES_CONSENT",
      "HIGHERED_AUDIENCES_TOKEN",
      "HIGHERED_AUDIENCES_URL",
      "HIGHERED_CALENDAR_CONSENT",
      "HIGHERED_CALENDAR_TOKEN",
      "HIGHERED_CALENDAR_URL",
      "HIGHERED_DINING_CONSENT",
      "HIGHERED_DINING_TOKEN",
      "HIGHERED_DINING_URL",
      "HIGHERED_MARKETCIRCLE_CONSENT",
      "HIGHERED_MARKETCIRCLE_TOKEN",
      "HIGHERED_MARKETCIRCLE_URL",
      "HIGHERED_MESSAGES_CONSENT",
      "HIGHERED_MESSAGES_TOKEN",
      "HIGHERED_MESSAGES_URL",
      "HIGHERED_ORGANIZATIONS_CONSENT",
      "HIGHERED_ORGANIZATIONS_TOKEN",
      "HIGHERED_ORGANIZATIONS_URL",
      "HIGHERED_PARKING_CONSENT",
      "HIGHERED_PARKING_TOKEN",
      "HIGHERED_PARKING_URL",
      "HIGHERED_REPORTS_CONSENT",
      "HIGHERED_REPORTS_TOKEN",
      "HIGHERED_REPORTS_URL"
    ],
    "step": "integrate.campus-connections"
  },
  "catalog": {
    "prompts": [
      "catalog_import_format",
      "catalog_import_source_name",
      "catalog_query_indexing",
      "catalog_refresh_cadence",
      "catalog_source_profile",
      "catalog_source_reference",
      "catalog_source_transport",
      "catalog_start",
      "catalog_term",
      "institution_name",
      "program_model",
      "scheduler_handoff"
    ],
    "environment": [],
    "step": "discover.answers"
  },
  "certificate-documents": {
    "prompts": [
      "certificate_issuer_name",
      "certificate_signing_key_reference",
      "certificate_signing_key_reference_revoked"
    ],
    "environment": [
      "HIGHERED_CERTIFICATE_ISSUER",
      "HIGHERED_CERTIFICATE_SIGNING_KEY"
    ],
    "step": "deploy.certificates"
  },
  "database": {
    "prompts": [
      "database_credential_reference",
      "database_credential_reference_revoked",
      "database_migrated"
    ],
    "environment": [
      "HIGHERED_DATABASE_URL",
      "NODE_ENV",
      "PLATFORM_DEMONSTRATION_DATA"
    ],
    "step": "deploy.database"
  },
  "edfi": {
    "prompts": [
      "edfi_base_url",
      "edfi_client_id_reference",
      "edfi_client_id_reference_revoked",
      "edfi_client_secret_reference",
      "edfi_client_secret_reference_revoked",
      "edfi_read_only_access"
    ],
    "environment": [
      "EDFI_BASE_URL",
      "EDFI_CLIENT_ID",
      "EDFI_CLIENT_SECRET"
    ],
    "step": "configure.edfi"
  },
  "feedback": {
    "prompts": [
      "feedback_gateway_origins",
      "feedback_jira_base_url",
      "feedback_jira_issue_type",
      "feedback_jira_project",
      "feedback_jira_service_account",
      "feedback_jira_token_reference",
      "feedback_jira_token_reference_revoked",
      "feedback_jira_workflow_confirmed",
      "feedback_reviewer_tokens_reference",
      "feedback_reviewer_tokens_reference_revoked"
    ],
    "environment": [
      "FEEDBACK_ORIGINS",
      "FEEDBACK_TOKENS",
      "JIRA_API_TOKEN",
      "JIRA_BASE_URL",
      "JIRA_EMAIL",
      "JIRA_FEEDBACK_ISSUE_TYPE",
      "JIRA_FEEDBACK_PROJECT"
    ],
    "step": "configure.run"
  },
  "lti": {
    "prompts": [
      "lti_authorization_endpoint",
      "lti_client_id",
      "lti_client_secret_issued",
      "lti_client_secret_reference",
      "lti_client_secret_reference_revoked",
      "lti_deployment_ids",
      "lti_email_domains",
      "lti_email_ownership",
      "lti_email_trust",
      "lti_issuer",
      "lti_jwks_uri",
      "lti_lms_product",
      "lti_registrations_file",
      "lti_token_endpoint",
      "lti_tool_key_id",
      "lti_tool_private_key_reference",
      "lti_tool_private_key_reference_revoked"
    ],
    "environment": [
      "PLATFORM_LTI_REGISTRATIONS_FILE",
      "PLATFORM_LTI_TOOL_KEY_ID",
      "PLATFORM_LTI_TOOL_PRIVATE_KEY"
    ],
    "step": "identity.idp"
  },
  "reminders": {
    "prompts": [
      "reminders_enabled", "reminders_channels_url", "reminders_channels_token_reference", "reminders_sms_confirmed",
      "reminders_smtp_enabled", "reminders_smtp_host", "reminders_smtp_port", "reminders_smtp_user_credential_reference",
      "reminders_smtp_password_reference", "reminders_smtp_confirmed", "reminders_utc_offset_minutes",
      "reminders_channels_token_reference_revoked", "reminders_smtp_user_credential_reference_revoked", "reminders_smtp_password_reference_revoked"
    ],
    "environment": ["LOGMAP_CHANNELS_URL", "LOGMAP_CHANNELS_PROXY_TOKEN", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "REMINDER_UTC_OFFSET_MINUTES"],
    "step": "integrate.notifications"
  },
  "notifications": {
    "prompts": [
      "notify_consent",
      "notify_enabled",
      "notify_token_reference",
      "notify_token_reference_revoked",
      "notify_url"
    ],
    "environment": [
      "HIGHERED_NOTIFY_CONSENT",
      "HIGHERED_NOTIFY_TOKEN",
      "HIGHERED_NOTIFY_URL"
    ],
    "step": "integrate.notifications"
  },
  "lms-grades": {
    "prompts": [
      "lms_api_app_key_reference",
      "lms_api_app_key_reference_revoked",
      "lms_api_app_secret_reference",
      "lms_api_app_secret_reference_revoked",
      "lms_api_authorized",
      "lms_api_enabled",
      "lms_api_url",
      "lms_file_authorized",
      "lms_file_enabled"
    ],
    "environment": [
      "HIGHERED_LMS_APP_KEY",
      "HIGHERED_LMS_APP_SECRET",
      "HIGHERED_LMS_URL"
    ],
    "step": "integrate.lms-grades"
  },
  "action-outbox": {
    "prompts": [
      "outbox_consent",
      "outbox_enabled",
      "outbox_token_reference",
      "outbox_token_reference_revoked",
      "outbox_url"
    ],
    "environment": [
      "HIGHERED_OUTBOX_CONSENT",
      "HIGHERED_OUTBOX_TOKEN",
      "HIGHERED_OUTBOX_URL"
    ],
    "step": "integrate.action-outbox"
  },
  "pmo-agent": {
    "prompts": [
      "pmo_agent_base_url",
      "pmo_agent_key_reference",
      "pmo_agent_key_reference_revoked",
      "pmo_agent_model"
    ],
    "environment": [
      "PMO_AGENT_API_KEY",
      "PMO_AGENT_BASE_URL",
      "PMO_AGENT_MODEL"
    ],
    "step": "configure.run"
  },
  "pmo-upstream": {
    "prompts": [
      "pmo_upstream_auth",
      "pmo_upstream_revision",
      "pmo_upstream_token_reference",
      "pmo_upstream_token_reference_revoked"
    ],
    "environment": [],
    "step": "configure.pmo-upstream"
  },
  "institution-policy-data": {
    "prompts": [
      "institution_policy_approved",
      "institution_policy_file",
      "institution_policy_json"
    ],
    "environment": [],
    "step": "identity.policy"
  },
  "query-retrieval": {
    "prompts": [
      "query_access_token_reference",
      "query_access_token_reference_revoked",
      "query_service_url"
    ],
    "environment": [
      "HIGHERED_QUERY_ACCESS_TOKEN",
      "HIGHERED_QUERY_SERVICE_URL"
    ],
    "step": "deploy.airouter"
  },
  "reports-library": {
    "prompts": [
      "reports_seal_key_reference",
      "reports_seal_key_reference_revoked"
    ],
    "environment": [
      "HIGHERED_AI_BACKUP_MODEL_BALANCED",
      "HIGHERED_AI_BACKUP_MODEL_CAREFUL",
      "HIGHERED_AI_BACKUP_MODEL_FAST",
      "HIGHERED_AI_PRIMARY_MODEL_BALANCED",
      "HIGHERED_AI_PRIMARY_MODEL_CAREFUL",
      "HIGHERED_AI_PRIMARY_MODEL_FAST",
      "HIGHERED_REPORTS_SEAL_KEY"
    ],
    "step": "deploy.reports"
  },
  "retention": {
    "prompts": [
      "retention_approval_authority",
      "retention_schedule_file"
    ],
    "environment": [
      "PLATFORM_RETENTION_SCHEDULE_FILE"
    ],
    "step": "configure.retention"
  },
  "scheduler": {
    "prompts": [
      "scheduler_api_base_url",
      "scheduler_token_reference"
    ],
    "environment": [],
    "step": "deploy.scheduler"
  },
  "sign-in": {
    "prompts": [
      "experience_api_url",
      "sign_in_client_id",
      "sign_in_client_secret_issued",
      "sign_in_client_secret_reference",
      "sign_in_client_secret_reference_revoked",
      "sign_in_idle_seconds",
      "sign_in_issuer",
      "sign_in_max_seconds",
      "sign_in_provider_profile",
      "sign_in_redirect_uri",
      "sign_in_role_claim",
      "sign_in_session_secret_reference",
      "sign_in_session_secret_reference_revoked"
    ],
    "environment": [
      "PLATFORM_OIDC_CLIENT_ID",
      "PLATFORM_OIDC_CLIENT_SECRET",
      "PLATFORM_OIDC_ISSUER",
      "PLATFORM_OIDC_PROVIDER_PROFILE",
      "PLATFORM_OIDC_REDIRECT_URI",
      "PLATFORM_OIDC_ROLE_CLAIM",
      "PLATFORM_OIDC_STUB",
      "PLATFORM_SESSION_IDLE_SECONDS",
      "PLATFORM_SESSION_MAX_SECONDS",
      "PLATFORM_SESSION_SECRET"
    ],
    "step": "identity.idp"
  },
  "solver": {
    "prompts": [
      "solver_service_url",
      "solver_token_reference",
      "solver_token_reference_revoked"
    ],
    "environment": [
      "SCHEDULE_SOLVER_TOKEN_REFERENCE",
      "SCHEDULE_SOLVER_URL"
    ],
    "step": "configure.solver"
  },
  "step-up": {
    "prompts": [
      "step_up_message_model",
      "step_up_message_model_choice",
      "step_up_provider_key_reference",
      "step_up_provider_key_reference_revoked",
      "step_up_provider_route",
      "step_up_provider_url"
    ],
    "environment": [
      "HIGHERED_AI_AIROUTER_ENABLED",
      "HIGHERED_STEPUP_MESSAGE_MODEL",
      "HIGHERED_STEPUP_PROVIDER",
      "HIGHERED_STEPUP_PROVIDER_KEY",
      "HIGHERED_STEPUP_PROVIDER_URL"
    ],
    "step": "identity.idp"
  }
}
