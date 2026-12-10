import React from "react";
import { Link } from "react-router-dom";
import { withAuth } from "../components/auth";
import { withCompany } from "../components/company";
import {
  changeMemberRole,
  createInvite,
  inviteLink,
  listInvites,
  listMembers,
  migrateLegacyData,
  removeMember,
  revokeInvite,
} from "../utils/company";
import { canManageMember, isManagerRole } from "../utils/companyModel";
import "../styles/admin.css";

const ROLE_LABELS = { owner: "tulajdonos", admin: "admin", staff: "dolgozó" };

class Admin extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      members: [],
      invites: [],
      inviteEmail: "",
      inviteRole: "staff",
      createdInviteLink: "",
      busy: false,
      error: "",
      message: "",
    };
  }

  componentDidMount() {
    this.refresh();
  }

  refresh = async () => {
    const { companyId, companyRole } = this.props;
    try {
      const members = await listMembers(companyId);
      const invites = isManagerRole(companyRole) ? await listInvites(companyId) : [];
      this.setState({ members, invites });
    } catch (e) {
      this.setState({ error: e.message || "Nem sikerült betölteni a beállításokat." });
    }
  };

  run = async (action, successMessage) => {
    this.setState({ busy: true, error: "", message: "" });
    try {
      const result = await action();
      this.setState({ busy: false, message: successMessage || "" });
      await this.refresh();
      return result;
    } catch (e) {
      this.setState({ busy: false, error: e.message || "A művelet nem sikerült." });
      return null;
    }
  };

  handleInvite = async event => {
    event.preventDefault();
    const inviteId = await this.run(
      () =>
        createInvite(
          this.props.companyId,
          this.props.user,
          this.state.inviteEmail,
          this.state.inviteRole
        ),
      "Meghívó elkészült. Másold át a linket a dolgozónak; e-mailt a rendszer még nem küld."
    );
    if (inviteId) {
      this.setState({ createdInviteLink: inviteLink(inviteId), inviteEmail: "" });
    }
  };

  handleMigrate = async () => {
    const confirmed = window.confirm(
      "Átmásoljam a korábbi, felhasználói fiókodhoz tartozó adatokat ebbe a cégbe? " +
        "A forrásadatok megmaradnak, és a már nem üres cégszekciókat nem írom felül."
    );
    if (!confirmed) return;
    const result = await this.run(() =>
      migrateLegacyData(this.props.user, this.props.companyId)
    );
    if (result) {
      const copied = Object.entries(result.copied)
        .map(([section, count]) => section + ": " + count)
        .join(", ");
      this.setState({
        message:
          (copied ? "Átmásolva: " + copied + ". " : "Nem volt átmásolható adat. ") +
          (result.skipped.length
            ? "Kihagyva, mert a cégszekció nem üres: " + result.skipped.join(", ") + "."
            : ""),
      });
    }
  };

  renderManagement() {
    const { company, companyRole, user } = this.props;
    const isManager = isManagerRole(companyRole);
    return (
      <section style={{ maxWidth: 760, margin: "24px auto", padding: "0 16px", fontFamily: "sans-serif" }}>
        <h2>{company && company.name}</h2>
        <p>
          Csomag: {(company && company.plan) || "free"} · Szerepköröd:{" "}
          {ROLE_LABELS[companyRole] || companyRole}
        </p>
        {this.state.error && <p className="error">{this.state.error}</p>}
        {this.state.message && <p>{this.state.message}</p>}

        <h3>Dolgozók</h3>
        <ul>
          {this.state.members.map(member => (
            <li key={member.uid} style={{ marginBottom: 8 }}>
              {member.email || member.uid} — {ROLE_LABELS[member.role] || member.role}
              {companyRole === "owner" && member.role !== "owner" && (
                <>
                  {" "}
                  <button
                    type="button"
                    disabled={this.state.busy}
                    onClick={() =>
                      this.run(
                        () =>
                          changeMemberRole(
                            this.props.companyId,
                            member.uid,
                            member.role === "admin" ? "staff" : "admin"
                          ),
                        "Szerepkör frissítve."
                      )
                    }
                  >
                    {member.role === "admin" ? "Dolgozóvá teszem" : "Adminná teszem"}
                  </button>
                </>
              )}
              {member.uid !== user.uid && canManageMember(companyRole, member.role) && (
                <>
                  {" "}
                  <button
                    type="button"
                    disabled={this.state.busy}
                    onClick={() => {
                      if (window.confirm("Eltávolítod ezt a dolgozót a cégből?")) {
                        this.run(
                          () => removeMember(this.props.companyId, member.uid),
                          "Dolgozó eltávolítva."
                        );
                      }
                    }}
                  >
                    Eltávolítás
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>

        {isManager && (
          <>
            <h3>Dolgozó meghívása e-mail címmel</h3>
            <p>
              Ebben a fázisban nem küldünk e-mailt: a rendszer meghívólinket készít,
              amelyet te másolsz át a dolgozónak. A meghívó 7 napig érvényes, és csak
              a megadott e-mail címmel bejelentkezve fogadható el.
            </p>
            <form onSubmit={this.handleInvite}>
              <input
                type="email"
                placeholder="dolgozo@ceg.hu"
                value={this.state.inviteEmail}
                onChange={e => this.setState({ inviteEmail: e.target.value })}
                required
              />
              <select
                value={this.state.inviteRole}
                onChange={e => this.setState({ inviteRole: e.target.value })}
              >
                <option value="staff">Dolgozó</option>
                <option value="admin">Admin</option>
              </select>
              <button type="submit" disabled={this.state.busy}>
                Meghívólink készítése
              </button>
            </form>
            {this.state.createdInviteLink && (
              <p>
                Meghívólink:{" "}
                <input
                  type="text"
                  readOnly
                  value={this.state.createdInviteLink}
                  onFocus={e => e.target.select()}
                  style={{ width: "100%" }}
                />
              </p>
            )}

            <h3>Meghívók</h3>
            <ul>
              {this.state.invites.map(invite => (
                <li key={invite.id} style={{ marginBottom: 8 }}>
                  {invite.email} — {ROLE_LABELS[invite.role] || invite.role} — {invite.status}
                  {invite.status === "pending" && (
                    <>
                      {" "}
                      <button
                        type="button"
                        disabled={this.state.busy}
                        onClick={() =>
                          this.setState({ createdInviteLink: inviteLink(invite.id) })
                        }
                      >
                        Link mutatása
                      </button>{" "}
                      <button
                        type="button"
                        disabled={this.state.busy}
                        onClick={() =>
                          this.run(() => revokeInvite(invite.id), "Meghívó visszavonva.")
                        }
                      >
                        Visszavonás
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        {companyRole === "owner" && (
          <>
            <h3>Korábbi adatok átmásolása</h3>
            <p>
              Ha korábban saját felhasználói fiókod alatt használtad a NexaTallyt, az
              adataidat átmásolhatod ebbe a cégbe. A másolás nem törli a forrást, és
              nem ír felül már meglévő cégadatot.
            </p>
            <button type="button" disabled={this.state.busy} onClick={this.handleMigrate}>
              Korábbi adataim átmásolása
            </button>
          </>
        )}
      </section>
    );
  }

  render() {
    return (
      <>
        <div className="nexa-mobile nexa-mobile-admin">
          <header className="nexa-mobile-header">
            <div className="nexa-mobile-brand"><span>Nexa</span>Tally</div>
            <Link className="nexa-role" to="/">Rendelések</Link>
          </header>
          <main className="nexa-mobile-main">
            <div className="nexa-mobile-title-row"><h1>Beállítások</h1></div>
            <div className="nexa-admin-links">
              <Link to="/termekek"><span>◈</span>Termékek <span>›</span></Link>
              <Link to="/raktar"><span>▣</span>Raktárkészlet <span>›</span></Link>
            </div>
            {this.renderManagement()}
          </main>
          <nav className="nexa-bottom-nav">
            <Link to="/"><span>☷</span>Rendelések</Link>
            <Link to="/"><span>＋</span>Új tétel</Link>
            <Link to="/raktar"><span>▣</span>Készlet</Link>
            <Link className="active" to="/admin"><span>•••</span>Több</Link>
          </nav>
        </div>
        <div className="nexa-desktop">
          <div className="main">
            <div className="cont">
              <Link style={{ textDecoration: "none", color: "white" }} to="/termekek">
                <div className="termhozzaadas">Termékek</div>
              </Link>
              <Link style={{ textDecoration: "none", color: "white" }} className="egy" to="/raktar">
                <div className="termhozzaadas egy">Raktárkészlet</div>
              </Link>
            </div>
            {this.renderManagement()}
            <Link to="/">Vissza</Link>
          </div>
        </div>
      </>
    );
  }
}

export default withCompany(withAuth(Admin));
