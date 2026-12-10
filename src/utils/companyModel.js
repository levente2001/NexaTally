// Pure helpers for the company model. Keeping these free of Firebase imports
// makes the security-sensitive path/role logic straightforward to unit test.

export const BUSINESS_SECTIONS = [
  "items",
  "tetelek",
  "sale",
  "warehouse",
  "categories",
  "rev",
  "products",
];

export const ROLES = ["owner", "admin", "staff"];

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function validateCompanyName(name) {
  const normalized = String(name || "").trim();
  if (normalized.length < 2) return "Adj meg egy legalább 2 karakteres cégnevet!";
  if (normalized.length > 120) return "A cégnév legfeljebb 120 karakter lehet!";
  return "";
}

export function isManagerRole(role) {
  return role === "owner" || role === "admin";
}

export function canManageCatalog(role) {
  return isManagerRole(role);
}

export function canManageMember(actorRole, targetRole) {
  if (actorRole === "owner") return targetRole !== "owner";
  if (actorRole === "admin") return targetRole === "staff";
  return false;
}

export function companyDataPath(companyId, section, suffix) {
  if (!companyId) throw new Error("Hiányzik a cégazonosító.");
  if (BUSINESS_SECTIONS.indexOf(section) === -1) {
    throw new Error("Ismeretlen üzleti adatszekció: " + section);
  }
  const base = "companyData/" + companyId + "/" + section;
  return suffix ? base + "/" + suffix : base;
}

export function inviteProblem(invite, email, now) {
  if (!invite) return "A meghívó nem található.";
  if (invite.status !== "pending") return "Ez a meghívó már nem használható.";
  if (normalizeEmail(invite.email) !== normalizeEmail(email)) {
    return "Ez a meghívó másik e-mail címre szól.";
  }
  if (!invite.expiresAt || Number(invite.expiresAt) <= (now || Date.now())) {
    return "Ez a meghívó lejárt.";
  }
  if (invite.role !== "admin" && invite.role !== "staff") {
    return "Érvénytelen meghívói szerepkör.";
  }
  return "";
}

function sectionCount(value) {
  if (!value || typeof value !== "object") return 0;
  return Object.keys(value).length;
}

/**
 * Build a non-destructive copy from the legacy per-user roots into a company.
 * A section is copied only when the target section is still empty, so running
 * migration twice (or after new company data exists) cannot overwrite data.
 */
export function buildMigrationUpdates(legacyData, targetData, companyId) {
  const updates = {};
  const copied = {};
  const skipped = [];

  BUSINESS_SECTIONS.forEach(section => {
    const legacy = legacyData && legacyData[section];
    const target = targetData && targetData[section];
    if (!legacy || sectionCount(legacy) === 0) return;
    if (target && sectionCount(target) > 0) {
      skipped.push(section);
      return;
    }
    updates[companyDataPath(companyId, section)] = legacy;
    copied[section] = sectionCount(legacy);
  });

  return { updates, copied, skipped };
}
