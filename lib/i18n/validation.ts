import type { Locale } from "./config";

/**
 * Nepali for the form messages in lib/validation/schemas.ts (the schemas are
 * shared with the server, which answers in English). Unknown messages are
 * shown as they are.
 */
const NE: Record<string, string> = {
  "Add a description": "विवरण लेख्नुहोस्",
  "At least 1 person": "कम्तीमा १ जना",
  "Children + elderly cannot be more than the total number of people":
    "बालबालिका र वृद्धवृद्धाको सङ्ख्या जम्मा मानिसभन्दा बढी हुन सक्दैन",
  "Choose a hazard type": "खतराको प्रकार छान्नुहोस्",
  "Choose a severity": "गम्भीरता छान्नुहोस्",
  "Choose your situation": "आफ्नो अवस्था छान्नुहोस्",
  "Enter a Nepal mobile number": "नेपालको मोबाइल नम्बर लेख्नुहोस्",
  "Enter a Nepal mobile number, e.g. 98XXXXXXXX": "नेपालको मोबाइल नम्बर लेख्नुहोस्, जस्तै 98XXXXXXXX",
  "Enter a valid email address": "सही इमेल ठेगाना लेख्नुहोस्",
  "Enter the 6-digit code": "६ अङ्कको कोड लेख्नुहोस्",
  "Enter your name": "आफ्नो नाम लेख्नुहोस्",
  "Password must be at least 6 characters": "पासवर्ड कम्तीमा ६ अक्षरको हुनुपर्छ",
  "Phone number is required": "फोन नम्बर चाहिन्छ",
  "Tell us if anyone is injured": "कोही घाइते छ कि छैन भन्नुहोस्",
  "Title is too short": "शीर्षक धेरै छोटो भयो",
  // Sign-in (lib/auth/otp-errors.ts)
  "Too many codes requested. Please wait a minute before trying again.": "धेरै पटक कोड मागियो। एक मिनेट पर्खेर फेरि प्रयास गर्नुहोस्।",
  "That code is incorrect or has expired. Check the SMS or request a new code.":
    "कोड मिलेन वा म्याद सकियो। SMS हेर्नुहोस् वा नयाँ कोड माग्नुहोस्।",
  "SMS could not be sent — the SMS provider is not configured or unavailable.":
    "SMS पठाउन सकिएन — SMS सेवा मिलाइएको छैन वा उपलब्ध छैन।",
  "New phone sign-ups are currently disabled.": "नयाँ फोन दर्ता अहिले बन्द छ।",
  "That phone number was not accepted. Use a Nepal mobile number such as 98XXXXXXXX.":
    "यो फोन नम्बर स्वीकार भएन। 98XXXXXXXX जस्तो नेपालको मोबाइल नम्बर प्रयोग गर्नुहोस्।",
  "No connection to the sign-in service. Check your internet connection. If you are in danger, use EMERGENCY SOS or call 100.":
    "साइन इन सेवासँग जोडिन सकिएन। इन्टरनेट जाँच्नुहोस्। खतरामा हुनुहुन्छ भने आपतकालीन SOS प्रयोग गर्नुहोस् वा १०० मा फोन गर्नुहोस्।",
  "Could not send the code. Please try again.": "कोड पठाउन सकिएन। फेरि प्रयास गर्नुहोस्।",
  "Could not verify the code. Please try again.": "कोड प्रमाणित हुन सकेन। फेरि प्रयास गर्नुहोस्।",
};

export function translateValidation(message: string | undefined, locale: Locale): string | undefined {
  if (!message || locale === "en") return message;
  if (NE[message]) return NE[message];
  // Some messages carry an English demo hint after a known sentence.
  const prefix = Object.keys(NE).find((k) => message.startsWith(`${k} `));
  return prefix ? `${NE[prefix]}${message.slice(prefix.length)}` : message;
}
