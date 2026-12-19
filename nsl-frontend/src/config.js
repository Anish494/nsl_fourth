// Runtime configuration read from Vite environment variables
export const CONFIG = {
  signWsUrl: import.meta.env.VITE_SIGN_WS_URL || '',
  demo: import.meta.env.VITE_DEMO !== 'false',
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
};
