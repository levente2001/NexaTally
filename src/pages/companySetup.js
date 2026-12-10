import React from "react";
import { Link, Redirect } from "react-router-dom";
import { authStates, withAuth } from "../components/auth";
import Loader from "../components/loader";
import { acceptInvite, createCompany, getInvite } from "../utils/company";
import "../styles/login.css";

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
        <div className="containerr">
          <h2>NexaTally meghívó</h2>
          <p>
            A folytatáshoz jelentkezz be vagy regisztrálj azzal az e-mail címmel,
            amelyre a meghívó szól.
          </p>
          <p>
            <Link to="/login">Bejelentkezés</Link>
            {" · "}
            <Link to="/signup">Regisztráció</Link>
          </p>
          <p style={{ color: "#666" }}>Belépés után nyisd meg újra ezt a linket: {next}</p>
        </div>
      );
    }
    if (this.state.done) return <Redirect to="/" />;

    const { invite, inviteChecked } = this.state;
    return (
      <div className="containerr">
        <h2>Cég beállítása</h2>
        <p>Bejelentkezve: {this.props.user && this.props.user.email}</p>
        {this.state.error && <p className="error">{this.state.error}</p>}
        {this.state.message && <p>{this.state.message}</p>}

        <form onSubmit={this.handleAccept}>
          <h3>Dolgozói meghívó elfogadása</h3>
          <p>
            Illeszd be a meghívókódot. E-mailt ebben a fázisban még nem küld a
            rendszer; a meghívó linkjét a cég adminja másolja át neked.
          </p>
          <input
            type="text"
            placeholder="Meghívókód"
            value={this.state.inviteCode}
            onChange={e => this.setState({ inviteCode: e.target.value, inviteChecked: false })}
          />
          {inviteChecked && invite && (
            <p>
              Meghívó szerepkör: {invite.role === "admin" ? "admin" : "dolgozó"} · állapot:{" "}
              {invite.status}
            </p>
          )}
          {inviteChecked && !invite && this.state.inviteCode && (
            <p className="error">
              Ez a meghívó nem érhető el ezzel az e-mail címmel, vagy már nem érvényes.
            </p>
          )}
          <button type="submit" disabled={this.state.busy || !this.state.inviteCode.trim()}>
            Meghívó elfogadása
          </button>
        </form>

        <form onSubmit={this.handleCreate}>
          <h3>Új cég létrehozása</h3>
          <input
            type="text"
            placeholder="Vállalkozás neve"
            value={this.state.companyName}
            onChange={e => this.setState({ companyName: e.target.value })}
            required
          />
          <button type="submit" disabled={this.state.busy}>
            Cég létrehozása
          </button>
        </form>
      </div>
    );
  }
}

export default withAuth(CompanySetup);
