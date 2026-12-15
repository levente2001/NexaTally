import React from "react";
import { Link, Redirect } from "react-router-dom";

import { authStates, withAuth } from "../components/auth";
import en from "../utils/i18n";
import { createNewUser } from "../utils/firebase";
import { createCompany } from "../utils/company";
import Loader from "../components/loader";
import { validateEmailPassword } from "../utils/helpers";

import "../styles/login.css";

class SignUp extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      companyName: "",
      email: "",
      password: "",
      retype: "",
      error: "",
      creatingCompany: false,
    };
    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
  }

  handleInputChange(event) {
    const target = event.target;
    const value = target.value;
    const name = target.name;

    this.setState({
      [name]: value,
      error: "",
    });

    //Verify that password fields match
    if (target.type === "password") {
      this.setState(function(state) {
        if (state.password !== state.retype) {
          return {
            error: en.ERRORS.PASSWORD_MISMATCH,
          };
        }
      });
    }
  }

  handleSubmit(event) {
    event.preventDefault();

    if (this.state.error) {
      return;
    }

    //Validate email & password
    const errorMsg = validateEmailPassword(
      this.state.email,
      this.state.password
    );

    if (errorMsg) {
      this.setState({
        error: errorMsg,
      });
      return;
    }

    this.setState({ creatingCompany: Boolean(this.state.companyName.trim()) });
    createNewUser(this.state.email, this.state.password)
      .then(async user => {
        // Optional: invited employees leave this empty and accept their
        // invite after signup instead of creating a separate company.
        if (this.state.companyName.trim()) {
          await createCompany(user, this.state.companyName);
          this.setState({ creatingCompany: false });
        }
      })
      .catch(e => {
        this.setState({ creatingCompany: false });
        console.log("Error signing up", e);
        if (e.code === "auth/email-already-in-use") {
          this.setState({
            error: "Email already in use",
          });
        } else if (e.message) {
          this.setState({ error: e.message });
        }
      });
  }

  render() {
    if (this.props.authState === authStates.INITIAL_VALUE) {
      return <Loader />;
    }

    if (this.props.authState === authStates.LOGGED_IN && !this.state.creatingCompany) {
      return <Redirect to="/"></Redirect>;
    }

    const errorMsg = this.state.error;

    return (
      <main className="auth-page">
        <form className="auth-card" onSubmit={this.handleSubmit}>
          <div className="auth-brand"><div className="auth-logo">N</div><div><strong>NexaTally</strong><span>Egyszerű vendéglátós rendszer</span></div></div>
          <h1>Fiók létrehozása</h1>
          <p className="auth-lead">Hozd létre a céged, vagy meghívóval csatlakozz egy meglévőhöz.</p>
          <label className="auth-field"><span>Vállalkozás neve</span><input type="text" autoComplete="organization" placeholder="Meghívó esetén hagyd üresen" name="companyName" onChange={this.handleInputChange} /></label>
          <label className="auth-field"><span>{en.FORM_FIELDS.EMAIL}</span><input type="email" autoComplete="email" placeholder="nev@ceg.hu" name="email" onChange={this.handleInputChange} required /></label>
          <label className="auth-field"><span>{en.FORM_FIELDS.PASSWORD}</span><input type="password" autoComplete="new-password" placeholder="••••••••" name="password" onChange={this.handleInputChange} required /></label>
          <label className="auth-field"><span>{en.FORM_FIELDS.RETYPE_PASSWORD}</span><input type="password" autoComplete="new-password" placeholder="••••••••" name="retype" onChange={this.handleInputChange} required /></label>
          {errorMsg && <p className="auth-error error">{errorMsg}</p>}
          <button className="auth-submit" type="submit">Regisztráció</button>
          <p className="auth-alt">Már van fiókod? <Link to="/login">Bejelentkezés</Link></p>
        </form>
      </main>
    );
  }
}

export default withAuth(SignUp);
