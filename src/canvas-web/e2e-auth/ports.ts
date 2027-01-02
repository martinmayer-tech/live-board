/** The fixed ports of the sign-in suite. The realm file allows this page only at port 5174. */
export const PAGE_ORIGIN = "http://localhost:5174";
export const SYNC_PORT = 1235;
export const SERVICE_PORTS = { service: 1301, media: 17880, mediaTcp: 17881, mediaUdp: 17882 };
export const CONTROL_PORT = 1302;
/** The board server mails here. Keycloak mails to 1025, so two test files can each hold a mailbox. */
export const NEWS_MAIL_PORT = 1026;
