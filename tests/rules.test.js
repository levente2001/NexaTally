// Firebase Realtime Database rules tests (emulator).
//
// These tests are NOT part of the CRA test run. They need dev tooling that is
// intentionally not in the app's dependencies (to avoid churning the old
// lockfile): firebase-tools, @firebase/rules-unit-testing and firebase (v10+),
// plus a Java runtime for the database emulator.
//
// Run from the repo root, with those tools available (e.g. installed in a
// sibling folder and on PATH / NODE_PATH):
//
//   export NODE_PATH=<tooling>/node_modules
//   export NEXATALLY_RULES_TOOLING=<tooling>
//   firebase emulators:exec --only database --project demo-nexatally \
//     "node --test tests/rules.test.js"
//
// The emulator host/port are picked up from FIREBASE_DATABASE_EMULATOR_HOST,
// which `emulators:exec` sets automatically. If your environment routes
// localhost through a proxy (http_proxy etc.), unset those variables for the
// test process or the SDK connection to the emulator will hang.

const { test, before, after } = require("node:test");
const fs = require("fs");
const path = require("path");
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require("@firebase/rules-unit-testing");
// The app pins firebase v7, which has no modular "firebase/database" API and
// shadows NODE_PATH. If the resolved module lacks `ref`, load the modern SDK
// from the tooling folder named by NEXATALLY_RULES_TOOLING.
const fbDatabase = (() => {
  try {
    const mod = require("firebase/database");
    if (typeof mod.ref === "function") return mod;
  } catch (e) { /* fall through */ }
  const tooling = process.env.NEXATALLY_RULES_TOOLING;
  if (!tooling) {
    throw new Error(
      "Modern firebase SDK not found. Install firebase-tools, " +
      "@firebase/rules-unit-testing and firebase in a tooling folder and set " +
      "NODE_PATH and NEXATALLY_RULES_TOOLING to it (see header comment)."
    );
  }
  return require(path.join(tooling, "node_modules", "firebase", "database"));
})();
const { ref, get, set, update, push, remove } = fbDatabase;

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

let env;
const ctx = {};
const db = (name) => ctx[name].database();

function member(role, email) {
  return { role, email, status: "active", joinedAt: NOW };
}
function invite(email, role, status, expiresAt) {
  return {
    companyId: "co1",
    email,
    role,
    status,
    createdBy: "owner",
    createdAt: NOW,
    expiresAt,
  };
}

before(async () => {
  const rules = fs.readFileSync(
    path.join(__dirname, "..", "database.rules.json"),
    "utf8"
  );
  const hostPort = (process.env.FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1:9000").split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-nexatally",
    database: { rules, host: hostPort[0], port: Number(hostPort[1]) },
  });

  const users = {
    owner: "owner@example.com",
    admin: "admin@example.com",
    admin2: "admin2@example.com",
    staff: "staff@example.com",
    memberA: "membera@example.com",
    memberB: "memberb@example.com",
    memberC: "memberc@example.com",
    outsider: "outsider@example.com",
    invitee: "invitee@example.com",
    wrong: "wrong@example.com",
    newowner: "newowner@example.com",
  };
  for (const [uid, email] of Object.entries(users)) {
    ctx[uid] = env.authenticatedContext(uid, { email });
  }
  ctx.anon = env.unauthenticatedContext();

  await env.withSecurityRulesDisabled(async (adminCtx) => {
    const adb = adminCtx.database();
    await set(ref(adb), {
      companies: {
        co1: { name: "Teszt Bár", ownerUid: "owner", plan: "free", createdAt: NOW },
        co2: { name: "Másik Bár", ownerUid: "outsider", plan: "free", createdAt: NOW },
      },
      companyMembers: {
        co1: {
          owner: member("owner", users.owner),
          admin: member("admin", users.admin),
          admin2: member("admin", users.admin2),
          staff: member("staff", users.staff),
          memberA: member("staff", users.memberA),
          memberB: member("staff", users.memberB),
          memberC: member("staff", users.memberC),
        },
        co2: { outsider: member("owner", users.outsider) },
      },
      userCompanies: {
        owner: { co1: { role: "owner", joinedAt: NOW } },
        admin: { co1: { role: "admin", joinedAt: NOW } },
        staff: { co1: { role: "staff", joinedAt: NOW } },
        outsider: { co2: { role: "owner", joinedAt: NOW } },
      },
      invites: {
        invStaff: invite(users.invitee, "staff", "pending", NOW + 7 * DAY),
        invExpired: invite(users.invitee, "staff", "pending", NOW - DAY),
        invRevoked: invite(users.invitee, "staff", "revoked", NOW + 7 * DAY),
      },
      companyInvites: { co1: { invStaff: true, invExpired: true, invRevoked: true } },
      companyData: {
        co1: {
          items: { g1: { user: "Vendég" }, gPay: { user: "Fizető" } },
          tetelek: {
            l1: { vendeg: "Vendég", tetel: "Sör", szamlalo: 1, ar: 1000 },
            lPay: { vendeg: "Fizető", tetel: "Sör", szamlalo: 2, ar: 1000 },
          },
          sale: { p1: { nev: "Sör", ar: 1000 } },
          categories: { c1: { nev: "Ital" } },
          products: { pr1: { nev: "Sör" } },
          warehouse: { Sor: { name: "Sor", quantity: 10 } },
          rev: { r1: { vegosszeg: 5000 }, rDel: { vegosszeg: 100 } },
        },
        co2: { items: { g9: { user: "Idegen" } } },
      },
      subscriptions: { co1: { plan: "pro", status: "active" } },
      // Legacy per-user roots (migration source).
      items: { owner: { old1: { user: "Régi vendég" } } },
      sale: { owner: { oldp: { nev: "Régi termék" } } },
    });
  });
});

after(async () => {
  if (env) await env.cleanup();
});

// --- Unauthenticated -------------------------------------------------------

test("unauthenticated read and write are denied", async () => {
  await assertFails(get(ref(db("anon"), "companyData/co1/items")));
  await assertFails(set(ref(db("anon"), "companyData/co1/items/x"), { user: "X" }));
  await assertFails(get(ref(db("anon"), "companies/co1")));
});

// --- Owner bootstrap -------------------------------------------------------

test("owner bootstrap: create company, then membership + index", async () => {
  const d = db("newowner");
  await assertSucceeds(
    set(ref(d, "companies/coNew"), {
      name: "Új Food Truck",
      ownerUid: "newowner",
      plan: "free",
      createdAt: NOW,
    })
  );
  await assertSucceeds(
    update(ref(d), {
      "companyMembers/coNew/newowner": member("owner", "newowner@example.com"),
      "userCompanies/newowner/coNew": { role: "owner", joinedAt: NOW },
    })
  );
});

test("cannot create a company owned by someone else or on a paid plan", async () => {
  const d = db("outsider");
  await assertFails(
    set(ref(d, "companies/coBad1"), {
      name: "Rossz", ownerUid: "owner", plan: "free", createdAt: NOW,
    })
  );
  await assertFails(
    set(ref(d, "companies/coBad2"), {
      name: "Rossz", ownerUid: "outsider", plan: "pro", createdAt: NOW,
    })
  );
});

test("cannot claim owner membership in someone else's company", async () => {
  await assertFails(
    set(ref(db("outsider"), "companyMembers/co1/outsider"),
      member("owner", "outsider@example.com"))
  );
});

// --- Cross-company isolation ----------------------------------------------

test("non-member cannot read or write another company's data", async () => {
  const d = db("outsider");
  await assertFails(get(ref(d, "companyData/co1/items")));
  await assertFails(set(ref(d, "companyData/co1/items/hack"), { user: "Hack" }));
  await assertFails(get(ref(d, "companies/co1")));
  await assertFails(get(ref(d, "companyMembers/co1")));
});

test("member of one company cannot access a second company", async () => {
  await assertFails(get(ref(db("staff"), "companyData/co2/items")));
  await assertFails(set(ref(db("staff"), "companyData/co2/items/hack"), { user: "Hack" }));
});

// --- Invites ---------------------------------------------------------------

function newInvite(email, role, createdBy) {
  return {
    companyId: "co1", email, role, status: "pending",
    createdBy, createdAt: NOW, expiresAt: NOW + 7 * DAY,
  };
}

test("owner and admin can create invites; staff cannot", async () => {
  await assertSucceeds(update(ref(db("owner")), {
    "invites/invByOwner": newInvite("a@example.com", "staff", "owner"),
    "companyInvites/co1/invByOwner": true,
  }));
  await assertSucceeds(update(ref(db("admin")), {
    "invites/invByAdmin": newInvite("b@example.com", "admin", "admin"),
    "companyInvites/co1/invByAdmin": true,
  }));
  await assertFails(update(ref(db("staff")), {
    "invites/invByStaff": newInvite("c@example.com", "staff", "staff"),
    "companyInvites/co1/invByStaff": true,
  }));
});

test("invite is readable only by matching email or company managers", async () => {
  await assertSucceeds(get(ref(db("invitee"), "invites/invStaff")));
  await assertSucceeds(get(ref(db("owner"), "invites/invStaff")));
  await assertFails(get(ref(db("wrong"), "invites/invStaff")));
  await assertFails(get(ref(db("staff"), "invites/invStaff")));
  await assertFails(get(ref(db("anon"), "invites/invStaff")));
});

test("wrong email cannot accept an invite", async () => {
  await assertFails(update(ref(db("wrong")), {
    "companyMembers/co1/wrong": {
      ...member("staff", "wrong@example.com"), inviteId: "invStaff",
    },
    "userCompanies/wrong/co1": { role: "staff", joinedAt: NOW, inviteId: "invStaff" },
  }));
});

test("expired and revoked invites cannot be accepted", async () => {
  for (const inviteId of ["invExpired", "invRevoked"]) {
    await assertFails(update(ref(db("invitee")), {
      "companyMembers/co1/invitee": {
        ...member("staff", "invitee@example.com"), inviteId,
      },
      "userCompanies/invitee/co1": { role: "staff", joinedAt: NOW, inviteId },
    }));
  }
});

test("matching email can accept invite, then mark it accepted", async () => {
  const d = db("invitee");
  await assertSucceeds(update(ref(d), {
    "companyMembers/co1/invitee": {
      ...member("staff", "invitee@example.com"), inviteId: "invStaff",
    },
    "userCompanies/invitee/co1": { role: "staff", joinedAt: NOW, inviteId: "invStaff" },
  }));
  await assertSucceeds(
    update(ref(d, "invites/invStaff"), {
      status: "accepted", acceptedBy: "invitee", acceptedAt: NOW,
    })
  );
  // The now-staff invitee can work with guests.
  await assertSucceeds(push(ref(d, "companyData/co1/items"), { user: "Új vendég" }));
});

test("accepted invite cannot be reused to escalate role", async () => {
  // invitee is already a member; re-accepting as admin must fail.
  await assertFails(
    set(ref(db("invitee"), "companyMembers/co1/invitee"), {
      ...member("admin", "invitee@example.com"), inviteId: "invStaff",
    })
  );
});

// --- Staff capabilities ----------------------------------------------------

test("staff can manage guests and order lines", async () => {
  const d = db("staff");
  await assertSucceeds(push(ref(d, "companyData/co1/items"), { user: "Staff vendég" }));
  const line = await assertSucceeds(
    push(ref(d, "companyData/co1/tetelek"),
      { vendeg: "Staff vendég", tetel: "Sör", szamlalo: 1, ar: 1000 })
  );
  await assertSucceeds(update(ref(d, "companyData/co1/tetelek/" + line.key), { szamlalo: 2 }));
  await assertSucceeds(remove(ref(d, "companyData/co1/tetelek/" + line.key)));
});

test("staff can adjust warehouse quantity but not warehouse structure", async () => {
  const d = db("staff");
  await assertSucceeds(set(ref(d, "companyData/co1/warehouse/Sor/quantity"), 9));
  await assertFails(set(ref(d, "companyData/co1/warehouse/Sor/quantity"), -1));
  await assertFails(set(ref(d, "companyData/co1/warehouse/Uj"), { name: "Uj", quantity: 1 }));
  await assertFails(remove(ref(d, "companyData/co1/warehouse/Sor")));
});

test("staff cannot manage catalog or categories", async () => {
  const d = db("staff");
  await assertFails(set(ref(d, "companyData/co1/sale/pHack"), { nev: "Hack" }));
  await assertFails(update(ref(d, "companyData/co1/sale/p1"), { ar: 1 }));
  await assertFails(set(ref(d, "companyData/co1/categories/cHack"), { nev: "Hack" }));
  await assertFails(set(ref(d, "companyData/co1/products/prHack"), { nev: "Hack" }));
  // ...but can read them.
  await assertSucceeds(get(ref(d, "companyData/co1/sale")));
});

test("staff can create revenue entries but not read, modify or delete them", async () => {
  const d = db("staff");
  await assertSucceeds(push(ref(d, "companyData/co1/rev"), { vegosszeg: 2000 }));
  await assertFails(get(ref(d, "companyData/co1/rev")));
  await assertFails(update(ref(d, "companyData/co1/rev/r1"), { vegosszeg: 1 }));
  await assertFails(remove(ref(d, "companyData/co1/rev/r1")));
});

test("staff payment: atomic multi-location update succeeds", async () => {
  await assertSucceeds(update(ref(db("staff")), {
    "companyData/co1/rev/rPay": { vegosszeg: 2000, createdAt: NOW, createdBy: "staff" },
    "companyData/co1/items/gPay": null,
    "companyData/co1/tetelek/lPay": null,
  }));
});

// --- Admin capabilities ----------------------------------------------------

test("admin can manage catalog, categories, warehouse and revenue", async () => {
  const d = db("admin");
  await assertSucceeds(set(ref(d, "companyData/co1/sale/pAdmin"), { nev: "Bor", ar: 1500 }));
  await assertSucceeds(set(ref(d, "companyData/co1/categories/cAdmin"), { nev: "Borok" }));
  await assertSucceeds(set(ref(d, "companyData/co1/warehouse/Bor"), { name: "Bor", quantity: 5 }));
  await assertSucceeds(get(ref(d, "companyData/co1/rev")));
  await assertSucceeds(update(ref(d, "companyData/co1/rev/r1"), { vegosszeg: 5500 }));
  await assertSucceeds(remove(ref(d, "companyData/co1/rev/rDel")));
});

// --- Member management limits ----------------------------------------------

test("owner can change a member's role; staff and admin cannot change roles", async () => {
  await assertSucceeds(update(ref(db("owner")), {
    "companyMembers/co1/memberA/role": "admin",
    "userCompanies/memberA/co1/role": "admin",
  }));
  await assertFails(update(ref(db("staff")), {
    "companyMembers/co1/memberB/role": "admin",
  }));
  await assertFails(update(ref(db("admin")), {
    "companyMembers/co1/memberB/role": "admin",
  }));
});

test("owner role cannot be changed or removed by anyone", async () => {
  await assertFails(update(ref(db("owner")), {
    "companyMembers/co1/owner/role": "staff",
  }));
  await assertFails(remove(ref(db("owner"), "companyMembers/co1/owner")));
  await assertFails(remove(ref(db("admin"), "companyMembers/co1/owner")));
});

test("member removal limits: owner removes anyone non-owner, admin only staff, staff nobody", async () => {
  await assertFails(update(ref(db("staff")), {
    "companyMembers/co1/memberB": null,
    "userCompanies/memberB/co1": null,
  }));
  await assertFails(update(ref(db("admin")), {
    "companyMembers/co1/admin2": null,
    "userCompanies/admin2/co1": null,
  }));
  await assertSucceeds(update(ref(db("admin")), {
    "companyMembers/co1/memberB": null,
    "userCompanies/memberB/co1": null,
  }));
  await assertSucceeds(update(ref(db("owner")), {
    "companyMembers/co1/memberC": null,
    "userCompanies/memberC/co1": null,
  }));
});

// --- Legacy roots & subscriptions ------------------------------------------

test("legacy per-user roots are accessible only by the matching UID", async () => {
  await assertSucceeds(get(ref(db("owner"), "items/owner")));
  await assertSucceeds(set(ref(db("owner"), "items/owner/new"), { user: "X" }));
  await assertFails(get(ref(db("staff"), "items/owner")));
  await assertFails(set(ref(db("staff"), "sale/owner/hack"), { nev: "Hack" }));
  await assertFails(get(ref(db("anon"), "items/owner")));
});

test("subscriptions are manager-readable and client-write-denied", async () => {
  await assertSucceeds(get(ref(db("owner"), "subscriptions/co1")));
  await assertSucceeds(get(ref(db("admin"), "subscriptions/co1")));
  await assertFails(get(ref(db("staff"), "subscriptions/co1")));
  await assertFails(set(ref(db("owner"), "subscriptions/co1"), { plan: "business" }));
  await assertFails(update(ref(db("owner"), "subscriptions/co1"), { plan: "business" }));
});

test("owner migration copy into empty company sections succeeds; staff copy fails", async () => {
  // coNew was bootstrapped by newowner above and has no data yet.
  await assertSucceeds(update(ref(db("newowner")), {
    "companyData/coNew/items": { old1: { user: "Régi vendég" } },
    "companyData/coNew/sale": { oldp: { nev: "Régi termék" } },
    "companyData/coNew/rev": { oldr: { vegosszeg: 1234 } },
  }));
  // Staff cannot write manager-only sections, so a staff migration fails whole.
  await assertFails(update(ref(db("staff")), {
    "companyData/co1/sale": { hack: { nev: "Hack" } },
  }));
});

test("company plan cannot be changed from the client", async () => {
  await assertFails(update(ref(db("owner"), "companies/co1"), { plan: "business" }));
  await assertSucceeds(update(ref(db("owner"), "companies/co1"), { name: "Teszt Bár Új" }));
  await assertFails(update(ref(db("staff"), "companies/co1"), { name: "Staff Bár" }));
});
