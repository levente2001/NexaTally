import React from "react";
import { Link, Redirect } from "react-router-dom";
import { authStates, withAuth } from "../components/auth";
import Loader from "../components/loader";
import { acceptInvite, createCompany, getInvite } from "../utils/company";
import "../styles/company-setup.css";

class CompanySetup extends React.Component {
  constructor(props) {
    super(props);
    const inviteId =
      (props.match && props.match.params && props.match.params.inviteId) || "";
    this.state = {
      companyName: "",
      inviteCode: inviteId,
      invite: null,
      inviteChecked: !inviteId,
      busy: false,
      done: false,
      error: "",
      message: "",
    };
  }

  componentDidMount() {
    if (this.state.inviteCode) this.loadInvite(this.state.inviteCode);
  }

  loadInvite = async inviteId => {
    try {
      const invite = await getInvite(inviteId.trim());
      this.setState({ invite, inviteChecked: true });
    } catch (e) {
      // Rules intentionally hide invites addressed to another e-mail, so a
      // permission error and a missing invite look the same here.
      this.setState({ invite: null, inviteChecked: true });
    }
  };

  handleCreate = async event => {
    event.preventDefault();
    this.setState({ busy: true, error: "", message: "" });
    try {
      await createCompany(this.props.user, this.state.companyName);
      this.setState({ busy: false, done: true });
    } catch (e) {
      this.setState({ busy: false, error: e.message || "Nem sikerült létrehozni a céget." });
    }
  };

  handleAccept = async event => {
    event.preventDefault();
    const inviteId = this.state.inviteCode.trim();
    this.setState({ busy: true, error: "", message: "" });
    try {
      await acceptInvite(this.props.user, inviteId);
      this.setState({ busy: false, done: true });
    } catch (e) {
      this.setState({ busy: false, error: e.message || "Nem sikerült elfogadni a meghívót." });
    }
  };

  render() {
    if (this.props.authState === authStates.INITIAL_VALUE) return <Loader />;
    if (this.props.authState === authStates.LOGGED_OUT) {
      const next = this.state.inviteCode
        ? "/invite/" + this.state.inviteCode
        : "/company-setup";
      return (
        <main className="company-setup-page">
          <section className="company-setup-card">
            <div className="company-setup-brand">
              <div className="company-setup-logo">N</div>
              <div><strong>NexaTally</strong><span>Egyszerű vendéglátói nyilvántartás</span></div>
            </div>
            <h1>Meghívód van</h1>
            <p className="company-setup-lead">
              A folytatáshoz jelentkezz be vagy regisztrálj azzal az e-mail címmel,
              amelyre a meghívó szól. Belépés után nyisd meg újra a meghívó linkjét.
            </p>
            <div className="company-setup-links">
              <Link to="/login">Bejelentkezés</Link>
              <Link to="/signup">Regisztráció</Link>
            </div>
            <p className="company-setup-lead" style={{ marginTop: 18, fontSize: 13 }}>{next}</p>
          </section>
        </main>
      );
    }
    if (this.state.done) return <Redirect to="/" />;

    const { invite, inviteChecked } = this.state;
    return (
      <main className="company-setup-page">
        <section className="company-setup-card">
          <div className="company-setup-brand">
            <div className="company-setup-logo">N</div>
            <div><strong>NexaTally</strong><span>Egyszerű vendéglátói nyilvántartás</span></div>
          </div>
          <h1>Cég beállítása</h1>
          <p className="company-setup-lead">
            Hozd létre a vállalkozásod fiókját, vagy csatlakozz egy meglévő céghez meghívóval.
          </p>
          <div className="company-setup-user">
            Bejelentkezve:&nbsp;<strong>{this.props.user && this.props.user.email}</strong>
          </div>
          {this.state.error && <p className="company-setup-alert error">{this.state.error}</p>}
          {this.state.message && <p className="company-setup-alert info">{this.state.message}</p>}

          <form className="company-setup-section primary" onSubmit={this.handleCreate}>
            <h2>Új cég létrehozása</h2>
            <p>Te leszel a tulajdonos. Dolgozókat ezután az admin felületen tudsz meghívni.</p>
            <div className="company-setup-row">
              <input
                type="text"
                placeholder="Vállalkozás neve"
                aria-label="Vállalkozás neve"
                value={this.state.companyName}
                onChange={e => this.setState({ companyName: e.target.value })}
                required
              />
              <button type="submit" disabled={this.state.busy || !this.state.companyName.trim()}>
                {this.state.busy ? "Létrehozás…" : "Cég létrehozása"}
              </button>
            </div>
          </form>

          <div className="company-setup-divider">vagy</div>

          <form className="company-setup-section secondary" onSubmit={this.handleAccept}>
            <h2>Dolgozói meghívó elfogadása</h2>
            <p>Illeszd be a cég adminjától kapott meghívókódot vagy linket.</p>
            <div className="company-setup-row">
              <input
                type="text"
                placeholder="Meghívókód"
                aria-label="Meghívókód"
                value={this.state.inviteCode}
                onChange={e => this.setState({ inviteCode: e.target.value, inviteChecked: false })}
              />
              <button type="submit" disabled={this.state.busy || !this.state.inviteCode.trim()}>
                Meghívó elfogadása
              </button>
            </div>
            {inviteChecked && invite && (
              <p className="company-setup-alert info" style={{ marginTop: 14, marginBottom: 0 }}>
                Meghívó szerepkör: {invite.role === "admin" ? "admin" : "dolgozó"} · állapot: {invite.status}
              </p>
            )}
            {inviteChecked && !invite && this.state.inviteCode && (
              <p className="company-setup-alert error" style={{ marginTop: 14, marginBottom: 0 }}>
                Ez a meghívó nem érhető el ezzel az e-mail címmel, vagy már nem érvényes.
              </p>
            )}
          </form>
        </section>
      </main>
    );
  }
}

export default withAuth(CompanySetup);
