import { common } from "./en/common";
import { home } from "./en/home";
import { risk } from "./en/risk";
import { alerts } from "./en/alerts";
import { sos } from "./en/sos";
import { places } from "./en/places";
import { account } from "./en/account";
import { landing } from "./en/landing";

/** English (source) messages. Nepali must provide every key (type-checked). */
export const en = { common, home, risk, alerts, sos, places, account, landing };

type DeepString<T> = { [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };
export type Messages = DeepString<typeof en>;
