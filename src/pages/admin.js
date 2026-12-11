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
      <section className="nt-admin-management">
        <div className="nt-admin-card nt-admin-company"><div className="nt-admin-eyebrow">Vállalkozás</div><h2>{company && company.name}</h2>
        <p>
          Csomag: {(company && company.plan) || "free"} · Szerepköröd:{" "}
          {ROLE_LABELS[companyRole] || companyRole}
        </p></div>
        {this.state.error && <p className="nt-admin-alert error" role="alert">{this.state.error}</p>}
        {this.state.message && <p className="nt-admin-alert" role="status">{this.state.message}</p>}

        <section className="nt-admin-card nt-admin-members"><h3>Dolgozók <span className="nt-admin-count">{this.state.members.length}</span></h3>
        <ul className="nt-admin-list">
          {this.state.members.map(member => (
            <li key={member.uid}>
              <div className="nt-admin-person"><strong>{member.email || member.uid}</strong><span>{ROLE_LABELS[member.role] || member.role}</span></div><div className="nt-admin-actions">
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
            </div></li>
          ))}
        </ul></section>

        {isManager && (
          <>
            <section className="nt-admin-card nt-admin-invite"><h3>Dolgozó meghívása</h3>
            <p>
              Ebben a fázisban nem küldünk e-mailt: a rendszer meghívólinket készít,
              amelyet te másolsz át a dolgozónak. A meghívó 7 napig érvényes, és csak
              a megadott e-mail címmel bejelentkezve fogadható el.
            </p>
            <form className="nt-admin-form" onSubmit={this.handleInvite}>
              <input
                type="email"
                aria-label="Dolgozó e-mail címe"
                placeholder="dolgozo@ceg.hu"
                value={this.state.inviteEmail}
                onChange={e => this.setState({ inviteEmail: e.target.value })}
                required
              />
              <select
                aria-label="Szerepkör"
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
                  aria-label="Meghívólink"
                  readOnly
                  value={this.state.createdInviteLink}
                  onFocus={e => e.target.select()}
                  style={{ width: "100%" }}
                />
              </p>
            )}

            </section><section className="nt-admin-card nt-admin-invites"><h3>Meghívók <span className="nt-admin-count">{this.state.invites.length}</span></h3>
            <ul className="nt-admin-list">
              {this.state.invites.map(invite => (
                <li key={invite.id}>
                  <div className="nt-admin-person"><strong>{invite.email}</strong><span>{ROLE_LABELS[invite.role] || invite.role} · {invite.status}</span></div><div className="nt-admin-actions">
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
                </div></li>
              ))}
            </ul>{!this.state.invites.length && <p>Még nincs meghívó.</p>}</section>
          </>
        )}

        {companyRole === "owner" && (
          <>
            <section className="nt-admin-card nt-admin-migration"><h3>Korábbi adatok átmásolása</h3>
            <p>
              Ha korábban saját felhasználói fiókod alatt használtad a NexaTallyt, az
              adataidat átmásolhatod ebbe a cégbe. A másolás nem törli a forrást, és
              nem ír felül már meglévő cégadatot.
            </p>
            <button type="button" disabled={this.state.busy} onClick={this.handleMigrate}>
              Korábbi adataim átmásolása
            </button></section>
          </>
        )}
      </section>
    );
  }

  render() {
    return (
      <div className="nt-admin">
        <header className="nt-admin-header">
          <div className="nt-admin-header-inner">
            <Link to="/" className="nt-admin-brand"><span className="nt-admin-logo">N</span><strong>NexaTally</strong></Link>
            <Link className="nt-admin-back" to="/">← Rendelések</Link>
          </div>
        </header>
        <main className="nt-admin-main">
          <div className="nt-admin-heading">
            <div className="nt-admin-eyebrow">Adminisztráció</div>
            <h1>Beállítások</h1>
            <p>Kezeld vállalkozásod, termékeid és munkatársaid egy helyen.</p>
          </div>
          <nav className="nt-admin-shortcuts" aria-label="Gyors elérés">
            <Link to="/termekek"><span className="nt-admin-shortcut-icon" aria-hidden="true">◈</span><span><strong>Termékek</strong><small>Termékkatalógus kezelése</small></span><span aria-hidden="true">›</span></Link>
            <Link to="/raktar"><span className="nt-admin-shortcut-icon" aria-hidden="true">▣</span><span><strong>Raktárkészlet</strong><small>Alapanyagok és készletek</small></span><span aria-hidden="true">›</span></Link>
          </nav>
          {this.renderManagement()}
        </main>
        <nav className="nt-admin-bottom" aria-label="Mobil navigáció">
          <Link to="/"><span>☷</span>Rendelések</Link>
          <Link to="/"><span>＋</span>Új tétel</Link>
          <Link to="/raktar"><span>▣</span>Készlet</Link>
          <Link className="active" aria-current="page" to="/admin"><span>•••</span>Több</Link>
        </nav>
      </div>
    );
  }
}

export default withAuth(withCompany(Admin));
