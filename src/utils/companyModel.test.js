import {
  buildMigrationUpdates,
  canManageCatalog,
  canManageMember,
  companyDataPath,
  inviteProblem,
  normalizeEmail,
  validateCompanyName,
} from "./companyModel";

test("company data paths are company-scoped", () => {
  expect(companyDataPath("c1", "sale")).toBe("companyData/c1/sale");
  expect(companyDataPath("c1", "warehouse", "Tej/quantity")).toBe(
    "companyData/c1/warehouse/Tej/quantity"
  );
  expect(() => companyDataPath("c1", "users")).toThrow();
  expect(() => companyDataPath("", "sale")).toThrow();
});

test("role permissions distinguish owner, admin and staff", () => {
  expect(canManageCatalog("owner")).toBe(true);
  expect(canManageCatalog("admin")).toBe(true);
  expect(canManageCatalog("staff")).toBe(false);
  expect(canManageMember("owner", "admin")).toBe(true);
  expect(canManageMember("owner", "owner")).toBe(false);
  expect(canManageMember("admin", "staff")).toBe(true);
  expect(canManageMember("admin", "admin")).toBe(false);
  expect(canManageMember("staff", "staff")).toBe(false);
});

test("invite acceptance is bound to email, status and expiry", () => {
  const invite = {
    email: "Dolgozo@Ceg.hu",
    role: "staff",
    status: "pending",
    expiresAt: 2000,
  };
  expect(normalizeEmail(" Dolgozo@Ceg.hu ")).toBe("dolgozo@ceg.hu");
  expect(inviteProblem(invite, "dolgozo@ceg.hu", 1000)).toBe("");
  expect(inviteProblem(invite, "mas@ceg.hu", 1000)).toMatch(/másik e-mail/);
  expect(inviteProblem(invite, "dolgozo@ceg.hu", 2000)).toMatch(/lejárt/);
  expect(
    inviteProblem({ ...invite, status: "accepted" }, "dolgozo@ceg.hu", 1000)
  ).toMatch(/már nem használható/);
});

test("migration copies only into empty company sections and never deletes source", () => {
  const legacy = {
    sale: { p1: { nev: "Kávé" } },
    warehouse: { Tej: { name: "Tej", quantity: 5 } },
    items: {},
  };
  const target = { sale: { existing: { nev: "Meglévő" } } };
  const result = buildMigrationUpdates(legacy, target, "c1");
  expect(result.updates).toEqual({
    "companyData/c1/warehouse": legacy.warehouse,
  });
  expect(result.copied).toEqual({ warehouse: 1 });
  expect(result.skipped).toEqual(["sale"]);
  expect(Object.values(result.updates)).not.toContain(null);
});

test("company name validation", () => {
  expect(validateCompanyName(" A ")).toMatch(/legalább 2/);
  expect(validateCompanyName("Food Truck Kft.")).toBe("");
});
