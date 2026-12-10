import Firebase from "firebase";
import { initialize } from "./firebase";
import {
  BUSINESS_SECTIONS,
  buildMigrationUpdates,
  inviteProblem,
  normalizeEmail,
  validateCompanyName,
} from "./companyModel";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function db() {
  initialize();
  return Firebase.database();
}

function valueOf(snapshot) {
  return snapshot && snapshot.exists() ? snapshot.val() : null;
}

export async function resolveUserCompany(user) {
  if (!user) return null;
  const database = db();
  const index = valueOf(await database.ref("userCompanies/" + user.uid).once("value")) || {};
  const entries = Object.entries(index)
    .map(([companyId, membership]) => ({
      companyId,
      role: typeof membership === "string" ? membership : membership && membership.role,
      joinedAt: (membership && membership.joinedAt) || 0,
    }))
    .filter(entry => entry.role)
    .sort((a, b) => a.joinedAt - b.joinedAt || a.companyId.localeCompare(b.companyId));

  let selectedId = null;
  try {
    selectedId = window.localStorage.getItem("nexatally.companyId");
  } catch (e) {
    selectedId = null;
  }
  const ordered = entries.slice().sort((a, b) => {
    if (a.companyId === selectedId) return -1;
    if (b.companyId === selectedId) return 1;
    return 0;
  });

  for (const entry of ordered) {
    const [companySnap, memberSnap] = await Promise.all([
      database.ref("companies/" + entry.companyId).once("value"),
      database.ref("companyMembers/" + entry.companyId + "/" + user.uid).once("value"),
    ]);
    const company = valueOf(companySnap);
    const member = valueOf(memberSnap);
    if (company && member && member.status !== "removed") {
      return {
        companyId: entry.companyId,
        company,
        // The membership record is authoritative; the userCompanies entry is
        // only an index and could briefly lag behind a role change.
        role: member.role,
        member,
        companies: entries,
      };
    }
  }
  return null;
}

export async function createCompany(user, name) {
  if (!user) throw new Error("Jelentkezz be a cég létrehozásához!");
  const normalizedName = String(name || "").trim();
  const error = validateCompanyName(normalizedName);
  if (error) throw new Error(error);

  const database = db();
  const companyRef = database.ref("companies").push();
  const companyId = companyRef.key;
  const now = Date.now();
  const email = normalizeEmail(user.email);

  // Sequential writes are deliberate: Realtime Database rules evaluate a
  // multi-location update against the pre-update root for cross-path checks,
  // so the company must exist before the owner membership can reference it.
  await companyRef.set({
    name: normalizedName,
    ownerUid: user.uid,
    plan: "free",
    createdAt: now,
  });

  const updates = {};
  updates["companyMembers/" + companyId + "/" + user.uid] = {
    role: "owner",
    email,
    status: "active",
    joinedAt: now,
  };
  updates["userCompanies/" + user.uid + "/" + companyId] = {
    role: "owner",
    joinedAt: now,
  };
  await database.ref().update(updates);

  try {
    window.localStorage.setItem("nexatally.companyId", companyId);
  } catch (e) {}
  return companyId;
}

export async function getInvite(inviteId) {
  if (!inviteId) return null;
  return valueOf(await db().ref("invites/" + inviteId).once("value"));
}

export async function createInvite(companyId, actor, email, role) {
  const normalizedEmail = normalizeEmail(email);
  if (!companyId || !actor) throw new Error("Hiányzó cég vagy felhasználó.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Adj meg érvényes e-mail címet!");
  }
  if (role !== "admin" && role !== "staff") {
    throw new Error("Csak admin vagy dolgozó szerepkörre lehet meghívni.");
  }

  const database = db();
  const inviteRef = database.ref("invites").push();
  const inviteId = inviteRef.key;
  const now = Date.now();
  const updates = {};
  updates["invites/" + inviteId] = {
    companyId,
    email: normalizedEmail,
    role,
    status: "pending",
    createdBy: actor.uid,
    createdAt: now,
    expiresAt: now + INVITE_TTL_MS,
  };
  updates["companyInvites/" + companyId + "/" + inviteId] = true;
  await database.ref().update(updates);
  return inviteId;
}

export function inviteLink(inviteId) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return origin + "/invite/" + inviteId;
}

export async function acceptInvite(user, inviteId) {
  if (!user) throw new Error("Jelentkezz be a meghívó elfogadásához!");
  const database = db();
  const invite = await getInvite(inviteId);
  const problem = inviteProblem(invite, user.email, Date.now());
  if (problem) throw new Error(problem);

  const now = Date.now();
  const updates = {};
  updates["companyMembers/" + invite.companyId + "/" + user.uid] = {
    role: invite.role,
    email: normalizeEmail(user.email),
    status: "active",
    joinedAt: now,
    inviteId,
  };
  updates["userCompanies/" + user.uid + "/" + invite.companyId] = {
    role: invite.role,
    joinedAt: now,
    inviteId,
  };
  // Membership first: the rules validate it against the still-pending invite.
  await database.ref().update(updates);

  // Then close the invite. If this second write fails, the membership is
  // already valid; the invite merely remains pending until it expires or a
  // manager revokes it, and it cannot grant a different account access
  // because acceptance is bound to the invited e-mail address.
  await database.ref("invites/" + inviteId).update({
    status: "accepted",
    acceptedBy: user.uid,
    acceptedAt: now,
  });

  try {
    window.localStorage.setItem("nexatally.companyId", invite.companyId);
  } catch (e) {}
  return invite.companyId;
}

export async function listMembers(companyId) {
  const members = valueOf(await db().ref("companyMembers/" + companyId).once("value")) || {};
  return Object.entries(members)
    .map(([uid, member]) => Object.assign({ uid }, member))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}

export async function listInvites(companyId) {
  const database = db();
  const index = valueOf(await database.ref("companyInvites/" + companyId).once("value")) || {};
  const invites = await Promise.all(
    Object.keys(index).map(async inviteId => {
      const invite = await getInvite(inviteId);
      return invite ? Object.assign({ id: inviteId }, invite) : null;
    })
  );
  return invites
    .filter(Boolean)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function revokeInvite(inviteId) {
  await db().ref("invites/" + inviteId).update({
    status: "revoked",
    revokedAt: Date.now(),
  });
}

export async function removeMember(companyId, uid) {
  const updates = {};
  updates["companyMembers/" + companyId + "/" + uid] = null;
  updates["userCompanies/" + uid + "/" + companyId] = null;
  await db().ref().update(updates);
}

export async function changeMemberRole(companyId, uid, role) {
  if (role !== "admin" && role !== "staff") {
    throw new Error("Csak admin vagy dolgozó szerepkör adható.");
  }
  const updates = {};
  updates["companyMembers/" + companyId + "/" + uid + "/role"] = role;
  updates["userCompanies/" + uid + "/" + companyId + "/role"] = role;
  await db().ref().update(updates);
}

/**
 * Explicit, owner-triggered, non-destructive copy of legacy per-user data.
 * Source roots are left untouched; non-empty company sections are skipped.
 */
export async function migrateLegacyData(user, companyId) {
  if (!user || !companyId) throw new Error("Hiányzó felhasználó vagy cég.");
  const database = db();
  const legacyData = {};
  await Promise.all(
    BUSINESS_SECTIONS.map(async section => {
      legacyData[section] = valueOf(
        await database.ref(section + "/" + user.uid).once("value")
      );
    })
  );
  // Read target sections individually: the rules grant reads per section,
  // not on the whole companyData/{companyId} node (that would also expose
  // revenue to staff).
  const targetData = {};
  await Promise.all(
    BUSINESS_SECTIONS.map(async section => {
      targetData[section] = valueOf(
        await database
          .ref("companyData/" + companyId + "/" + section)
          .once("value")
      );
    })
  );
  const result = buildMigrationUpdates(legacyData, targetData, companyId);
  if (Object.keys(result.updates).length) {
    await database.ref().update(result.updates);
  }
  return result;
}
