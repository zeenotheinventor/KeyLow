import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  COMPANY_DETAILS,
  LEGAL_FOOTER,
  LEGAL_PATHS,
  LEGAL_TEXT_UPDATED,
  LEGAL_URLS,
  PRIVACY_POLICY,
  TERMS,
  TERMS_VERSION,
} from "../../src/copy";
import { describeLastUpdated } from "../../src/copy/legal";
import { needsTermsAcceptance } from "../../src/terms";

import type { LegalDocument } from "../../src/copy";

const documents: ReadonlyArray<readonly [string, LegalDocument]> = [
  ["Privacy Policy", PRIVACY_POLICY],
  ["Terms", TERMS],
];

function textOf(document: LegalDocument): string[] {
  return [
    document.title,
    document.lastUpdated,
    ...document.sections.flatMap((section) => [
      section.heading,
      ...section.paragraphs,
      ...(section.bullets ?? []),
    ]),
  ];
}

function headingsOf(document: LegalDocument): string[] {
  return document.sections.map((section) => section.heading);
}

function allTextOf(document: LegalDocument): string {
  return textOf(document).join("\n");
}

describe("the legal copy", () => {
  describe("the terms version", () => {
    it("should be the date the current terms took effect, and not move with a copy change", () => {
      expect(TERMS_VERSION).toBe("2026-12-07");
    });

    it("should ask someone who accepted the terms of 7 November 2026 to accept again", () => {
      expect(
        needsTermsAcceptance(
          { terms_accepted_at: "2026-11-08T09:30:00+00:00", terms_version: "2026-11-07" },
          TERMS_VERSION,
        ),
      ).toBe(true);
    });

    it("should ask someone who accepted the terms of 26 October 2026 to accept again", () => {
      expect(
        needsTermsAcceptance(
          { terms_accepted_at: "2026-10-27T09:30:00+00:00", terms_version: "2026-10-26" },
          TERMS_VERSION,
        ),
      ).toBe(true);
    });

    it("should ask someone who accepted the terms of 23 October 2026 to accept again", () => {
      expect(
        needsTermsAcceptance(
          { terms_accepted_at: "2026-10-24T09:30:00+00:00", terms_version: "2026-10-23" },
          TERMS_VERSION,
        ),
      ).toBe(true);
    });

    it("should ask someone who accepted the terms of 18 October 2026 to accept again", () => {
      expect(
        needsTermsAcceptance(
          { terms_accepted_at: "2026-10-19T09:30:00+00:00", terms_version: "2026-10-18" },
          TERMS_VERSION,
        ),
      ).toBe(true);
    });

    it("should not ask someone who accepted the current terms again", () => {
      expect(
        needsTermsAcceptance(
          { terms_accepted_at: "2026-12-07T09:30:00+00:00", terms_version: TERMS_VERSION },
          TERMS_VERSION,
        ),
      ).toBe(false);
    });
  });

  describe("the last updated line", () => {
    it("should write the version date out in words", () => {
      expect(describeLastUpdated("2026-10-15")).toBe("Last updated 15 October 2026");
    });

    it("should drop the leading zero of the day", () => {
      expect(describeLastUpdated("2027-01-03")).toBe("Last updated 3 January 2027");
    });

    it("should come from its own date, the day the words last changed", () => {
      expect(LEGAL_TEXT_UPDATED).toBe("2026-12-07");
    });

    // The two dates can be equal, so only the source shows whether one is derived from the other.
    it("should be a date of its own in the source and not follow the terms version", () => {
      const source = readFileSync(
        path.join(import.meta.dirname, "..", "..", "src", "copy", "legal.ts"),
        "utf8",
      );
      expect(source).toMatch(/export const LEGAL_TEXT_UPDATED = "\d{4}-\d{2}-\d{2}";/);
    });

    it("should be what both documents show for the date the words last changed", () => {
      expect(PRIVACY_POLICY.lastUpdated).toBe(describeLastUpdated(LEGAL_TEXT_UPDATED));
      expect(TERMS.lastUpdated).toBe(describeLastUpdated(LEGAL_TEXT_UPDATED));
    });
  });

  describe("where the documents live", () => {
    it("should give the route paths of the two pages", () => {
      expect(LEGAL_PATHS).toEqual({ privacy: "/privacy", terms: "/terms" });
    });

    it("should give the public addresses the mobile app will link to", () => {
      expect(LEGAL_URLS).toEqual({
        privacy: "https://keylow-web.vercel.app/privacy",
        terms: "https://keylow-web.vercel.app/terms",
      });
    });

    it("should end each public address with its route path", () => {
      expect(LEGAL_URLS.privacy.endsWith(LEGAL_PATHS.privacy)).toBe(true);
      expect(LEGAL_URLS.terms.endsWith(LEGAL_PATHS.terms)).toBe(true);
    });
  });

  describe("the company details", () => {
    it("should name the company that runs Ki-Lo", () => {
      expect(COMPANY_DETAILS).toEqual({
        name: "Sojisoft Limited",
        companyNumber: "15811949",
        registeredIn: "England and Wales",
        registeredOffice: "45 St Lukes Road, Maidstone, Kent, ME14 5AS",
        contactEmail: "hello@sojisoft.com",
        icoRegistrationNumber: "ZB798189",
      });
    });
  });

  describe("the footer", () => {
    it("should state who runs Ki-Lo, where it is registered and its number and office", () => {
      expect(LEGAL_FOOTER.companyLine).toBe(
        "Ki-Lo is run by Sojisoft Limited, registered in England and Wales, company number 15811949. Registered office: 45 St Lukes Road, Maidstone, Kent, ME14 5AS.",
      );
    });

    it("should not show the ICO registration number", () => {
      expect(LEGAL_FOOTER.companyLine).not.toContain(COMPANY_DETAILS.icoRegistrationNumber);
    });

    it("should link to the Privacy Policy and the Terms of Use", () => {
      expect(LEGAL_FOOTER.links).toEqual([
        { label: "Privacy Policy", path: "/privacy" },
        { label: "Terms of Use", path: "/terms" },
      ]);
    });

    it("should name the navigation landmark", () => {
      expect(LEGAL_FOOTER.navigationLabel).toBe("Legal");
    });
  });

  describe.each(documents)("the %s", (_name, document) => {
    it("should carry the date it was last updated", () => {
      expect(document.lastUpdated).toBe("Last updated 7 December 2026");
    });

    it("should have sections that each have a heading and at least one paragraph", () => {
      expect(document.sections.length).toBeGreaterThan(0);
      for (const section of document.sections) {
        expect(section.heading).not.toBe("");
        expect(section.paragraphs.length).toBeGreaterThan(0);
      }
    });

    it("should not repeat a heading", () => {
      const headings = headingsOf(document);
      expect(new Set(headings).size).toBe(headings.length);
    });

    it("should name the product Ki-Lo", () => {
      expect(allTextOf(document)).toContain("Ki-Lo");
    });

    it("should say who runs Ki-Lo and how to reach them", () => {
      const text = allTextOf(document);
      expect(text).toContain("Sojisoft Limited");
      expect(text).toContain("hello@sojisoft.com");
    });

    it("should never speak as we, us or our", () => {
      for (const line of textOf(document)) {
        expect(line).not.toMatch(/\b(we|us|our)\b/i);
      }
    });

    it("should use no em dash, double hyphen or semicolon", () => {
      for (const line of textOf(document)) {
        expect(line).not.toMatch(/—|--|;/);
      }
    });

    it("should use British spelling", () => {
      expect(allTextOf(document)).not.toMatch(
        /\b(color|favorite|organization|license|center|analyze|authorize)/i,
      );
    });

    it("should say where to delete the account in the app, and that it is immediate and permanent", () => {
      const text = allTextOf(document);
      expect(text).toContain("from More, under Account, choose Delete account");
      expect(text).toContain("immediate and permanent");
      expect(text).not.toMatch(/Settings/);
    });

    it("should no longer say in-app delete is on the way", () => {
      expect(allTextOf(document)).not.toMatch(/on the way|Today, you delete/);
    });

    it("should keep the email address as the way to delete for anyone who cannot use the app", () => {
      expect(allTextOf(document)).toContain(
        "If you cannot use the app, or you use the web app, email hello@sojisoft.com",
      );
    });
  });

  describe("the Privacy Policy", () => {
    const text = allTextOf(PRIVACY_POLICY);

    it("should be titled Privacy Policy", () => {
      expect(PRIVACY_POLICY.title).toBe("Privacy Policy");
    });

    it("should name the data controller, its registered office and number", () => {
      expect(text).toContain("data controller");
      expect(text).toContain("45 St Lukes Road, Maidstone, Kent, ME14 5AS");
      expect(text).toContain("15811949");
    });

    it("should give the ICO registration number", () => {
      expect(text).toContain("ZB798189");
    });

    it("should list what Ki-Lo stores", () => {
      const stored = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "What Ki-Lo stores",
      );
      expect(stored?.bullets).toEqual([
        "Your email address and, if you sign in with email, a password. The password is kept only in a form that cannot be read back.",
        "If you sign in with Google, your Google account name, email address and a link to your profile picture.",
        "Your profile stats.",
        "Your weigh-ins, including any imported from Health Connect.",
        "Your body fat and lean mass readings, imported from Health Connect. Ki-Lo keeps only the value and the time of each reading.",
        "Your food diary.",
        "Your custom foods and recipes.",
        "Your workouts: sessions, sets, loads and the exercises you create.",
        "Your routines and training goals.",
        "Your goals, your targets and your expenditure estimates.",
        "If you turn the assistant on, your conversations with it, the list of changes it has made for you, and counts of how much you use it. The counts hold none of what you wrote. If you use photo logging, the photo you take of a meal is sent to the assistant and Ki-Lo does not keep it.",
      ]);
    });

    it("should name neither Apple nor HealthKit", () => {
      expect(text).not.toMatch(/Apple|HealthKit/);
    });

    it("should say the information runs the food diary, the workout log and the adaptive engine", () => {
      const why = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "Why Ki-Lo uses it",
      );
      expect(why?.paragraphs[0]).toBe(
        "Ki-Lo uses your information to run your food diary, your workout log and the adaptive engine. The engine estimates your energy expenditure and sets your targets.",
      );
    });

    it("should name workouts, routines and training goals as health data", () => {
      const basis = PRIVACY_POLICY.sections.find((section) => section.heading === "Lawful basis");
      expect(basis?.paragraphs).toContain(
        "Your weight, body fat, lean mass, food diary, body stats, workouts, routines and training goals are health data. For health data, the basis is your explicit consent. You give it when you tick the box at sign-up.",
      );
    });

    it("should say who cannot see the workouts, and that the mobile app keeps a copy on the phone with no encryption of its own, removed at sign out", () => {
      const stored = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "Where your information is stored",
      );
      expect(stored?.paragraphs).toEqual([
        "Your information is stored with Supabase, in its London region (eu-west-2).",
        "Other people who use Ki-Lo cannot see your workouts, routines, training goals or the exercises you create.",
        "The mobile app also keeps a copy of what you have recently looked at on your phone, so that it opens without a connection. That includes your food diary and targets, and your workouts, routines and training goals. The copy is in storage private to the Ki-Lo app. Ki-Lo does not add encryption of its own to it. It is removed when you sign out.",
      ]);
    });

    it("should say that, with the assistant on, Ki-Lo also uses the messages and information to answer and to make changes", () => {
      const why = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "Why Ki-Lo uses it",
      );
      expect(why?.paragraphs).toContain(
        "If you turn the assistant on, Ki-Lo also uses your messages and your information to answer your questions, including questions about your training, to log, copy and change your entries, to build and change your routines, and to change your training goals, custom exercises and workouts for you.",
      );
    });

    it("should say the information is used only to run the diary and the adaptive engine", () => {
      expect(text).toContain(
        "Your information is used for nothing else, apart from the error reports described under Who else handles your information.",
      );
    });

    it("should rest health data on explicit consent given by ticking the box at sign-up", () => {
      expect(text).toContain("explicit consent");
      expect(text).toContain("tick the box at sign-up");
    });

    it("should rest sending health data to Anthropic on a separate explicit consent, given by turning the assistant on", () => {
      const basis = PRIVACY_POLICY.sections.find((section) => section.heading === "Lawful basis");
      expect(basis?.paragraphs).toContain(
        "The assistant sends your messages, the health data it reads and any meal photo you take for photo logging to Anthropic. For that, the basis is your explicit consent, which you give when you turn the assistant on. It is off until you do.",
      );
    });

    it("should say consent can be withdrawn by deleting the account", () => {
      expect(text).toContain("withdraw your consent");
      expect(text).toContain("deleting your account");
    });

    it("should say consent to the assistant is withdrawn by turning it off, and the rest by deleting the account", () => {
      const basis = PRIVACY_POLICY.sections.find((section) => section.heading === "Lawful basis");
      expect(basis?.paragraphs).toContain(
        "You can withdraw your consent for the assistant at any time by turning it off in More, under Assistant. You can withdraw your consent for the rest of Ki-Lo at any time by deleting your account. See how to do that under How to use your rights.",
      );
    });

    it("should say where the information is stored", () => {
      expect(text).toContain("Supabase, in its London region (eu-west-2)");
    });

    it("should list every other company that handles information, and what it does", () => {
      const processors = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "Who else handles your information",
      );
      expect(processors?.bullets).toEqual([
        "Supabase: the database and sign-in.",
        "Vercel: hosts the web app.",
        "Expo: builds the mobile app and delivers app updates. When the app checks for updates, Expo sees the device's IP address and the app version. It never sees your diary or health data.",
        "Sentry: finds and fixes crashes and errors. When something goes wrong, it receives an error report: the app version, details of the device and app (such as the model, operating system, browser, language and time zone), the page or screen it happened on, the error's stack and your account ID. It never sees your diary, weigh-ins, body composition, body stats, workouts or training goals, and it does not keep your IP address. Sentry stores the reports in the EU, for 30 days.",
        "Anthropic: runs the AI model behind the assistant, and only if you turn the assistant on. It receives your messages, the Ki-Lo data the assistant reads to answer you or make a change, and any meal photo you take for photo logging. It deletes them within 30 days, unless it must keep them longer to enforce its usage policy or the law requires it, and it does not use them to train its models. Anthropic is based in the United States, so this data is processed outside the UK. Ki-Lo's agreement with Anthropic includes the UK's approved safeguard for that, the International Data Transfer Addendum.",
        "Google: only if you choose to sign in with Google. Google shares your account name, email address and a link to your profile picture with Ki-Lo.",
      ]);
    });

    it("should say Open Food Facts is an independent service that sees only the barcode or search text", () => {
      const lookups = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "Food and barcode lookups",
      );
      expect(lookups?.paragraphs).toEqual([
        "Open Food Facts is an independent service. It receives only the barcode or the search text from Ki-Lo's servers, never anything about you. It sees Ki-Lo's servers, not your device.",
      ]);
      expect(lookups?.bullets).toBeUndefined();
    });

    it("should promise health data is never sold, used for advertising or shared beyond those companies", () => {
      expect(text).toContain("Your health data is never sold.");
      expect(text).toContain("It is never used for advertising.");
      expect(text).toContain("It is never shared with anyone beyond the companies listed above.");
    });

    it("should say Anthropic never sees health data unless the assistant is on, and then only what the assistant reads", () => {
      expect(text).toContain(
        "Anthropic receives your health data only while the assistant is on, and only what you tell it, the meal photos you take, and what it reads to answer you or make a change.",
      );
    });

    it("should keep information until the account is deleted, then delete it", () => {
      expect(text).toContain("Your information is kept until you delete your account.");
    });

    it("should keep assistant conversations until the person deletes them or the account, and the list of changes until the account is deleted", () => {
      const kept = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "How long it is kept",
      );
      expect(kept?.paragraphs).toContain(
        "Your assistant conversations are kept until you delete them or delete your account. You can delete them in More, under Assistant. The list of changes the assistant has made for you is kept until you delete your account.",
      );
    });

    it("should say error reports and what Anthropic received are kept for 30 days and can outlast a deleted account", () => {
      const kept = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "How long it is kept",
      );
      expect(kept?.paragraphs).toContain(
        "The main exceptions are error reports, which Sentry keeps for 30 days, and what the assistant sent to Anthropic, which Anthropic keeps for up to 30 days. Both can outlast a deleted account, and Anthropic's copy can outlast a deleted conversation, by up to 30 days. Anthropic can keep its copy longer only to enforce its usage policy or where the law requires it.",
      );
    });

    it("should say Supabase keeps a sign-up and sign-in record in its own logs for up to 7 days after a deleted account", () => {
      const kept = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "How long it is kept",
      );
      expect(kept?.paragraphs).toContain(
        "Supabase also keeps a record of each sign-up and sign-in in its own logs, including your email address and the IP address you used. That record can outlast a deleted account by up to 7 days, and Ki-Lo cannot remove it sooner.",
      );
    });

    describe("on the assistant and Anthropic", () => {
      const anthropicLine = PRIVACY_POLICY.sections
        .find((section) => section.heading === "Who else handles your information")
        ?.bullets?.find((bullet) => bullet.startsWith("Anthropic:"));

      it("should name Anthropic as running the assistant, only when the person turns it on", () => {
        expect(anthropicLine).toContain("runs the AI model behind the assistant");
        expect(anthropicLine).toContain("only if you turn the assistant on");
      });

      it("should say Anthropic receives the messages and the Ki-Lo data the assistant reads", () => {
        expect(anthropicLine).toContain(
          "It receives your messages, the Ki-Lo data the assistant reads to answer you or make a change, and any meal photo you take for photo logging.",
        );
      });

      it("should say Anthropic deletes them within 30 days, and does not train on them", () => {
        expect(anthropicLine).toContain("deletes them within 30 days");
        expect(anthropicLine).toContain("does not use them to train its models");
      });

      it("should say Anthropic may keep them longer only to enforce its usage policy or where the law requires it", () => {
        expect(anthropicLine).toContain(
          "unless it must keep them longer to enforce its usage policy or the law requires it",
        );
      });

      it("should say the data is processed in the United States, outside the UK, under the International Data Transfer Addendum", () => {
        expect(anthropicLine).toContain(
          "Anthropic is based in the United States, so this data is processed outside the UK. Ki-Lo's agreement with Anthropic includes the UK's approved safeguard for that, the International Data Transfer Addendum.",
        );
      });
    });

    describe("on photo logging", () => {
      const sectionNamed = (heading: string) =>
        PRIVACY_POLICY.sections.find((section) => section.heading === heading);

      it("should say Ki-Lo does not keep the photo among what it stores", () => {
        expect(sectionNamed("What Ki-Lo stores")?.bullets).toContain(
          "If you turn the assistant on, your conversations with it, the list of changes it has made for you, and counts of how much you use it. The counts hold none of what you wrote. If you use photo logging, the photo you take of a meal is sent to the assistant and Ki-Lo does not keep it.",
        );
      });

      it("should say why the assistant uses a meal photo, and that the person checks before anything is logged", () => {
        expect(sectionNamed("Why Ki-Lo uses it")?.paragraphs).toContain(
          "If you use photo logging, the assistant uses your photo of a meal to name the foods on it and suggest an amount for each. You check them before anything is logged.",
        );
      });

      it("should say the photo should show the meal and nothing else", () => {
        expect(sectionNamed("Why Ki-Lo uses it")?.paragraphs).toContain(
          "A photo can show more than food, such as a face or a document on the table. Take the photo of your meal and nothing else.",
        );
      });

      it("should say how long it is kept: not at all by Ki-Lo, and up to 30 days by Anthropic", () => {
        expect(sectionNamed("How long it is kept")?.paragraphs).toContain(
          "Ki-Lo does not keep meal photos. They are not stored in your account, your diary, Ki-Lo's database, its file storage, its logs, its analytics or its error reports. Anthropic keeps what the assistant sent it, photos included, for up to 30 days, with the same exceptions as under Who else handles your information.",
        );
      });
    });

    it("should list the rights, including a complaint to the ICO at ico.org.uk", () => {
      const rights = PRIVACY_POLICY.sections.find((section) => section.heading === "Your rights");
      expect(rights?.bullets).toHaveLength(6);
      expect(rights?.bullets?.join("\n")).toContain("ico.org.uk");
    });

    it("should tell people to email to use their rights, export and delete in the app, and keep email as the fallback", () => {
      const how = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "How to use your rights",
      );
      expect(how?.paragraphs).toEqual([
        "Email hello@sojisoft.com and say what you need.",
        "You export your information in the app, from More, under Export my data. You delete your account in the app too: from More, under Account, choose Delete account. Deleting is immediate and permanent, and the screen offers Export my data first. A few copies held by the services Ki-Lo uses can last longer, usually by up to 30 days, as set out under How long it is kept. If you cannot use the app, or you use the web app, email hello@sojisoft.com and ask for your account to be deleted.",
      ]);
    });

    it("should say the estimates are not medical advice", () => {
      expect(text).toContain("not medical advice");
      expect(text).toContain("Speak to a doctor");
    });

    it("should say which cookies the web app sets", () => {
      const cookies = PRIVACY_POLICY.sections.find((section) => section.heading === "Cookies");
      expect(cookies?.paragraphs.join(" ")).toContain("keep you signed in");
      expect(cookies?.paragraphs.join(" ")).toContain("light or dark");
    });

    it("should say a changed policy is dated, and that a change that matters has to be accepted again", () => {
      const changes = PRIVACY_POLICY.sections.find(
        (section) => section.heading === "Changes to this policy",
      );
      expect(changes?.paragraphs).toEqual([
        "If this policy changes in a way that matters to you, the new version is dated and you will be asked to accept it again. A change that only adds to what you can do, or makes the wording clearer without changing what it means, is dated without asking.",
      ]);
    });
  });

  describe("the Terms", () => {
    const text = allTextOf(TERMS);

    it("should be titled Terms of Use", () => {
      expect(TERMS.title).toBe("Terms of Use");
    });

    it("should say Ki-Lo is an app for tracking food, weight and training", () => {
      const about = TERMS.sections.find((section) => section.heading === "About these terms");
      expect(about?.paragraphs).toEqual([
        "These terms cover your use of Ki-Lo, an app for tracking your food, your weight and your training. By using Ki-Lo, you agree to them.",
      ]);
    });

    it("should say Ki-Lo is for personal use, provided as it is with no warranty", () => {
      expect(text).toContain("personal use");
      expect(text).toContain("as it is, with no warranty");
    });

    it("should say the estimates are not medical advice", () => {
      expect(text).toContain("not medical advice");
    });

    it("should make the person responsible for their account", () => {
      expect(text).toContain("You are responsible for your account");
    });

    it("should say the account can be deleted at any time, in the app or by email", () => {
      const ending = TERMS.sections.find((section) => section.heading === "Ending your account");
      expect(ending?.paragraphs).toEqual([
        "You can delete your account at any time.",
        "You delete it in the Ki-Lo app: from More, under Account, choose Delete account. Deleting is immediate and permanent, and the screen offers to export your information first. If you cannot use the app, or you use the web app, email hello@sojisoft.com and ask for your account to be deleted. What happens to your information is in the Privacy Policy.",
      ]);
    });

    it("should say the service may change or stop, and that a change that matters has to be accepted again", () => {
      const changes = TERMS.sections.find(
        (section) => section.heading === "Changes to Ki-Lo and these terms",
      );
      expect(changes?.paragraphs).toEqual([
        "Sojisoft Limited may change or stop Ki-Lo. It may also change these terms. If it changes them in a way that matters to you, the new version is dated and you will be asked to accept it again. A change that only adds to what you can do, or makes the wording clearer without changing what it means, is dated without asking.",
      ]);
    });

    it("should be governed by the law of England and Wales", () => {
      expect(text).toContain("governed by the law of England and Wales");
    });
  });
});
