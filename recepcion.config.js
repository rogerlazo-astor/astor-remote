/* Explicit isolated prescription test configuration; never use production or a secret key. */
window.ASTOR_RX_PILOT_CONFIG = Object.freeze({
  enabled: false, mode: 'synthetic-staging', allowedOrigin: '',
  supabaseUrl: '', publishableKey: '', allowOCR: false, allowTrustedEvidence: false
});
