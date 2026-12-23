import type { Messages } from "./en";
import { common } from "./ne/common";
import { home } from "./ne/home";
import { risk } from "./ne/risk";
import { alerts } from "./ne/alerts";
import { sos } from "./ne/sos";
import { places } from "./ne/places";
import { account } from "./ne/account";
import { landing } from "./ne/landing";

/**
 * Nepali messages. Reviewed for plain, everyday wording; have a native
 * speaker from the pilot area check new strings before release.
 */
export const ne: Messages = { common, home, risk, alerts, sos, places, account, landing };
