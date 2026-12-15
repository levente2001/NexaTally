import React from "react";
import { Link, Redirect } from "react-router-dom";

import { authStates, withAuth } from "../components/auth";
import en from "../utils/i18n";
import Loader from "../components/loader";
import { signIn } from "../utils/firebase";
import { validateEmailPassword } from "../utils/helpers";

import "../styles/login.css";

class Login extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      email: "",
      password: "",
      retype: "",
      error: "",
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

    signIn(this.state.email, this.state.password)
      .then(() => {
        console.log("Signed In");
      })
      .catch(e => {
        console.log("Error signing in", e);
        this.setState({
          error: "Incorrect email/password",
        });
      });
  }
  render() {
    if (this.props.authState === authStates.INITIAL_VALUE) {
      return <Loader />;
    }

    if (this.props.authState === authStates.LOGGED_IN) {
      return <Redirect to="/"></Redirect>;
    }

    const errorMsg = this.state.error;

    return (
      <main className="auth-page">
        <form className="auth-card" onSubmit={this.handleSubmit}>
          <div className="auth-brand"><div className="auth-logo">N</div><div><strong>NexaTally</strong><span>Egyszerű vendéglátós rendszer</span></div></div>
          <h1>Üdv újra!</h1>
          <p className="auth-lead">Jelentkezz be a céged fiókjába.</p>
          <label className="auth-field"><span>{en.FORM_FIELDS.EMAIL}</span><input type="email" autoComplete="email" placeholder="nev@ceg.hu" name="email" onChange={this.handleInputChange} required /></label>
          <label className="auth-field"><span>{en.FORM_FIELDS.PASSWORD}</span><input type="password" autoComplete="current-password" placeholder="••••••••" name="password" onChange={this.handleInputChange} required /></label>
          {errorMsg && <p className="auth-error error">{errorMsg}</p>}
          <button id="login-button" className="auth-submit" type="submit">Bejelentkezés</button>
          <p className="auth-alt">{en.FORM_FIELDS.LOGIN_ALT_TEXT} <Link to="/signup">Regisztráció</Link></p>
        </form>
      </main>
    );
  }
}

export default withAuth(Login);
